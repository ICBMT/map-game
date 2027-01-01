import type { LngLat } from "./types";

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export function distance(a: LngLat, b: LngLat) {
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearing(a: LngLat, b: LngLat) {
  const y = Math.sin(rad(b[0] - a[0])) * Math.cos(rad(b[1]));
  const x =
    Math.cos(rad(a[1])) * Math.sin(rad(b[1])) -
    Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[0] - a[0]));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

export function destinationPoint(p: LngLat, bearingDeg: number, metres: number): LngLat {
  const d = metres / R;
  const t = rad(bearingDeg);
  const lat1 = rad(p[1]);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(t));
  const lng2 =
    rad(p[0]) +
    Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return [deg(lng2), deg(lat2)];
}

export function cumulative(coords: LngLat[]) {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + distance(coords[i - 1], coords[i]));
  return cum;
}

export function pointAt(coords: LngLat[], cum: number[], offset: number): { point: LngLat; heading: number } {
  if (coords.length < 2) return { point: coords[0], heading: 0 };
  let lo = 1;
  let hi = coords.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] < offset) lo = mid + 1;
    else hi = mid;
  }
  const a = coords[lo - 1];
  const b = coords[lo];
  const span = cum[lo] - cum[lo - 1];
  const f = span > 0 ? Math.max(0, Math.min(1, (offset - cum[lo - 1]) / span)) : 0;
  return { point: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], heading: bearing(a, b) };
}

/** Closest point on segment ab to p (equirectangular approximation, fine for short segments). */
export function projectSegment(p: LngLat, a: LngLat, b: LngLat) {
  const k = Math.cos(rad(p[1]));
  const ax = (a[0] - p[0]) * k;
  const ay = a[1] - p[1];
  const dx = (b[0] - a[0]) * k;
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
  const point: LngLat = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  return { point, t, dist: distance(p, point) };
}

/**
 * Snap a position to the route. Looks near the previous offset first so that
 * out-and-back detours don't jump to the wrong leg.
 */
export function projectRoute(p: LngLat, coords: LngLat[], cum: number[], hint: number, window = 600) {
  const search = (min: number, max: number) => {
    let best = { offset: hint, dist: Infinity };
    for (let i = 1; i < coords.length; i++) {
      if (cum[i] < min || cum[i - 1] > max) continue;
      const s = projectSegment(p, coords[i - 1], coords[i]);
      if (s.dist < best.dist) best = { offset: cum[i - 1] + (cum[i] - cum[i - 1]) * s.t, dist: s.dist };
    }
    return best;
  };
  const near = search(hint - 80, hint + window);
  if (near.dist < 60) return near;
  const any = search(0, Infinity);
  return any.dist + 30 < near.dist ? any : near;
}

export function circlePolygon(center: LngLat, radius: number, sides = 36): LngLat[] {
  const ring: LngLat[] = [];
  for (let i = 0; i <= sides; i++) ring.push(destinationPoint(center, (i / sides) * 360, radius));
  return ring;
}

export function formatDistance(m: number) {
  if (m < 950) return `${Math.max(0, Math.round(m / 10) * 10)} m`;
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
}

export function speakDistance(m: number) {
  if (m < 950) return `${Math.max(10, Math.round(m / (m < 100 ? 10 : 50)) * (m < 100 ? 10 : 50))} meters`;
  const km = Math.round(m / 100) / 10;
  return `${km} kilometer${km === 1 ? "" : "s"}`;
}

export function formatDuration(s: number) {
  const min = Math.max(1, Math.round(s / 60));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}
