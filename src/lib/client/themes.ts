import type { Map as MapGL, StyleSpecification, LayerSpecification } from "maplibre-gl";

export type ThemeId = "explorer" | "midnight" | "minecraft" | "cyberpunk" | "treasure" | "candy";

export interface Theme {
  id: ThemeId;
  name: string;
  emoji: string;
  dark: boolean;
  pixel?: boolean;
  glow?: boolean;
  land: string;
  residential: string;
  grass: string;
  wood: string;
  park: string;
  sand: string;
  water: string;
  casing: string;
  road: string;
  major: string;
  motorway: string;
  path: string;
  buildings: [string, string, string];
  text: string;
  halo: string;
  route: string;
  routeCasing: string;
  quest: string;
  sky: [string, string, string];
  shadow: string;
}

export const THEMES: Theme[] = [
  {
    id: "explorer", name: "Explorer", emoji: "🌤️", dark: false,
    land: "#f3efe6", residential: "#ece7dc", grass: "#cfe8b0", wood: "#a9d48c", park: "#bfe39d", sand: "#f4e3b0",
    water: "#7cc7f2", casing: "#d3ccbd", road: "#ffffff", major: "#ffe08a", motorway: "#ffb45e", path: "#c9a36b",
    buildings: ["#e8ddcb", "#d6c6ee", "#a7b8f0"], text: "#38414f", halo: "#ffffff",
    route: "#4f46e5", routeCasing: "#ffffff", quest: "#f59e0b", sky: ["#7cc4ff", "#dff1ff", "#f3efe6"], shadow: "#6b5d45",
  },
  {
    id: "midnight", name: "Midnight", emoji: "🌙", dark: true,
    land: "#111a2e", residential: "#152038", grass: "#14302f", wood: "#11332c", park: "#15382f", sand: "#2b2a35",
    water: "#0a2a54", casing: "#0b1120", road: "#2c3a5a", major: "#46598a", motorway: "#6176b5", path: "#38456a",
    buildings: ["#1d2946", "#2b3a63", "#46599a"], text: "#cdd8f5", halo: "#0b1120",
    route: "#38bdf8", routeCasing: "#082f49", quest: "#fbbf24", sky: ["#050a1c", "#1d3362", "#111a2e"], shadow: "#000000",
  },
  {
    id: "minecraft", name: "Blockworld", emoji: "⛏️", dark: false, pixel: true,
    land: "#6aaa46", residential: "#79b352", grass: "#5d9b3c", wood: "#3b7426", park: "#54a036", sand: "#dbcf8e",
    water: "#3a66d8", casing: "#4a3520", road: "#a8a8a8", major: "#8f8f8f", motorway: "#6f6f6f", path: "#8a6338",
    buildings: ["#b08a54", "#8b8b8b", "#6e6e6e"], text: "#ffffff", halo: "#2b2b2b",
    route: "#ff3b30", routeCasing: "#3f0d0a", quest: "#ffd21f", sky: ["#78a7ff", "#c0d8ff", "#b9d4a5"], shadow: "#1d3a10",
  },
  {
    id: "cyberpunk", name: "Cyberpunk", emoji: "🌆", dark: true, glow: true,
    land: "#07030f", residential: "#0c0618", grass: "#071a1c", wood: "#082125", park: "#0a2228", sand: "#1d1024",
    water: "#050b2e", casing: "#000000", road: "#3b1d63", major: "#00e5ff", motorway: "#ff2bd6", path: "#5b2d8a",
    buildings: ["#160a2e", "#3a0f63", "#b1127f"], text: "#7df9ff", halo: "#07030f",
    route: "#f9f002", routeCasing: "#ff2bd6", quest: "#39ff14", sky: ["#05010d", "#5b0f6e", "#14062a"], shadow: "#000000",
  },
  {
    id: "treasure", name: "Treasure Map", emoji: "🏴‍☠️", dark: false,
    land: "#e9d3a1", residential: "#e2c992", grass: "#cfc581", wood: "#aaa862", park: "#bfbb72", sand: "#f0dca8",
    water: "#8fb5a8", casing: "#8a6436", road: "#f6e6bd", major: "#d9ac66", motorway: "#bf8444", path: "#7a4f24",
    buildings: ["#cfa86c", "#b88a52", "#96673a"], text: "#4a2c0f", halo: "#f3e0b3",
    route: "#b91c1c", routeCasing: "#f6e6bd", quest: "#1d4ed8", sky: ["#c9a96a", "#f0dca8", "#e9d3a1"], shadow: "#5a3a12",
  },
  {
    id: "candy", name: "Candy Land", emoji: "🍭", dark: false,
    land: "#ffe4f1", residential: "#ffd9ec", grass: "#c8f7d4", wood: "#a4eec0", park: "#b9f5cb", sand: "#fff0b8",
    water: "#9ee8ff", casing: "#ff9ccb", road: "#ffffff", major: "#fff3a3", motorway: "#ffc08f", path: "#d9a0ff",
    buildings: ["#ffc2e0", "#d7b8ff", "#a8d8ff"], text: "#7a1f5c", halo: "#ffffff",
    route: "#ff2f92", routeCasing: "#ffffff", quest: "#8b5cf6", sky: ["#ffb3d9", "#e5d4ff", "#ffe4f1"], shadow: "#b3487f",
  },
];

