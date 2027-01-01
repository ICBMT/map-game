import { destinationPoint, distance } from "@/lib/geo";
import { findPois } from "@/lib/server/quests";
import { handle, toLngLat } from "@/lib/server/trips";

export const dynamic = "force-dynamic";

/** "Surprise me": a random interesting place within reach. */
export const GET = handle(async (req) => {
  const u = new URL(req.url);
  const here = toLngLat([Number(u.searchParams.get("lng")), Number(u.searchParams.get("lat"))]);
  const mode = u.searchParams.get("mode");
  const radius = mode === "foot" ? 1200 : mode === "bike" ? 3000 : 6000;
  const pois = (await findPois(here, radius)).filter((p) => distance(p.point, here) > radius * 0.2);
  const pick = pois[Math.floor(Math.random() * pois.length)];
  if (pick) return { name: pick.name, point: pick.point };
  return { name: "Mystery Destination", point: destinationPoint(here, Math.random() * 360, radius * 0.4) };
});
