export interface SparkleDetail {
  /** Normalised screen position, 0–1 from top-left. */
  x: number;
  y: number;
  /** Hex colour for the burst; gold by default. */
  color?: string;
  big?: boolean;
  count?: number;
}

/** Fire a Three.js confetti burst (handled by <SparkleFX/>). Safe anywhere. */
export function sparkle(x: number, y: number, color?: string, big = false, count?: number) {
  if (typeof window === "undefined") return;
  const detail: SparkleDetail = { x, y, color, big, count };
  window.dispatchEvent(new CustomEvent<SparkleDetail>("wq:sparkle", { detail }));
}
