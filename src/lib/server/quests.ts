import { randomUUID } from "node:crypto";
import { cumulative, destinationPoint, distance, pointAt, projectSegment } from "@/lib/geo";
import { LOOT, RARITY } from "@/lib/game";
import type { LngLat, Quest, Rarity, Route, TravelMode } from "@/lib/types";
import { getRoute, UA } from "./routing";

interface Poi {
  name: string;
  point: LngLat;
  type: string;
}

async function findPois(center: LngLat, radius: number): Promise<Poi[]> {
  const around = `(around:${Math.round(radius)},${center[1]},${center[0]})`;
  const q = `[out:json][timeout:6];(nwr["tourism"~"viewpoint|attraction|artwork|museum"]["name"]${around};nwr["historic"~"monument|memorial|castle|ruins|fort"]["name"]${around};nwr["leisure"~"park|garden"]["name"]${around};);out center 60;`;
  for (const host of ["https://overpass-api.de", "https://overpass.private.coffee"]) {
    try {
      const res = await fetch(`${host}/api/interpreter`, {
        method: "POST",
        headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ data: q }),
        signal: AbortSignal.timeout(7000),
        cache: "no-store",
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        elements: { lat?: number; lon?: number; center?: { lat: number; lon: number }; tags: Record<string, string> }[];
      };
      return data.elements.flatMap((e) => {
        const lat = e.lat ?? e.center?.lat;
        const lon = e.lon ?? e.center?.lon;
        if (lat === undefined || lon === undefined) return [];
        return [{ name: e.tags.name, point: [lon, lat] as LngLat, type: e.tags.historic ? "historic" : (e.tags.tourism ?? "park") }];
      });
    } catch {
      // try the next mirror
    }
  }
  return [];
}

const STORIES: Record<string, { title: string; story: (n: string) => string }> = {
  historic: { title: "The Lost Relic", story: (n) => `Legends say an ancient relic is hidden at ${n}.` },
  viewpoint: { title: "Eagle's Lookout", story: (n) => `A golden egg was spotted high up at ${n}.` },
  attraction: { title: "The Curious Treasure", story: (n) => `Something shiny is waiting at ${n}.` },
  artwork: { title: "The Painter's Secret", story: (n) => `An artist left a magic clue at ${n}.` },
  museum: { title: "Night at the Museum", story: (n) => `A rare artefact escaped from ${n}. Catch it!` },
  park: { title: "Dragon in the Garden", story: (n) => `A baby dragon is napping near ${n}.` },
  garden: { title: "The Fairy Garden", story: (n) => `Fairies hid their treasure at ${n}.` },
  mystery: { title: "The Mystery Signal", story: () => "A strange signal is coming from just off your path." },
};

function minDistToRoute(p: LngLat, coords: LngLat[]) {
  let best = Infinity;
  for (let i = 1; i < coords.length; i++) best = Math.min(best, projectSegment(p, coords[i - 1], coords[i]).dist);
  return best;
}

/** Up to two optional detours that are longer than the direct route but richer. */
export async function buildQuests(from: LngLat, to: LngLat, base: Route, mode: TravelMode): Promise<Quest[]> {
  const cum = cumulative(base.coords);
  const total = cum[cum.length - 1];
  const reach = Math.max(mode === "foot" ? 200 : 300, Math.min(total * 0.15, mode === "car" ? 3000 : 1200));
  const mid = pointAt(base.coords, cum, total * 0.5);

  const pois = await findPois(mid.point, Math.min(Math.max(total * 0.35, reach * 1.5), 6000));
  const candidates = pois
    .map((p) => ({ ...p, off: minDistToRoute(p.point, base.coords) }))
    .filter((p) => p.off > 100 && p.off < reach && distance(p.point, to) > 150 && distance(p.point, from) > 150)
    .sort(() => Math.random() - 0.5)
    .slice(0, 6);

  // Fallback "mystery spots" beside the route so there is always a quest.
  for (const [frac, side] of [
    [0.45, 90],
    [0.65, -90],
  ]) {
    const at = pointAt(base.coords, cum, total * frac);
    candidates.push({
      name: "Mystery Spot",
      type: "mystery",
      off: reach,
      point: destinationPoint(at.point, at.heading + side, reach * 0.7),
    });
  }

  const quests: Quest[] = [];
  for (const c of candidates) {
    if (quests.length === 2) break;
    if (quests.some((q) => distance(q.poi, c.point) < reach * 0.6 || q.poiName === c.name)) continue;
    try {
      const route = await getRoute([from, c.point, to], mode);
      const extra = route.distance - base.distance;
      if (extra < 60 || extra > Math.max(base.distance * 0.9, reach * 5)) continue;
      let s = STORIES[c.type] ?? STORIES.attraction;
      if (quests.some((q) => q.title === s.title)) s = { title: "The Second Secret", story: (n) => `A traveller whispers that more treasure lies at ${n}.` };
      // Routed waypoints snap to the road network, so put the relic where the route actually goes.
      const rc = route.coords;
      let poi = rc[0];
      for (const p of rc) if (distance(p, c.point) < distance(poi, c.point)) poi = p;
      const bonus = Math.round(Math.min(500, 120 + extra / (mode === "car" ? 25 : 8)) / 10) * 10;
      quests.push({
        id: randomUUID(),
        title: s.title,
        story: s.story(c.name),
        poiName: c.name,
        poi,
        extraDistance: extra,
        extraDuration: Math.max(0, route.duration - base.duration),
        bonusXp: bonus,
        bonusCoins: Math.round(bonus / 4),
        route,
      });
    } catch {
      // unroutable candidate
    }
  }
  return quests;
}

