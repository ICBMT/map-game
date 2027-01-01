import type { NextConfig } from "next";
import { copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

// MapLibre runs its tile parsing in a module worker which must be served as a
// static file. Copy it (and the chunk it imports) so it always matches the
// installed version.
const out = join(process.cwd(), "public", "maplibre");
mkdirSync(out, { recursive: true });
for (const file of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) {
  copyFileSync(join(process.cwd(), "node_modules", "maplibre-gl", "dist", file), join(out, file));
}

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
    ];
  },
};

export default nextConfig;
