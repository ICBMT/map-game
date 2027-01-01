"use client";

import { useMemo, useState } from "react";
import { levelInfo, RARITY, rarityRank, VEHICLES } from "@/lib/game";
import { formatDistance } from "@/lib/geo";
import type { Profile } from "@/lib/types";

const TABS = ["Treasures", "Badges", "Garage", "Trips"] as const;

const STATUS_STYLE: Record<string, { label: string; color: string }> = {
  completed: { label: "Completed", color: "#22c55e" },
  active: { label: "In progress", color: "#f59e0b" },
  abandoned: { label: "Abandoned", color: "#94a3b8" },
};

export default function Journal({ profile, onClose, onUpdate }: { profile: Profile; onClose: () => void; onUpdate: (body: { name?: string; vehicle?: string }) => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Treasures");
  const { player, stats } = profile;
  const lv = levelInfo(player.xp);
  const collection = useMemo(
    () => [...profile.collection].sort((a, b) => rarityRank(b.rarity) - rarityRank(a.rarity) || b.count - a.count),
    [profile.collection],
  );
  const toNext = Math.max(0, lv.next - player.xp);

  return (
    <div className="overlay" onClick={onClose}>
      <section className="panel modal" onClick={(e) => e.stopPropagation()} aria-label="Adventure journal">
        <div className="flex items-center gap-3">
          <div className="level-badge" style={{ "--p": lv.progress } as React.CSSProperties} aria-label={`Level ${lv.level}`}>
            <span>{lv.level}</span>
          </div>
          <div className="min-w-0 flex-1">
            <input
              className="w-full border-b-2 border-transparent bg-transparent text-xl font-black outline-none transition-colors focus:border-[var(--accent)]"
              defaultValue={player.name}
              maxLength={24}
              aria-label="Your explorer name"
              onBlur={(e) => e.target.value !== player.name && onUpdate({ name: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
            <div className="bar mt-1.5">
              <i style={{ width: `${lv.progress * 100}%` }} />
            </div>
            <p className="muted mt-1 text-xs font-bold">
              <span className="tnum">{player.xp} / {lv.next} XP</span> · {toNext} to level {lv.level + 1} · 🪙 <span className="tnum">{player.coins}</span>
            </p>
          </div>
          <button className="btn icon" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-2 text-center">
          {[
            [stats.trips, "trips"],
            [formatDistance(stats.distanceM), "travelled"],
            [stats.collected, "treasures"],
            [stats.quests, "quests"],
          ].map(([v, l]) => (
            <div key={l} className="tile">
              <b className="tnum block">{v}</b>
              <span className="muted text-[11px] font-bold uppercase tracking-wide">{l}</span>
            </div>
          ))}
        </div>

        <div className="seg mt-4" role="group" aria-label="Journal sections">
          {TABS.map((t) => (
            <button key={t} aria-pressed={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </div>

        <div className="mt-3 min-h-0 flex-1 overflow-auto" key={tab}>
          {tab === "Treasures" &&
            (collection.length ? (
              <div className="grid grid-cols-3 gap-2">
                {collection.map((c, i) => (
                  <div
                    key={c.name}
                    className={`tile loot-tile text-center ${c.rarity === "epic" || c.rarity === "legendary" ? "shine" : ""}`}
                    style={{ borderColor: RARITY[c.rarity].color, animation: `fadeUp .4s ${i * 40}ms both` }}
                    title={`${c.name} · ${c.rarity}`}
                  >
                    <div className="text-3xl">{c.emoji}</div>
                    <b className="block truncate text-xs">{c.name}</b>
                    <span className="text-[11px] font-black uppercase tracking-wide" style={{ color: RARITY[c.rarity].color }}>
                      ×{c.count} · {c.rarity}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted p-4 text-center">Your bag is empty. Start a journey and drive through the glowing crystals!</p>
            ))}

          {tab === "Badges" && (
            <div className="grid grid-cols-2 gap-2">
              {profile.badges.map((b, i) => (
                <div
                  key={b.id}
                  className={`tile flex items-center gap-2 ${b.earned ? "" : "locked-badge opacity-45 grayscale"}`}
                  style={{ animation: `fadeUp .4s ${i * 45}ms both` }}
                  title={b.earned ? "Earned!" : b.hint}
                >
                  <span className="text-2xl">{b.emoji}</span>
                  <span className="min-w-0">
                    <b className="block truncate text-sm">{b.earned ? b.name : "???"}</b>
                    <span className="muted block truncate text-[11px]">{b.hint}</span>
                  </span>
                  {b.earned && <span className="ml-auto" aria-label="Earned">✓</span>}
                </div>
              ))}
            </div>
          )}

          {tab === "Garage" && (
            <div className="grid grid-cols-2 gap-2">
              {VEHICLES.map((v, i) => {
                const owned = player.owned.includes(v.id);
                const active = player.vehicle === v.id;
                return (
                  <button
                    key={v.id}
                    className={`tile relative text-center ${active ? "selected" : ""}`}
                    style={{ animation: `fadeUp .4s ${i * 40}ms both` }}
                    disabled={active || (!owned && player.coins < v.price)}
                    onClick={() => onUpdate({ vehicle: v.id })}
                  >
                    {active && (
                      <span className="chip absolute right-1.5 top-1.5 !px-2 !py-0.5 text-[10px]" style={{ background: "var(--grad-accent)", color: "var(--accent-ink)", borderColor: "transparent" }}>
                        Equipped
                      </span>
                    )}
                    <div className="text-3xl">{v.emoji}</div>
                    <b className="block text-sm">{v.name}</b>
                    <span className="muted text-xs font-bold">{active ? "On the map" : owned ? "Tap to equip" : `🪙 ${v.price}`}</span>
                  </button>
                );
              })}
            </div>
          )}

          {tab === "Trips" &&
            (profile.history.length ? (
              <ul className="space-y-2">
                {profile.history.map((t, i) => {
                  const st = STATUS_STYLE[t.status] ?? { label: t.status, color: "#94a3b8" };
                  return (
                    <li key={t.id} className="tile flex items-center gap-3" style={{ animation: `fadeUp .4s ${i * 40}ms both` }}>
                      <span className="text-2xl">{t.mode === "car" ? "🚗" : t.mode === "bike" ? "🚲" : "🚶"}</span>
                      <span className="min-w-0 flex-1">
                        <b className="block truncate text-sm">{t.toName}</b>
                        <span className="muted tnum block text-xs">
                          {new Date(t.createdAt).toLocaleDateString()} · {formatDistance(t.distanceM)}
                          {t.simulated ? " · demo" : ""}
                        </span>
                      </span>
                      <span className="flex flex-col items-end gap-0.5">
                        <span className="tnum text-sm font-black">💎 {t.collected}/{t.total}</span>
                        <span className="text-[10px] font-black uppercase tracking-wide" style={{ color: st.color }}>{st.label}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="muted p-4 text-center">No trips yet — your first adventure is one search away.</p>
            ))}
        </div>
      </section>
    </div>
  );
}
