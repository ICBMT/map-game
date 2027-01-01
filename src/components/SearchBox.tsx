"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import type { LngLat } from "@/lib/types";

export interface Place {
  name: string;
  detail: string;
  point: LngLat;
}

export default function SearchBox({ placeholder, near, onSelect }: { placeholder: string; near: () => LngLat | null; onSelect: (p: Place) => void }) {
  const [q, setQ] = useState("");
  const [state, setState] = useState<{ q: string; results: Place[]; error?: string } | null>(null);
  const term = q.trim();

  useEffect(() => {
    if (term.length < 3) return;
    let live = true;
    const id = setTimeout(async () => {
      const at = near();
      const bias = at ? `&lng=${at[0].toFixed(3)}&lat=${at[1].toFixed(3)}` : "";
      try {
        const r = await api<{ results: Place[] }>(`/api/geocode?q=${encodeURIComponent(term)}${bias}`);
        if (live) setState({ q: term, results: r.results });
      } catch (e) {
        if (live) setState({ q: term, results: [], error: (e as Error).message });
      }
    }, 350);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [term, near]);

  const current = term.length >= 3 ? state : null;

  return (
    <div>
      <div className="field">
        <span aria-hidden>🔍</span>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          onKeyDown={(e) => {
            if (e.key === "Enter" && current?.results[0]) {
              onSelect(current.results[0]);
              setQ("");
            }
          }}
        />
        {q && (
          <button onClick={() => setQ("")} aria-label="Clear search">
            ✕
          </button>
        )}
      </div>
      {term.length >= 3 && (
        <ul className="mt-2 max-h-60 overflow-auto">
          {current?.q !== term && <li className="muted px-2 py-1 text-sm">Searching…</li>}
          {current?.q === term && !current.results.length && <li className="muted px-2 py-1 text-sm">{current.error ?? "No places found."}</li>}
          {current?.results.map((p, i) => (
            <li key={i}>
              <button
                className="row"
                onClick={() => {
                  onSelect(p);
                  setQ("");
                }}
              >
                <span>📍</span>
                <span className="min-w-0">
                  <b className="block truncate">{p.name}</b>
                  <span className="muted block truncate text-xs">{p.detail}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
