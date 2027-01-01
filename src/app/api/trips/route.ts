import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { checkpoints, trips } from "@/db/schema";
import { distance } from "@/lib/geo";
import { buildQuests, finishChest, spreadCheckpoints } from "@/lib/server/quests";
import { getRoute } from "@/lib/server/routing";
import { ApiError, handle, requirePlayer, serializeTrip, toLngLat } from "@/lib/server/trips";
import type { TravelMode } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Plan a trip: route, automatic reward checkpoints and optional side quests. */
export const POST = handle(async (req) => {
  const player = await requirePlayer(req);
  const body = await req.json().catch(() => ({}));
  const from = toLngLat(body.from);
  const to = toLngLat(body.to);
  const mode: TravelMode = ["car", "bike", "foot"].includes(body.mode) ? body.mode : "car";
  const straight = distance(from, to);
  if (straight < 60) throw new ApiError("You're already there! Pick somewhere a bit further.");
  if (straight > (mode === "car" ? 1_500_000 : 150_000)) {
    throw new ApiError("That's too far for one adventure — try a closer destination.");
  }
  const route = await getRoute([from, to], mode).catch((e: Error) => {
    throw new ApiError(e.message, 502);
  });
  const quests = await buildQuests(from, to, route, mode);
  // Unstarted plans are disposable.
  await db.delete(trips).where(and(eq(trips.playerId, player.id), eq(trips.status, "planned")));
  const [trip] = await db
    .insert(trips)
    .values({
      playerId: player.id,
      mode,
      from,
      to,
      toName: String(body.toName || "Destination").slice(0, 100),
      route,
      quests,
    })
    .returning({ id: trips.id });
  const end = route.coords[route.coords.length - 1];
  await db
    .insert(checkpoints)
    .values([...spreadCheckpoints(route, mode, [end]), finishChest(end, mode)].map((c) => ({ ...c, tripId: trip.id })));
  return serializeTrip(trip.id);
});
