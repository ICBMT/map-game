import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { checkpoints, players } from "@/db/schema";
import { distance } from "@/lib/geo";
import { ApiError, handle, isUuid, ownedTrip, toLngLat } from "@/lib/server/trips";

export const dynamic = "force-dynamic";

/** Each further collect on the same trip pays +10% (streak), capped at ×2. */
export const streakMultiplier = (alreadyCollected: number) => 1 + Math.min(alreadyCollected, 10) * 0.1;

export const POST = handle<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  const { player, trip } = await ownedTrip(req, (await ctx.params).id);
  if (trip.status !== "active") throw new ApiError("Start the trip to collect rewards.", 409);
  const body = await req.json().catch(() => ({}));
  const pos = toLngLat(body.position);
  if (!isUuid(body.checkpointId)) throw new ApiError("Unknown reward", 404);
  const mine = and(eq(checkpoints.id, body.checkpointId), eq(checkpoints.tripId, trip.id));
  const [cp] = await db.select().from(checkpoints).where(mine);
  if (!cp) throw new ApiError("Unknown reward", 404);
  if (distance(pos, [cp.lng, cp.lat]) > cp.radius + 40) throw new ApiError("Too far away to collect.");

  const claimed = await db
    .update(checkpoints)
    .set({ collectedAt: new Date() })
    .where(and(mine, isNull(checkpoints.collectedAt)))
    .returning();
  if (!claimed.length) return { xp: 0, coins: 0, questBonus: 0, streak: 0, multiplier: 1 };

  // Streak: rewards already banked on this trip boost this payout.
  const [{ n: already }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(checkpoints)
    .where(and(eq(checkpoints.tripId, trip.id), sql`${checkpoints.collectedAt} is not null`));
  const streak = Math.max(0, already - 1);
  const multiplier = streakMultiplier(streak);

  const quest = cp.kind === "relic" ? trip.quests.find((q) => q.id === cp.questId) : undefined;
  const xp = Math.round(cp.xp * multiplier) + (quest?.bonusXp ?? 0);
  const coins = Math.round(cp.coins * multiplier) + (quest?.bonusCoins ?? 0);
  await db
    .update(players)
    .set({ xp: sql`${players.xp} + ${xp}`, coins: sql`${players.coins} + ${coins}` })
    .where(eq(players.id, player.id));
  return { xp, coins, questBonus: quest?.bonusXp ?? 0, streak, multiplier };
});