export interface NewCheckpoint {
  questId: string | null;
  kind: "gem" | "chest" | "relic";
  lat: number;
  lng: number;
  radius: number;
  rarity: Rarity;
  name: string;
  emoji: string;
  xp: number;
  coins: number;
}

function rollRarity(boost: number): Rarity {
  const entries = Object.entries(RARITY) as [Rarity, (typeof RARITY)[Rarity]][];
  const weights = entries.map(([r, v]) => (r === "common" ? v.weight : v.weight * boost));
  let roll = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < entries.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return entries[i][0];
  }
  return "common";
}

export const RADIUS: Record<TravelMode, number> = { car: 45, bike: 35, foot: 25 };

export function makeCheckpoint(
  point: LngLat,
  mode: TravelMode,
  opts: { questId?: string | null; rarity?: Rarity; kind?: NewCheckpoint["kind"]; name?: string; emoji?: string } = {},
): NewCheckpoint {
  const rarity = opts.rarity ?? rollRarity(opts.questId ? 3 : 1);
  const loot = LOOT[rarity][Math.floor(Math.random() * LOOT[rarity].length)];
  return {
    questId: opts.questId ?? null,
    kind: opts.kind ?? "gem",
    lng: point[0],
    lat: point[1],
    radius: RADIUS[mode],
    rarity,
    name: opts.name ?? loot.name,
    emoji: opts.emoji ?? loot.emoji,
    xp: RARITY[rarity].xp,
    coins: RARITY[rarity].coins,
  };
}

/**
 * Treasure spacing — deliberately sparse so every gem feels earned.
 * Roughly one reward per spacing metres, capped per mode, with a gentle
 * random jitter so they never feel metronome-regular, and nudged away
 * from turn instructions so the driver isn't asked to hunt mid-manoeuvre.
 */
export const REWARD_PLAN: Record<TravelMode, { spacing: number; max: number }> = {
  foot: { spacing: 850, max: 5 },
  bike: { spacing: 1400, max: 6 },
  car: { spacing: 2200, max: 7 },
};

/** How many gems a route of `total` metres should carry for this mode. */
export function rewardCount(total: number, mode: TravelMode): number {
  const { spacing, max } = REWARD_PLAN[mode];
  if (total < spacing * 0.55) return 0; // a short hop earns just the finish chest
  return Math.max(1, Math.min(max, Math.round(total / spacing)));
}

/** Evenly spread (but jittered) reward points, skipping anywhere already covered. */
export function spreadCheckpoints(
  route: Route,
  mode: TravelMode,
  existing: LngLat[],
  questId: string | null = null,
): NewCheckpoint[] {
  const cum = cumulative(route.coords);
  const total = cum[cum.length - 1];
  const count = rewardCount(total, mode);
  if (!count) return [];
  const gap = total / (count + 1);
  const turnOffsets = route.steps.map((s) => s.offset);
  const taken = [...existing];
  const out: NewCheckpoint[] = [];
  let prevOffset = 0;
  for (let i = 1; i <= count; i++) {
    // Jitter ±16% of the gap, then keep a minimum separation from the last gem.
    let offset = gap * i + (Math.random() * 2 - 1) * gap * 0.16;
    offset = Math.max(offset, prevOffset + gap * 0.55, gap * 0.35);
    offset = Math.min(offset, total - gap * 0.35);
    // Don't park a gem right on top of a turn.
    for (const t of turnOffsets) {
      if (Math.abs(offset - t) < 80) offset = Math.min(total - gap * 0.35, t + 110);
    }
    if (offset <= prevOffset) continue;
    const { point } = pointAt(route.coords, cum, offset);
    if (taken.some((t) => distance(t, point) < Math.min(gap * 0.45, 300))) continue;
    taken.push(point);
    prevOffset = offset;
    out.push(makeCheckpoint(point, mode, { questId }));
  }
  return out;
}

/** Gems that only exist on the detour part of a quest route. */
export function questCheckpoints(quest: Quest, route: Route, base: LngLat[], mode: TravelMode): NewCheckpoint[] {
  const detour = spreadCheckpoints(route, mode, [quest.poi], quest.id)
    .filter((c) => minDistToRoute([c.lng, c.lat], base) > 80)
    .slice(0, 4);
  const relic = makeCheckpoint(quest.poi, mode, {
    questId: quest.id,
    kind: "relic",
    rarity: Math.random() < 0.4 ? "legendary" : "epic",
  });
  return [...detour, relic];
}

export function finishChest(to: LngLat, mode: TravelMode) {
  // Arriving always pays out an epic-or-better chest — a proper finale.
  return makeCheckpoint(to, mode, { kind: "chest", rarity: "epic", name: "Destination Chest", emoji: "🎁" });
}

export { minDistToRoute, findPois };
