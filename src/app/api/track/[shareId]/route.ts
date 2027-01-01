import { eq } from "drizzle-orm";
import { db } from "@/db";
import { checkpoints, players, trips } from "@/db/schema";
import { ApiError, handle, isUuid } from "@/lib/server/trips";

export const dynamic = "force-dynamic";

/** Read-only live view for anyone holding the share link. */
export const GET = handle<{ params: Promise<{ shareId: string }> }>(async (_req, ctx) => {
  const { shareId } = await ctx.params;
  if (!isUuid(shareId)) throw new ApiError("Link not found", 404);
  const [row] = await db
    .select()
    .from(trips)
    .innerJoin(players, eq(players.id, trips.playerId))
    .where(eq(trips.shareId, shareId));
  if (!row) throw new ApiError("Link not found", 404);
  const t = row.trips;
  const cps = await db.select().from(checkpoints).where(eq(checkpoints.tripId, t.id));
  const live = t.status === "active";
  return {
    name: row.players.name,
    toName: t.toName,
    status: t.status,
    route: live ? t.route.coords : [],
    trail: live ? t.trail : [],
    position: live && t.lastLng !== null && t.lastLat !== null ? [t.lastLng, t.lastLat] : null,
    heading: t.heading ?? 0,
    updatedAt: t.updatedAt.toISOString(),
    collected: cps.filter((c) => c.collectedAt).length,
    total: cps.length,
  };
});