export const themeById = (id: string) => THEMES.find((t) => t.id === id) ?? THEMES[0];

const empty = { type: "geojson" as const, data: { type: "FeatureCollection" as const, features: [] } };
const DEM = {
  type: "raster-dem" as const,
  tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
  encoding: "terrarium" as const,
  tileSize: 256,
  maxzoom: 14,
  attribution: "Terrain: Mapzen / AWS Open Data",
};

export const OVERLAYS = ["preview", "route", "trail", "zones", "beacons"] as const;

export function buildStyle(t: Theme): StyleSpecification {
  const src = "omt";
  const fill = (id: string, layer: string, color: string, filter?: unknown, opacity = 1) =>
    ({
      id, type: "fill", source: src, "source-layer": layer,
      ...(filter ? { filter } : {}),
      paint: { "fill-color": color, "fill-opacity": opacity },
    }) as LayerSpecification;

  const width = (base: number) => ["interpolate", ["exponential", 1.5], ["zoom"], 8, base * 0.12, 13, base * 0.55, 16, base * 1.8, 19, base * 8];
  const road = (id: string, classes: string[], color: string, w: number, minzoom = 4, casing = false) =>
    ({
      id, type: "line", source: src, "source-layer": "transportation", minzoom,
      filter: ["match", ["get", "class"], classes, true, false],
      layout: { "line-cap": t.pixel ? "butt" : "round", "line-join": t.pixel ? "miter" : "round" },
      paint: casing
        ? { "line-color": t.casing, "line-width": width(w * 1.35) }
        : { "line-color": color, "line-width": width(w) },
    }) as unknown as LayerSpecification;

  const glow = (id: string, classes: string[], color: string, w: number) =>
    ({
      id, type: "line", source: src, "source-layer": "transportation",
      filter: ["match", ["get", "class"], classes, true, false],
      paint: { "line-color": color, "line-width": width(w * 2.6), "line-blur": width(w * 2), "line-opacity": 0.45 },
    }) as unknown as LayerSpecification;

  const label = (id: string, layer: string, extra: Record<string, unknown>, size: unknown, color = t.text) =>
    ({
      id, type: "symbol", source: src, "source-layer": layer, ...extra,
      layout: {
        "text-field": ["coalesce", ["get", "name:latin"], ["get", "name"]],
        "text-font": ["Noto Sans Bold"],
        "text-size": size,
        "text-max-width": 8,
        ...((extra.layout as object) ?? {}),
      },
      paint: { "text-color": color, "text-halo-color": t.halo, "text-halo-width": 1.6 },
    }) as unknown as LayerSpecification;

  const major = ["primary", "secondary", "tertiary"];
  const minor = ["minor", "service", "track"];
  const motor = ["motorway", "trunk"];
  const line = (id: string, source: string, paint: object, filter?: unknown) =>
    ({
      id, type: "line", source, ...(filter ? { filter } : {}),
      layout: { "line-cap": "round", "line-join": "round" },
      paint,
    }) as unknown as LayerSpecification;

  return {
    version: 8,
    projection: { type: "globe" },
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sky: {
      "sky-color": t.sky[0],
      "horizon-color": t.sky[1],
      "fog-color": t.sky[2],
      "sky-horizon-blend": 0.6,
      "horizon-fog-blend": 0.6,
      "fog-ground-blend": 0.7,
      "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 6, 0.4, 10, 0],
    },
    light: { anchor: "viewport", color: "#ffffff", intensity: 0.35 },
    sources: {
      [src]: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
      hills: DEM,
      terrain: DEM,
      preview: empty,
      route: empty,
      trail: empty,
      zones: empty,
      beacons: empty,
    },
    layers: [
      { id: "background", type: "background", paint: { "background-color": t.land } },
      fill("residential", "landuse", t.residential, ["match", ["get", "class"], ["residential", "suburb", "neighbourhood"], true, false]),
      fill("grass", "landcover", t.grass, ["match", ["get", "class"], ["grass", "farmland"], true, false]),
      fill("wood", "landcover", t.wood, ["==", ["get", "class"], "wood"]),
      fill("sand", "landcover", t.sand, ["==", ["get", "class"], "sand"]),
      fill("park", "park", t.park, ["==", ["geometry-type"], "Polygon"], 0.75),
      {
        id: "hillshade", type: "hillshade", source: "hills",
        paint: { "hillshade-exaggeration": 0.25, "hillshade-shadow-color": t.shadow, "hillshade-highlight-color": t.dark ? "#24304d" : "#ffffff" },
      },
      fill("water", "water", t.water),
      { id: "waterway", type: "line", source: src, "source-layer": "waterway", paint: { "line-color": t.water, "line-width": width(2) as never } },
      road("path", ["path", "pedestrian"], t.path, 1.4, 14),
      road("case-minor", minor, t.road, 4, 13, true),
      road("case-major", major, t.major, 6.5, 9, true),
      road("case-motor", motor, t.motorway, 8, 6, true),
      ...(t.glow ? [glow("glow-major", major, t.major, 6), glow("glow-motor", motor, t.motorway, 8)] : []),
      road("minor", minor, t.road, 4, 12),
      road("major", major, t.major, t.glow ? 3.5 : 6.5, 8),
      road("motor", motor, t.motorway, t.glow ? 5 : 8),
      road("rail", ["rail", "transit"], t.casing, 1.2, 11),
      {
        id: "buildings", type: "fill-extrusion", source: src, "source-layer": "building", minzoom: 14,
        paint: {
          "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 6], 0, t.buildings[0], 25, t.buildings[1], 90, t.buildings[2]],
          "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 14, 0, 15, ["coalesce", ["get", "render_height"], 6]],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": t.pixel ? 1 : 0.88,
        },
      },
      line("preview", "preview", { "line-color": t.quest, "line-width": 5, "line-dasharray": [1, 1.8] }),
      line("route-glow", "route", { "line-color": t.route, "line-width": 22, "line-blur": 14, "line-opacity": 0.55 }),
      line("route-casing", "route", { "line-color": t.routeCasing, "line-width": 11 }),
      line("route-line", "route", { "line-color": t.route, "line-width": 7 }),
      line("trail-line", "trail", { "line-color": t.quest, "line-width": 4, "line-dasharray": [0.2, 2] }),
      { id: "zone-fill", type: "fill", source: "zones", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.28 } },
      line("zone-line", "zones", { "line-color": ["get", "color"], "line-width": 3 }),
      {
        id: "beacons", type: "fill-extrusion", source: "beacons",
        paint: { "fill-extrusion-color": ["get", "color"], "fill-extrusion-height": ["get", "height"], "fill-extrusion-opacity": 0.55 },
      },
      label("road-label", "transportation_name", { minzoom: 13, layout: { "symbol-placement": "line" } }, 12),
      label("water-label", "water_name", { filter: ["==", ["geometry-type"], "Point"] }, 13),
      label("poi-label", "poi", { minzoom: 15.5, filter: ["<=", ["get", "rank"], 14] }, 11),
      label("place-label", "place", { filter: ["match", ["get", "class"], ["city", "town", "village", "suburb", "neighbourhood"], true, false] }, ["interpolate", ["linear"], ["zoom"], 4, 11, 14, 17]),
      label("country-label", "place", { maxzoom: 7, filter: ["==", ["get", "class"], "country"] }, 14),
    ],
  };
}

