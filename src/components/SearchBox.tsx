"use client";

import { useEffect, useRef, useState } from "react";
import { api, storage } from "@/lib/client/api";
import type { LngLat } from "@/lib/types";

export interface Place {
  name: string;
  detail: string;
  point: LngLat;
}

const RECENT_KEY = "wq_recent_places";
const MAX_RECENT = 5;

function loadRecents(): Place[] {
  try {
    const raw = storage.get(RECENT_KEY);
    const parsed = raw ? (JSON.parse(raw) as Place[]) : [];
    return Array.isArray(parsed) ? parsed.filter((p) => p?.name && Array.isArray(p.point)).slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

export default function SearchBox({ placeholder, near, onSelect }: { placeholder: string; near: () => LngLat | null; onSelect: (p: Place) => void }) {
  const [q, setQ] = useState("");
  const [state, setState] = useState<{ q: string; results: Place[]; error?: string } | null>(null);
  const [active, setActive] = useState(0);
  const [recents, setRecents] = useState<Place[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const term = q.trim();

  useEffect(() => {
    const id = setTimeout(() => setRecents(loadRecents()), 0);
    return () => clearTimeout(id);
  }, []);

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
    }, 320);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [term, near]);

  const current = term.length >= 3 ? state : null;
  const results = current?.q === term ? current.results : [];
  const searching = term.length >= 3 && current?.q !== term;

  const choose = (p: Place) => {
    setRecents((prev) => {
      const next = [p, ...prev.filter((r) => !(r.name === p.name && Math.abs(r.point[0] - p.point[0]) < 0.001 && Math.abs(r.point[1] - p.point[1]) < 0.001))].slice(0, MAX_RECENT);
      storage.set(RECENT_KEY, JSON.stringify(next));
      return next;
    });
    onSelect(p);
    setQ("");
    inputRef.current?.blur();
  };

  const clearRecents = () => {
    setRecents([]);
    storage.set(RECENT_KEY, null);
  };

  return (
    <div>
      <div className="field">
        <span aria-hidden>🔍</span>
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          autoComplete="off"
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, Math.max(0, results.length - 1)));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter") {
              const pick = results[active] ?? results[0];
              if (pick) choose(pick);
            } else if (e.key === "Escape") {
              setQ("");
              inputRef.current?.blur();
            }
          }}
        />
        {searching && <span className="spinner" aria-label="Searching" />}
        {q && !searching && (
          <button onClick={() => setQ("")} aria-label="Clear search">✕</button>
        )}
      </div>

      {term.length < 3 && recents.length > 0 && (
        <div className="mt-2.5">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="muted text-[11px] font-black uppercase tracking-wider">Recent places</span>
            <button className="muted text-[11px] font-bold underline" onClick={clearRecents}>clear</button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {recents.map((p, i) => (
              <button key={`${p.name}-${i}`} className="recent-chip" style={{ animationDelay: `${i * 50}ms` }} onClick={() => choose(p)} title={p.detail}>
                📍 {p.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {term.length >= 3 && (
        <ul className="mt-2 max-h-60 overflow-auto" role="listbox" aria-label="Search results">
          {searching && <li className="muted px-2 py-1 text-sm">Searching…</li>}
          {!searching && !results.length && <li className="muted px-2 py-1 text-sm">{current?.error ?? "No places found."}</li>}
          {results.map((p, i) => (
            <li key={i} style={{ animationDelay: `${i * 35}ms` }}>
              <button
                className={`row ${i === active ? "active" : ""}`}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(p)}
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
