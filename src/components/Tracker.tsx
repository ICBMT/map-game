"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";
import type { LngLat } from "@/lib/types";
import MapView, { type MapHandle } from "./MapView";

interface Live {
  name: string;
  toName: string;
  status: string;
  route: LngLat[];
  trail: LngLat[];
  position: LngLat | null;
  heading: number;
  updatedAt: string;
  collected: number;
  total: number;
}

export default function Tracker({ shareId }: { shareId: string }) {
  const map = useRef<MapHandle>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [error, setError] = useState("");
  const framed = useRef(false);

  useEffect(() => {
    document.documentElement.dataset.theme = "explorer";
    let on = true;
    const load = () =>
      api<Live>(`/api/track/${shareId}`)
        .then((d) => {
          if (!on) return;
          setLive(d);
          setError("");
          if (d.position && !framed.current) {
            framed.current = true;
            map.current?.flyTo(d.position, 15.5);
          }
        })
        .catch((e: Error) => on && setError(e.message));
    void load();
    const id = setInterval(load, 3000);
    return () => {
      on = false;
      clearInterval(id);
    };
  }, [shareId]);

  return (
    <main className="app">
      <MapView
        ref={map}
        themeId="explorer"
        threeD
        route={live?.route}
        trail={live?.trail}
        player={live?.position ? { point: live.position, heading: live.heading } : null}
        vehicle="car"
        destination={live?.route.at(-1) ?? null}
      />
      <div className="panel turn">
        <span className="turn-icon">📡</span>
        <div className="min-w-0">
          <b className="block truncate">{error || (live ? `${live.name} → ${live.toName}` : "Connecting…")}</b>
          {live && (
            <span className="mt-1 flex flex-wrap items-center gap-1.5">
              {live.status === "active" ? (
                <span className="chip hot" style={{ "--loot": "#22c55e" } as React.CSSProperties}>● Live now</span>
              ) : live.status === "completed" ? (
                <span className="chip">🎉 Arrived safely</span>
              ) : (
                <span className="chip">Trip not active</span>
              )}
              <span className="chip tnum">💎 {live.collected}/{live.total}</span>
            </span>
          )}
          {live?.status === "active" && <span className="muted mt-1 block text-xs">Last update {new Date(live.updatedAt).toLocaleTimeString()}</span>}
        </div>
      </div>
      {live?.position && (
        <button className="btn primary absolute bottom-10 left-1/2 -translate-x-1/2" onClick={() => map.current?.flyTo(live.position!, 16)}>
          🎯 Find {live.name}
        </button>
      )}
    </main>
  );
}