/** 16×16 block textures for the Blockworld theme, drawn on the fly. */
function pixelTexture(base: string, specks: string[], seed: number, bricks = false) {
  const c = document.createElement("canvas");
  c.width = c.height = 16;
  const g = c.getContext("2d")!;
  g.fillStyle = base;
  g.fillRect(0, 0, 16, 16);
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let x = 0; x < 16; x += 2)
    for (let y = 0; y < 16; y += 2)
      if (rnd() < 0.45) {
        g.fillStyle = specks[Math.floor(rnd() * specks.length)];
        g.fillRect(x, y, 2, 2);
      }
  if (bricks) {
    g.fillStyle = "rgba(0,0,0,.35)";
    for (let y = 0; y < 16; y += 4) {
      g.fillRect(0, y, 16, 1);
      g.fillRect((y % 8 ? 4 : 12), y, 1, 4);
    }
  }
  return g.getImageData(0, 0, 16, 16);
}

export function applyTextures(map: MapGL, t: Theme) {
  if (!t.pixel) return;
  const textures: [string, ImageData][] = [
    ["mc-grass", pixelTexture("#6aaa46", ["#5f9c3d", "#77b852", "#68a043"], 7)],
    ["mc-meadow", pixelTexture("#5d9b3c", ["#508a32", "#6cae47"], 11)],
    ["mc-leaves", pixelTexture("#3b7426", ["#2c5a1b", "#4c8c33", "#1f4712"], 23)],
    ["mc-water", pixelTexture("#3a66d8", ["#3560cc", "#4674e6", "#5b88f0"], 31)],
    ["mc-sand", pixelTexture("#dbcf8e", ["#d0c27c", "#e8dea6"], 41)],
    ["mc-planks", pixelTexture("#b08a54", ["#9d7843", "#bd9963"], 53, true)],
    ["mc-stone", pixelTexture("#8b8b8b", ["#7b7b7b", "#9b9b9b"], 67, true)],
  ];
  for (const [name, data] of textures) if (!map.hasImage(name)) map.addImage(name, data, { pixelRatio: 0.75 });
  map.setPaintProperty("background", "background-pattern", "mc-grass");
  for (const [layer, img] of [["grass", "mc-meadow"], ["park", "mc-meadow"], ["wood", "mc-leaves"], ["water", "mc-water"], ["sand", "mc-sand"]]) {
    map.setPaintProperty(layer, "fill-pattern", img);
  }
  map.setPaintProperty("residential", "fill-opacity", 0.25);
  map.setPaintProperty("buildings", "fill-extrusion-pattern", ["step", ["coalesce", ["get", "render_height"], 6], "mc-planks", 18, "mc-stone"]);
}

/** Keep the road readable: buildings turn low and see-through while driving. */
export function tuneBuildings(map: MapGL, t: Theme, navigating: boolean) {
  if (!map.getLayer("buildings")) return;
  const height: ["coalesce", ["get", string], number] = ["coalesce", ["get", "render_height"], 6];
  map.setPaintProperty("buildings", "fill-extrusion-height", [
    "interpolate", ["linear"], ["zoom"], 14, 0, 15, navigating ? ["min", height, t.pixel ? 9 : 24] : height,
  ]);
  map.setPaintProperty("buildings", "fill-extrusion-opacity", navigating ? 0.55 : t.pixel ? 1 : 0.88);
}
