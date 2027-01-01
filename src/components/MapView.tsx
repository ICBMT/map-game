"use client";

import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { RARITY, VEHICLES } from "@/lib/game";
import { circlePolygon } from "@/lib/geo";
import { applyTextures, buildStyle, themeById, tuneBuildings, type ThemeId } from "@/lib/client/themes";
import { TreasureLayer } from "@/lib/client/threeGems";
import type { Checkpoint, LngLat } from "@/lib/types";

export interface MapHandle {
  flyTo(point: LngLat, zoom?: number): void;
  fit(coords: LngLat[]): void;
  zoomBy(delta: number): void;
  north(): void;
  center(): LngLat;
}

export interface MapProps {
  themeId: ThemeId;
  threeD: boolean;
  route?: LngLat[];
  preview?: LngLat[][];
  trail?: LngLat[];
  checkpoints?: Checkpoint[];
  player?: { point: LngLat; heading: number } | null;
  vehicle?: string;
  destination?: LngLat | null;
  questSpots?: LngLat[];
  follow?: boolean;
  navigating?: boolean;
  onPick?: (point: LngLat) => void;
  onUserMove?: () => void;
  onError?: (message: string) => void;
}

type FC = GeoJSON.FeatureCollection;
const lines = (list: LngLat[][]): FC => ({
  type: "FeatureCollection",
  features: list
    .filter((c) => c.length > 1)
    .map((coordinates) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates } })),
});

function pin(className: string, html: string) {
  const el = document.createElement("div");
  el.className = className;
  el.innerHTML = html;
  return el;
}

