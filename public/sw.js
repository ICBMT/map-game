// WanderQuest service worker: fast reloads and an offline shell on any domain.
const SHELL = "wq-shell-v2";
const ASSETS = "wq-assets-v2";
const TILES = "wq-tiles-v2";
const PRECACHE = [
  "/",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/maplibre/maplibre-gl-worker.mjs",
  "/maplibre/maplibre-gl-shared.mjs",
];
const TILE_HOSTS = ["tiles.openfreemap.org", "s3.amazonaws.com"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      await cache.addAll(PRECACHE);
      // Also keep the scripts and styles the start page needs, so it boots offline.
      const html = await (await cache.match("/")).text();
      const assets = [...new Set(html.match(/\/_next\/static\/[^"'\\ )]+\.(?:js|css)/g) || [])];
      const assetCache = await caches.open(ASSETS);
      await Promise.all(assets.map((url) => assetCache.add(url).catch(() => {})));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  const keep = [SHELL, ASSETS, TILES];
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("wq-") && !keep.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cache, max) {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((k) => cache.delete(k)));
}

async function cacheFirst(request, name, max) {
  const cache = await caches.open(name);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) {
    await cache.put(request, res.clone());
    if (Math.random() < 0.05) await trim(cache, max);
  }
  return res;
}

async function networkFirst(request, fallback) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(request);
    if (res.ok) await cache.put(request, res.clone());
    return res;
  } catch (error) {
    const hit = (await cache.match(request)) || (fallback && (await cache.match(fallback)));
    if (hit) return hit;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith("/api/")) return; // live data only
    if (request.mode === "navigate") event.respondWith(networkFirst(request, "/"));
    else if (url.pathname.startsWith("/_next/static/")) event.respondWith(cacheFirst(request, ASSETS, 120));
    else if (url.pathname.startsWith("/icons/") || url.pathname.startsWith("/maplibre/") || url.pathname === "/manifest.webmanifest")
      event.respondWith(networkFirst(request));
  } else if (TILE_HOSTS.includes(url.hostname)) {
    // The tile index changes with each map release; everything else is immutable.
    if (url.pathname === "/planet") event.respondWith(networkFirst(request));
    else event.respondWith(cacheFirst(request, TILES, 1500));
  }
});
