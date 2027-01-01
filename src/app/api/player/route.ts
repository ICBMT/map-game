import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { checkpoints, players, trips } from "@/db/schema";
import { badgesFor, VEHICLES } from "@/lib/game";
import { ApiError, handle, isUuid, requirePlayer } from "@/lib/server/trips";
import type { Player, Profile, Rarity } from "@/lib/types";

export const dynamic = "force-dynamic";

async function profile(p: typeof players.$inferSelect): Promise<Profile> {
  const mine = await db.select().from(trips).where(eq(trips.playerId, p.id)).orderBy(desc(trips.createdAt));
  const ids = mine.map((t) => t.id);
  const cps = ids.length ? await db.select().from(checkpoints).where(inArray(checkpoints.tripId, ids)) : [];
  const got = cps.filter((c) => c.collectedAt);
  const perTrip = new Map<string, number>();
  for (const c of got) perTrip.set(c.tripId, (perTrip.get(c.tripId) ?? 0) + 1);
  const stats = {
    trips: mine.filter((t) => t.status === "completed").length,
    distanceM: mine.reduce((a, t) => a + t.distanceM, 0),
    collected: got.length,
    quests: got.filter((c) => c.kind === "relic").length,
    legendary: got.filter((c) => c.rarity === "legendary").length,
    bestHaul: Math.max(0, ...perTrip.values()),
  };
  const collection = new Map<string, Profile["collection"][number]>();
  for (const c of got) {
    const entry = collection.get(c.name) ?? { name: c.name, emoji: c.emoji, rarity: c.rarity as Rarity, count: 0 };
    entry.count++;
    collection.set(c.name, entry);
  }
  const player: Player = { id: p.id, name: p.name, xp: p.xp, coins: p.coins, vehicle: p.vehicle, owned: p.owned };
  return {
    player,
    stats,
    badges: badgesFor(stats, p.xp),
    collection: [...collection.values()],
    history: mine
      .filter((t) => t.status !== "planned")
      .slice(0, 20)
      .map((t) => {
        const own = cps.filter((c) => c.tripId === t.id);
        return {
          id: t.id,
          toName: t.toName,
          status: t.status,
          mode: t.mode,
          simulated: t.simulated,
          distanceM: t.distanceM,
          createdAt: t.createdAt.toISOString(),
          collected: own.filter((c) => c.collectedAt).length,
          total: own.length,
        };
      }),
  };
}

export const GET = handle(async (req) => {
  const id = req.headers.get("x-player-id");
  if (isUuid(id)) {
    const [p] = await db.select().from(players).where(eq(players.id, id));
    if (p) return profile(p);
  }
  const [created] = await db.insert(players).values({}).returning();
  return profile(created);
});

export const POST = handle(async (req) => {
  const p = await requirePlayer(req);
  const body = (await req.json().catch(() => ({}))) as { name?: unknown; vehicle?: unknown };
  if (typeof body.name === "string" && body.name.trim()) {
    await db.update(players).set({ name: body.name.trim().slice(0, 24) }).where(eq(players.id, p.id));
  }
  if (typeof body.vehicle === "string") {
    const v = VEHICLES.find((x) => x.id === body.vehicle);
    if (!v) throw new ApiError("Unknown vehicle");
    if (p.owned.includes(v.id)) {
      await db.update(players).set({ vehicle: v.id }).where(eq(players.id, p.id));
    } else {
      const bought = await db
        .update(players)
        .set({ vehicle: v.id, coins: sql`${players.coins} - ${v.price}`, owned: [...p.owned, v.id] })
        .where(
          and(
            eq(players.id, p.id),
            sql`${players.coins} >= ${v.price}`,
            ne(players.vehicle, v.id),
          ),
        )
        .returning();
      if (!bought.length) throw new ApiError("Not enough coins yet — go collect some!");
    }
  }
  const [fresh] = await db.select().from(players).where(eq(players.id, p.id));
  return profile(fresh);
});
