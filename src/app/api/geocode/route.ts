import { UA } from "@/lib/server/routing";
import { ApiError, handle } from "@/lib/server/trips";

export const dynamic = "force-dynamic";

interface Feature {
  geometry: { coordinates: [number, number] };
  properties: Record<string, string | undefined>;
}

/** Free OpenStreetMap search through Photon (supports type-ahead). */
export const GET = handle(async (req) => {
  const u = new URL(req.url);
  const q = u.searchParams.get("q")?.trim().slice(0, 120);
  if (!q) return { results: [] };
  const params = new URLSearchParams({ q, limit: "6", lang: "en" });
  const lat = Number(u.searchParams.get("lat") ?? NaN);
  const lng = Number(u.searchParams.get("lng") ?? NaN);
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    params.set("lat", String(lat));
    params.set("lon", String(lng));
  }
  const res = await fetch(`https://photon.komoot.io/api/?${params}`, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (!res?.ok) throw new ApiError("Search is busy — try again in a moment.", 502);
  const data = (await res.json()) as { features: Feature[] };
  return {
    results: data.features.map(({ geometry, properties: p }) => {
      const street = [p.street, p.housenumber].filter(Boolean).join(" ");
      const name = p.name ?? (street || p.city || "Unnamed place");
      const detail = [p.name ? street : "", p.city ?? p.county, p.state, p.country]
        .filter((x) => x && x !== name)
        .join(", ");
      return { name, detail, point: geometry.coordinates };
    }),
  };
});
