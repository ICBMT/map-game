import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { checkpoints, players, trips } from "@/db/schema";
import { distance } from "@/lib/geo";
import { getRoute } from "@/lib/server/routing";
import { ApiError, handle, ownedTrip, serializeTrip, syncCheckpoints, toLngLat } from "@/lib/server/trips";
import type { LngLat, Route, TravelMode } from "@/lib/types";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle<Ctx>(async (req, ctx) => {
  const { trip } = await ownedTrip(req, (await ctx.params).id);
  return serializeTrip(trip.id);
});

export const PATCH = handle<Ctx>(async (req, ctx) => {
  const { player, trip } = await ownedTrip(req, (await ctx.params).id);
  const body = await req.json().catch(() => ({}));
  const where = eq(trips.id, trip.id);
  const open = trip.status === "planned" || trip.status === "active";
  if (!open) throw new ApiError("This trip has already ended.", 409);
  const pos: LngLat | null = body.position ? toLngLat(body.position) : null;
  const mode = trip.mode as TravelMode;

  switch (body.action) {
    case "start": {
      // Only one live trip per player.
      await db
        .update(trips)
        .set({ status: "abandoned" })
        .where(and(eq(trips.playerId, player.id), eq(trips.status, "active")));
      const chosen = trip.status === "planned" ? trip.quests.find((q) => q.id === trip.activeQuestId) : undefined;
      await db
        .update(trips)
        .set({
          status: "active",
          simulated: !!body.simulated,
          updatedAt: new Date(),
          ...(chosen ? { route: chosen.route } : {}),
        })
        .where(where);
      return { ok: true };
    }

    case "position": {
      if (!pos || trip.status !== "active") return { ok: false };
      const trail = trip.trail;
      const last = trail[trail.length - 1];
      const moved = last ? distance(last, pos) : 0;
      const append = (!last || moved > 12) && trail.length < 6000;
      await db
        .update(trips)
        .set({
          lastLng: pos[0],
          lastLat: pos[1],
          heading: Number(body.heading) || 0,
          updatedAt: new Date(),
          ...(append ? { trail: [...trail, pos], distanceM: trip.distanceM + Math.min(moved, 2000) } : {}),
        })
        .where(where);
      return { ok: true };
    }

    case "quest":
    case "reroute": {
      const questId: string | null = body.action === "quest" ? (body.questId ?? null) : trip.activeQuestId;
      const quest = trip.quests.find((q) => q.id === questId);
      if (questId && !quest) throw new ApiError("Quest not found", 404);
      const [relic] = questId
        ? await db
            .select()
            .from(checkpoints)
            .where(and(eq(checkpoints.tripId, trip.id), eq(checkpoints.questId, questId), eq(checkpoints.kind, "relic")))
        : [];
      const via = quest && !relic?.collectedAt ? [quest.poi] : [];
      let route: Route;
      if (!pos && quest) route = quest.route;
      else {
        route = await getRoute([pos ?? trip.from, ...via, trip.to], mode).catch((e: Error) => {
          throw new ApiError(e.message, 502);
        });
      }
      // Place rewards while the stored route is still the previous one.
      await syncCheckpoints(trip.id, route, questId);
      // Before departure `route` keeps the direct path so quests can be toggled.
      await db
        .update(trips)
        .set({ activeQuestId: questId, updatedAt: new Date(), ...(trip.status === "active" ? { route } : {}) })
        .where(where);
      const result = await serializeTrip(trip.id);
      return { ...result, route };
    }

    case "decline": {
      await db
        .update(trips)
        .set({ quests: trip.quests.filter((q) => q.id !== body.questId || q.id === trip.activeQuestId) })
        .where(where);
      return serializeTrip(trip.id);
    }

    case "finish": {
      if (!pos || distance(pos, trip.route.coords[trip.route.coords.length - 1]) > 200) {
        throw new ApiError("You're not at the destination yet.");
      }
      const [{ n: haul }] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(checkpoints)
        .where(and(eq(checkpoints.tripId, trip.id), sql`${checkpoints.collectedAt} is not null`));
      const bonus = Math.round(30 + Math.min(trip.distanceM / 100, 500)) + haul * 15;
      const done = await db
        .update(trips)
        .set({ status: "completed", updatedAt: new Date() })
        .where(and(where, eq(trips.status, "active")))
        .returning();
      if (!done.length) return { bonus: 0 };
      await db
        .update(players)
        .set({ xp: sql`${players.xp} + ${bonus}`, coins: sql`${players.coins} + ${Math.round(bonus / 5)}` })
        .where(eq(players.id, player.id));
      return { bonus };
    }

    case "abandon": {
      await db.update(trips).set({ status: "abandoned", updatedAt: new Date() }).where(where);
      return { ok: true };
    }

    default:
      throw new ApiError("Unknown action");
  }
});