const MapView = forwardRef<MapHandle, MapProps>(function MapView(props, ref) {
  const holder = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const latest = useRef(props);
  const markers = useRef(new Map<string, maplibregl.Marker>());
  const playerMarker = useRef<{ marker: maplibregl.Marker; vehicle: string } | null>(null);
  const extraMarkers = useRef<maplibregl.Marker[]>([]);
  // Three.js crystal layer; DOM emoji markers are only a fallback if it fails.
  const gemLayer = useRef<TreasureLayer | null>(null);
  const [threeReady, setThreeReady] = useState(false);

  useEffect(() => {
    latest.current = props;
  });

  const syncData = useCallback(() => {
    const map = mapRef.current;
    if (!map?.getSource("route")) return;
    const p = latest.current;
    const set = (id: string, data: FC) => (map.getSource(id) as maplibregl.GeoJSONSource).setData(data);
    set("route", lines(p.route ? [p.route] : []));
    set("preview", lines(p.preview ?? []));
    set("trail", lines(p.trail ? [p.trail] : []));
    const open = (p.checkpoints ?? []).filter((c) => !c.collected);
    const poly = (c: Checkpoint, radius: number, height: number): GeoJSON.Feature => ({
      type: "Feature",
      properties: { color: RARITY[c.rarity].color, height },
      geometry: { type: "Polygon", coordinates: [circlePolygon([c.lng, c.lat], radius)] },
    });
    set("zones", { type: "FeatureCollection", features: open.map((c) => poly(c, c.radius, 0)) });
    set("beacons", {
      type: "FeatureCollection",
      features: p.threeD ? open.map((c) => poly(c, 3, c.rarity === "legendary" ? 90 : 45)) : [],
    });
  }, []);

  const applyTerrain = useCallback(() => {
    const map = mapRef.current;
    if (!map?.getSource("terrain")) return;
    map.setTerrain(latest.current.threeD ? { source: "terrain", exaggeration: 1.2 } : null);
  }, []);

  // Create the map once.
  useEffect(() => {
    const p = latest.current;
    maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: holder.current!,
        style: buildStyle(themeById(p.themeId)),
        center: p.player?.point ?? [10, 30],
        zoom: p.player ? 15.5 : 1.8,
        pitch: p.threeD ? 55 : 0,
        maxPitch: 72,
        attributionControl: { compact: true },
      });
    } catch {
      p.onError?.("This device can't draw 3D maps (WebGL is unavailable).");
      return;
    }
    mapRef.current = map;
    map.on("style.load", () => {
      applyTextures(map, themeById(latest.current.themeId));
      tuneBuildings(map, themeById(latest.current.themeId), !!latest.current.navigating);
      applyTerrain();
      syncData();
      // (Re)add the Three.js treasure crystals — theme switches reload the style.
      try {
        if (!map.getLayer("treasure-3d")) {
          gemLayer.current ??= new TreasureLayer();
          map.addLayer(gemLayer.current as unknown as maplibregl.CustomLayerInterface, "road-label");
        }
        gemLayer.current?.setFeatures((latest.current.checkpoints ?? []).filter((c) => !c.collected));
        setThreeReady(true);
        for (const m of markers.current.values()) m.remove();
        markers.current.clear();
      } catch (e) {
        console.warn("treasure-3d layer unavailable:", e);
        setThreeReady(false);
      }
    });
    map.on("error", (e) => console.warn("map:", e.error?.message));
    map.on("contextmenu", (e) => latest.current.onPick?.([e.lngLat.lng, e.lngLat.lat]));
    // Long press on touch screens.
    let timer = 0;
    const cancel = () => clearTimeout(timer);
    map.on("touchstart", (e) => {
      cancel();
      if (e.originalEvent.touches.length === 1) {
        timer = window.setTimeout(() => latest.current.onPick?.([e.lngLat.lng, e.lngLat.lat]), 600);
      }
    });
    map.on("touchend", cancel);
    map.on("touchmove", cancel);
    map.on("movestart", cancel);
    for (const type of ["dragstart", "rotatestart", "pitchstart", "zoomstart"] as const) {
      map.on(type, (e) => {
        if ((e as { originalEvent?: Event }).originalEvent) latest.current.onUserMove?.();
      });
    }
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(holder.current!);
    const store = markers.current;
    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      store.clear();
      playerMarker.current = null;
      extraMarkers.current = [];
    };
  }, [applyTerrain, syncData]);

  // Theme switching.
  const firstTheme = useRef(true);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const theme = themeById(props.themeId);
    // A low render resolution upscaled with hard edges gives the blocky look.
    map.setPixelRatio(theme.pixel ? 0.5 : Math.min(window.devicePixelRatio, 2));
    if (firstTheme.current) firstTheme.current = false;
    else map.setStyle(buildStyle(theme), { diff: false });
  }, [props.themeId]);

  useEffect(() => {
    applyTerrain();
    mapRef.current?.easeTo({ pitch: props.threeD ? 58 : 0, duration: 600 });
    syncData();
  }, [props.threeD, applyTerrain, syncData]);

  useEffect(() => {
    const map = mapRef.current;
    if (map?.isStyleLoaded() || map?.getLayer("buildings")) tuneBuildings(map, themeById(latest.current.themeId), !!props.navigating);
  }, [props.navigating]);

  useEffect(syncData, [props.route, props.preview, props.trail, props.checkpoints, syncData]);

  // Keep the Three.js crystals in sync with open rewards.
  useEffect(() => {
    gemLayer.current?.setFeatures((props.checkpoints ?? []).filter((c) => !c.collected));
  }, [props.checkpoints]);

  // Reward markers — fallback only, used until/unless the 3D layer is live.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || threeReady) return;
    const open = (props.checkpoints ?? []).filter((c) => !c.collected);
    const ids = new Set(open.map((c) => c.id));
    for (const [id, m] of markers.current) {
      if (!ids.has(id)) {
        m.remove();
        markers.current.delete(id);
      }
    }
    for (const c of open) {
      if (markers.current.has(c.id)) continue;
      const el = pin("loot", `<div class="loot-bob"><span></span></div>`);
      el.style.setProperty("--loot", RARITY[c.rarity].color);
      el.querySelector("span")!.textContent = c.emoji;
      el.title = `${c.name} (${c.rarity})`;
      markers.current.set(
        c.id,
        new maplibregl.Marker({ element: el, anchor: "bottom", opacityWhenCovered: "0.6" }).setLngLat([c.lng, c.lat]).addTo(map),
      );
    }
  }, [props.checkpoints, threeReady]);

  // Destination and quest flags.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    extraMarkers.current.forEach((m) => m.remove());
    extraMarkers.current = [];
    const add = (point: LngLat, emoji: string) =>
      extraMarkers.current.push(
        new maplibregl.Marker({ element: pin("flag", `<span class="flag-inner">${emoji}</span>`), anchor: "bottom-left" }).setLngLat(point).addTo(map),
      );
    if (props.destination) add(props.destination, "🏁");
    props.questSpots?.forEach((q) => add(q, "❓"));
  }, [props.destination, props.questSpots]);

  // Player avatar and follow camera.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!props.player) {
      playerMarker.current?.marker.remove();
      playerMarker.current = null;
      return;
    }
    const vehicle = props.vehicle ?? "arrow";
    if (playerMarker.current?.vehicle !== vehicle) {
      playerMarker.current?.marker.remove();
      const emoji = VEHICLES.find((v) => v.id === vehicle)?.emoji;
      const el = pin(
        "me",
        `<div class="me-pulse"></div><svg class="me-arrow" viewBox="0 0 48 48"><path d="M24 4 42 42 24 33 6 42Z"/></svg>` +
          (vehicle === "arrow" ? "" : `<div class="me-emoji">${emoji}</div>`),
      );
      if (vehicle !== "arrow") el.classList.add("has-emoji");
      const marker = new maplibregl.Marker({ element: el }).setLngLat(props.player.point).addTo(map);
      playerMarker.current = { marker, vehicle };
    }
    const { point, heading } = props.player;
    playerMarker.current.marker.setLngLat(point);
    const arrow = playerMarker.current.marker.getElement().querySelector<SVGElement>(".me-arrow")!;
    arrow.style.transform = `rotate(${heading - map.getBearing()}deg)`;
    if (props.follow) {
      map.easeTo({
        center: point,
        ...(props.navigating
          ? { bearing: heading, zoom: 17, pitch: props.threeD ? 62 : 0, padding: { top: 180, bottom: 60, left: 0, right: 0 } }
          : {}),
        duration: 450,
        easing: (t) => t,
      });
    }
  }, [props.player, props.vehicle, props.follow, props.navigating, props.threeD]);

  useImperativeHandle(
    ref,
    () => ({
      flyTo: (point, zoom = 15.5) =>
        mapRef.current?.flyTo({ center: point, zoom, pitch: latest.current.threeD ? 55 : 0, duration: 1800 }),
      fit: (coords) => {
        const map = mapRef.current;
        if (!map || !coords.length) return;
        const bounds = coords.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(coords[0], coords[0]));
        const wide = window.innerWidth >= 768;
        map.fitBounds(bounds, {
          padding: wide ? { left: 440, top: 80, right: 80, bottom: 60 } : { top: 90, left: 40, right: 60, bottom: Math.round(window.innerHeight * 0.5) },
          pitch: latest.current.threeD ? 40 : 0,
          bearing: 0,
          maxZoom: 16.5,
          duration: 1200,
        });
      },
      zoomBy: (d) => mapRef.current?.easeTo({ zoom: mapRef.current.getZoom() + d, duration: 300 }),
      north: () => mapRef.current?.easeTo({ bearing: 0, duration: 500 }),
      center: () => {
        const c = mapRef.current?.getCenter();
        return c ? [c.lng, c.lat] : [0, 0];
      },
    }),
    [],
  );

  // Pixelated rendering for the Blockworld theme (set imperatively; the
  // holder div itself is created once by the map effect above).
  const themeId = props.themeId;
  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    if (themeById(themeId).pixel) el.dataset.pixel = "1";
    else delete el.dataset.pixel;
  }, [themeId]);

  return <div ref={holder} className="map-holder" />;
});

export default MapView;
