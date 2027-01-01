import { cumulative, distance } from "@/lib/geo";
import type { LngLat, Route, Step, TravelMode } from "@/lib/types";

export const UA = "WanderQuest/1.0 (open-source map game)";

const PROFILE: Record<TravelMode, string> = { car: "routed-car", bike: "routed-bike", foot: "routed-foot" };

interface OsrmStep {
  distance: number;
  name: string;
  ref?: string;
  maneuver: { type: string; modifier?: string; location: LngLat; exit?: number };
}

interface OsrmResponse {
  code: string;
  routes?: {
    distance: number;
    duration: number;
    geometry: { coordinates: LngLat[] };
    legs: { steps: OsrmStep[] }[];
  }[];
}

const ordinal = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 10 > 3 || (n % 100 > 10 && n % 100 < 14) ? 0 : n % 10]}`;

function describe(step: OsrmStep, lastLeg: boolean): { text: string; icon: string } | null {
  const { type, modifier = "straight", exit } = step.maneuver;
  const road = step.name || step.ref || "";
  const onto = road ? ` onto ${road}` : "";
  const icons: Record<string, string> = {
    left: "↰",
    right: "↱",
    "slight left": "↖",
    "slight right": "↗",
    "sharp left": "↙",
    "sharp right": "↘",
    straight: "↑",
    uturn: "↶",
  };
  const icon = icons[modifier] ?? "↑";
  const turn = modifier === "uturn" ? "Make a U-turn" : modifier === "straight" ? "Continue straight" : `Turn ${modifier}`;
  switch (type) {
    case "depart":
      return { text: road ? `Head along ${road}` : "Head out", icon: "↑" };
    case "arrive":
      return lastLeg ? { text: "You have arrived at your destination", icon: "🏁" } : { text: "Quest spot reached", icon: "⭐" };
    case "roundabout":
    case "rotary":
      return { text: `At the roundabout, take the ${ordinal(exit ?? 1)} exit${onto}`, icon: "⟳" };
    case "exit roundabout":
    case "exit rotary":
      return null;
    case "merge":
      return { text: `Merge ${modifier.replace("slight ", "")}${onto}`, icon };
    case "on ramp":
      return { text: `Take the ramp${modifier !== "straight" ? ` on the ${modifier.replace("slight ", "")}` : ""}`, icon };
    case "off ramp":
      return { text: `Take the exit${modifier !== "straight" ? ` on the ${modifier.replace("slight ", "")}` : ""}${onto}`, icon };
    case "fork":
      return { text: `Keep ${modifier.replace("slight ", "")} at the fork${onto}`, icon };
    case "new name":
    case "notification":
    case "continue":
      if (modifier === "straight") return null;
      return { text: `${turn}${onto}`, icon };
    default:
      return { text: `${turn}${onto}`, icon };
  }
}

export async function getRoute(points: LngLat[], mode: TravelMode): Promise<Route> {
  const path = points.map((p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`).join(";");
  const query = `route/v1/driving/${path}?overview=full&geometries=geojson&steps=true`;
  const urls = [`https://routing.openstreetmap.de/${PROFILE[mode]}/${query}`];
  if (mode === "car") urls.push(`https://router.project-osrm.org/${query}`);

  let data: OsrmResponse | null = null;
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": UA },
        signal: AbortSignal.timeout(12000),
        cache: "no-store",
      });
      data = (await res.json()) as OsrmResponse;
      if (data.code === "Ok" || data.code === "NoRoute") break;
    } catch {
      data = null;
    }
  }
  const r = data?.routes?.[0];
  if (!r) {
    throw new Error(data?.code === "NoRoute" ? "No route found between those places." : "Routing service is busy — try again.");
  }

  const coords = r.geometry.coordinates;
  const cum = cumulative(coords);
  const steps: Step[] = [];
  let cursor = 0;
  r.legs.forEach((leg, li) => {
    for (const s of leg.steps) {
      // Manoeuvres are vertices of the overview line; scan forward to find each.
      let best = cursor;
      let bestD = distance(coords[cursor], s.maneuver.location);
      for (let i = cursor + 1; i < coords.length && bestD > 1; i++) {
        const d = distance(coords[i], s.maneuver.location);
        if (d < bestD) {
          best = i;
          bestD = d;
        }
      }
      cursor = best;
      if (s.maneuver.type === "depart" && li > 0) continue;
      const d = describe(s, li === r.legs.length - 1);
      if (d) steps.push({ ...d, location: s.maneuver.location, offset: cum[best] });
    }
  });

  return { coords, distance: r.distance, duration: r.duration, steps };
}
