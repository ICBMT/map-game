import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { checkpoints, players, trips } from "@/db/schema";
import { distance } from "@/lib/geo";
import type { LngLat, Route, Trip, TravelMode } from "@/lib/types";
import { minDistToRoute, questCheckpoints, spreadCheckpoints } from "./quests";

export class ApiError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

export function toLngLat(v: unknown): LngLat {
  if (Array.isArray(v) && v.length === 2) {
    const [lng, lat] = v;
    if (typeof lng === "number" && typeof lat === "number" && Math.abs(lng) <= 180 && Math.abs(lat) <= 85) {
      return [lng, lat];
    }
  }
  throw new ApiError("Invalid coordinates");
}

export function handle<C>(fn: (req: Request, ctx: C) => Promise<unknown>) {
  return async (req: Request, ctx: C) => {
    try {
      return Response.json(await fn(req, ctx));
    } catch (e) {
      if (e instanceof ApiError) return Response.json({ error: e.message }, { status: e.status });
      console.error(e);
      return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
    }
  };
}

/** The player id is an unguessable UUID held by the browser. */
export async function requirePlayer(req: Request) {
  const id = req.headers.get("x-player-id");
  if (isUuid(id)) {
    const [p] = await db.select().from(players).where(eq(players.id, id));
    if (p) return p;
  }
  throw new ApiError("Unknown player", 401);
}

export async function ownedTrip(req: Request, id: string) {
  const player = await requirePlayer(req);
  if (!isUuid(id)) throw new ApiError("Trip not found", 404);
  const [trip] = await db
    .select()
    .from(trips)
    .where(and(eq(trips.id, id), eq(trips.playerId, player.id)));
  if (!trip) throw new ApiError("Trip not found", 404);
  return { player, trip };
}

export async function serializeTrip(id: string): Promise<Trip> {
  const [t] = await db.select().from(trips).where(eq(trips.id, id));
  const cps = await db.select().from(checkpoints).where(eq(checkpoints.tripId, id)).orderBy(asc(checkpoints.id));
  return {
    id: t.id,
    shareId: t.shareId,
    mode: t.mode as TravelMode,
    status: t.status as Trip["status"],
    toName: t.toName,
    from: t.from,
    to: t.to,
    route: t.route,
    quests: t.quests,
    activeQuestId: t.activeQuestId,
    checkpoints: cps.map(({ collectedAt, tripId: _tripId, ...c }) => ({ ...c, collected: collectedAt !== null })),
  };
}

/** Re-place uncollected rewards after the route changes. */
export async function syncCheckpoints(tripId: string, route: Route, questId: string | null) {
  const [t] = await db.select().from(trips).where(eq(trips.id, tripId));
  const all = await db.select().from(checkpoints).where(eq(checkpoints.tripId, tripId));
  const stale = all.filter((c) => {
    if (c.collectedAt || c.kind === "chest") return false;
    if (c.questId && c.questId !== questId) return true;
    if (c.kind === "relic") return false;
    return minDistToRoute([c.lng, c.lat], route.coords) > 60;
  });
  if (stale.length) {
    await db.delete(checkpoints).where(
      and(
        inArray(
          checkpoints.id,
          stale.map((c) => c.id),
        ),
        isNull(checkpoints.collectedAt),
      ),
    );
  }
  const kept = all.filter((c) => !stale.includes(c));
  const points = () => kept.map((c) => [c.lng, c.lat] as LngLat);
  const fresh = [];
  const quest = t.quests.find((q) => q.id === questId);
  if (quest && !kept.some((c) => c.questId === quest.id && c.kind === "relic")) {
    const base = t.route.coords;
    fresh.push(...questCheckpoints(quest, route, base, t.mode as TravelMode));
  }
  const taken = [...points(), ...fresh.map((c) => [c.lng, c.lat] as LngLat)];
  fresh.push(
    ...spreadCheckpoints(route, t.mode as TravelMode, taken).filter((c) =>
      taken.every((p) => distance(p, [c.lng, c.lat]) > 100),
    ),
  );
  if (fresh.length) await db.insert(checkpoints).values(fresh.map((c) => ({ ...c, tripId })));
}
