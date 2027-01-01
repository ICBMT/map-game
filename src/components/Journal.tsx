"use client";

import { useState } from "react";
import { levelInfo, RARITY, VEHICLES } from "@/lib/game";
import { formatDistance } from "@/lib/geo";
import type { Profile } from "@/lib/types";

const TABS = ["Treasures", "Badges", "Garage", "Trips"] as const;

export default function Journal({ profile, onClose, onUpdate }: { profile: Profile; onClose: () => void; onUpdate: (body: { name?: string; vehicle?: string }) => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Treasures");
  const { player, stats } = profile;
  const lv = levelInfo(player.xp);
  return (
    <div className="overlay" onClick={onClose}>
      <section className="panel modal" onClick={(e) => e.stopPropagation()} aria-label="Adventure journal">
        <div className="flex items-center gap-3">
          <div className="level-badge">{lv.level}</div>
          <div className="min-w-0 flex-1">
            <input
              className="w-full bg-transparent text-xl font-bold outline-none"
              defaultValue={player.name}
              maxLength={24}
              aria-label="Your explorer name"
              onBlur={(e) => e.target.value !== player.name && onUpdate({ name: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
            <div className="bar mt-1">
              <i style={{ width: `${lv.progress * 100}%` }} />
            </div>
            <p className="muted mt-1 text-xs">
              {player.xp} / {lv.next} XP · 🪙 {player.coins}
            </p>
          </div>
          <button className="btn icon" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-2 text-center">
          {[
            [stats.trips, "trips"],
            [formatDistance(stats.distanceM), "travelled"],
            [stats.collected, "treasures"],
            [stats.quests, "quests"],
          ].map(([v, l]) => (
            <div key={l} className="tile">
              <b className="block">{v}</b>
              <span className="muted text-[11px]">{l}</span>
            </div>
          ))}
        </div>

        <div className="mt-4 flex gap-1">
          {TABS.map((t) => (
            <button key={t} className={`btn small flex-1 ${t === tab ? "primary" : ""}`} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </div>

        <div className="mt-3 min-h-0 flex-1 overflow-auto">
          {tab === "Treasures" &&
            (profile.collection.length ? (
              <div className="grid grid-cols-3 gap-2">
                {profile.collection.map((c) => (
                  <div key={c.name} className="tile text-center" style={{ borderColor: RARITY[c.rarity].color }}>
                    <div className="text-3xl">{c.emoji}</div>
                    <b className="block text-xs">{c.name}</b>
                    <span className="muted text-[11px]">×{c.count} · {c.rarity}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted p-4 text-center">Your bag is empty. Start a journey and drive through the glowing circles!</p>
            ))}

          {tab === "Badges" && (
            <div className="grid grid-cols-2 gap-2">
              {profile.badges.map((b) => (
                <div key={b.id} className={`tile flex items-center gap-2 ${b.earned ? "" : "opacity-40 grayscale"}`}>
                  <span className="text-2xl">{b.emoji}</span>
                  <span>
                    <b className="block text-sm">{b.name}</b>
                    <span className="muted text-[11px]">{b.hint}</span>
                  </span>
                </div>
              ))}
            </div>
          )}

          {tab === "Garage" && (
            <div className="grid grid-cols-2 gap-2">
              {VEHICLES.map((v) => {
                const owned = player.owned.includes(v.id);
                const active = player.vehicle === v.id;
                return (
                  <button key={v.id} className={`tile text-center ${active ? "selected" : ""}`} disabled={active || (!owned && player.coins < v.price)} onClick={() => onUpdate({ vehicle: v.id })}>
                    <div className="text-3xl">{v.emoji}</div>
                    <b className="block text-sm">{v.name}</b>
                    <span className="muted text-xs">{active ? "Equipped" : owned ? "Tap to equip" : `🪙 ${v.price}`}</span>
                  </button>
                );
              })}
            </div>
          )}

          {tab === "Trips" &&
            (profile.history.length ? (
              <ul className="space-y-2">
                {profile.history.map((t) => (
                  <li key={t.id} className="tile flex items-center gap-3">
                    <span className="text-2xl">{t.mode === "car" ? "🚗" : t.mode === "bike" ? "🚲" : "🚶"}</span>
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-sm">{t.toName}</b>
                      <span className="muted text-xs">
                        {new Date(t.createdAt).toLocaleDateString()} · {formatDistance(t.distanceM)} · {t.status}
                        {t.simulated ? " · demo" : ""}
                      </span>
                    </span>
                    <span className="text-sm">💎 {t.collected}/{t.total}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted p-4 text-center">No trips yet.</p>
            ))}
        </div>
      </section>
    </div>
  );
}
