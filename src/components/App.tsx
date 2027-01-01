"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, loadProfile, storage } from "@/lib/client/api";
import { THEMES, type ThemeId } from "@/lib/client/themes";
import { useJourney } from "@/lib/client/useJourney";
import { canListen, lastSpoken, listen, setMuted, speak, unlockAudio } from "@/lib/client/voice";
import { levelInfo, RARITY } from "@/lib/game";
import { formatDistance, formatDuration, speakDistance } from "@/lib/geo";
import type { Checkpoint, LngLat, Profile, Quest, TravelMode } from "@/lib/types";
import InstallButton from "./InstallButton";
import Journal from "./Journal";
import MapView, { type MapHandle } from "./MapView";
import SearchBox, { type Place } from "./SearchBox";

const MODES: [TravelMode, string, string][] = [
  ["car", "🚗", "Drive"],
  ["bike", "🚲", "Cycle"],
  ["foot", "🚶", "Walk"],
];

export default function App() {
  const map = useRef<MapHandle>(null);
  const [theme, setTheme] = useState<ThemeId>("explorer");
  const [ready, setReady] = useState(false);
  const [threeD, setThreeD] = useState(true);
  const [mode, setMode] = useState<TravelMode>("car");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [journal, setJournal] = useState(false);
  const [themes, setThemes] = useState(false);
  const [toastMsg, setToast] = useState<{ text: string; id: number } | null>(null);
  const [burst, setBurst] = useState<{ cp: Checkpoint; xp: number; id: number } | null>(null);
  const [origin, setOrigin] = useState<Place | null>(null);
  const [pendingDest, setPendingDest] = useState<Place | null>(null);
  const [dropped, setDropped] = useState<Place | null>(null);
  const [follow, setFollow] = useState(true);
  const [muted, setMutedState] = useState(false);
  const [mic, setMic] = useState(false);
  const [heard, setHeard] = useState("");

  const toast = useCallback((text: string) => setToast({ text, id: Date.now() }), []);
  const refresh = useCallback(() => {
    loadProfile()
      .then(setProfile)
      .catch((e: Error) => toast(e.message));
  }, [toast]);
  const celebrate = useCallback((cp: Checkpoint, xp: number) => setBurst({ cp, xp, id: Date.now() }), []);

  const j = useJourney({ toast, celebrate, refresh });
  const { trip, phase, nav, gps, resume, startGps } = j;

  useEffect(() => {
    refresh();
    void resume();
    const boot = setTimeout(() => {
      const saved = storage.get("wq_theme") as ThemeId | null;
      if (saved && THEMES.some((t) => t.id === saved)) setTheme(saved);
      setReady(true);
    }, 0);
    // Centre on the user straight away if they already allowed location.
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((p) => {
        if (p.state === "granted") void startGps().then((f) => f && map.current?.flyTo(f.point));
      })
      .catch(() => {});
    return () => clearTimeout(boot);
  }, [refresh, resume, startGps]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    if (ready) storage.set("wq_theme", theme);
  }, [theme, ready]);

  useEffect(() => {
    if (!toastMsg) return;
    const id = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(id);
  }, [toastMsg]);
  useEffect(() => {
    if (!burst) return;
    const id = setTimeout(() => setBurst(null), 2600);
    return () => clearTimeout(id);
  }, [burst]);

  const quest = trip?.quests.find((q) => q.id === trip.activeQuestId) ?? null;
  const shownRoute = phase === "preview" && quest && trip?.status === "planned" ? quest.route : trip?.route;

  // Frame the whole journey while reviewing it.
  const fitKey = phase === "preview" || phase === "arrived" ? `${trip?.id}:${trip?.activeQuestId}:${phase}` : "";
  const routeRef = useRef<LngLat[]>([]);
  useEffect(() => {
    routeRef.current = [...(shownRoute?.coords ?? []), ...(phase === "preview" ? (trip?.quests.map((q) => q.poi) ?? []) : [])];
  });
  useEffect(() => {
    if (fitKey) map.current?.fit(routeRef.current);
  }, [fitKey]);

  const near = useCallback((): LngLat | null => gps?.point ?? map.current?.center() ?? null, [gps]);

  const locate = async () => {
    const f = await startGps();
    if (f) {
      setFollow(true);
      map.current?.flyTo(f.point, 16.5);
    }
  };

  const goTo = async (dest: Place, from?: Place | null) => {
    unlockAudio();
    setDropped(null);
    const start = from ?? origin ?? null;
    const point = start?.point ?? (await startGps())?.point;
    if (!point) {
      setPendingDest(dest);
      return;
    }
    setPendingDest(null);
    setFollow(true);
    await j.plan(point, dest.point, dest.name, mode);
  };

  const surprise = async () => {
    unlockAudio();
    const at = origin?.point ?? (await startGps())?.point ?? map.current?.center();
    if (!at) return;
    toast("Rolling the dice… 🎲");
    try {
      const pick = await api<{ name: string; point: LngLat }>(`/api/surprise?lng=${at[0]}&lat=${at[1]}&mode=${mode}`);
      const from = origin ?? (gps ? null : { name: "Map centre", detail: "", point: at });
      await goTo({ ...pick, detail: "" }, from);
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const startTrip = (simulate: boolean) => {
    setFollow(true);
    void j.start(simulate);
  };

  const end = () => {
    j.close();
    setOrigin(null);
  };

  const share = async () => {
    if (!trip) return;
    const url = `${location.origin}/track/${trip.shareId}`;
    try {
      if (navigator.share) await navigator.share({ title: "Follow my adventure", url });
      else {
        await navigator.clipboard.writeText(url);
        toast("Live tracking link copied!");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") window.prompt("Copy your live tracking link", url);
    }
  };

  const toggleMute = (next = !muted) => {
    setMutedState(next);
    setMuted(next);
  };

  // ---- Voice agent ----
  const command = (text: string) => {
    setHeard(text);
    const has = (re: RegExp) => re.test(text);
    const target = j.offer ?? (phase === "preview" ? trip?.quests[0] : undefined);
    const themeWord = THEMES.find((t) => text.includes(t.id) || text.includes(t.name.toLowerCase()) || (t.id === "cyberpunk" && text.includes("cyber")));
    const dest = text.match(/(?:navigate|take me|drive|go|directions) to (.+)/)?.[1];
    if (dest && (phase === "idle" || phase === "preview")) {
      const at = near();
      api<{ results: Place[] }>(`/api/geocode?q=${encodeURIComponent(dest)}${at ? `&lng=${at[0]}&lat=${at[1]}` : ""}`)
        .then((r) => {
          if (!r.results[0]) return speak(`I couldn't find ${dest}.`);
          speak(`Planning an adventure to ${r.results[0].name}.`);
          void goTo(r.results[0]);
        })
        .catch((e: Error) => toast(e.message));
    } else if (has(/(drop|cancel|abandon) (the )?quest/) && quest) {
      void j.chooseQuest(null);
    } else if (has(/unmute|sound on/)) {
      toggleMute(false);
      speak("I'm back!");
    } else if (has(/mute|be quiet|stop talking/)) toggleMute(true);
    else if (has(/\b(accept|yes|sure|let's do it)\b/) && target) void j.chooseQuest(target.id);
    else if (has(/\b(decline|no|skip|not now)\b/) && target) void j.declineQuest(target.id);
    else if (themeWord) {
      setTheme(themeWord.id);
      speak(`${themeWord.name} theme on.`);
    } else if (has(/next turn|what's next|where.*turn/)) {
      speak(j.nextStep ? `In ${speakDistance(j.nextStep.distance)}, ${j.nextStep.text}.` : "No more turns. Keep going.");
    } else if (has(/how (far|long)|time left|eta|arrive/) && trip) {
      const left = Math.max(0, trip.route.distance - j.progress);
      speak(`${speakDistance(left)} to go, about ${formatDuration((left / trip.route.distance) * trip.route.duration)}.`);
    } else if (has(/repeat|say that again/)) speak(lastSpoken() || "I haven't said anything yet.");
    else if (has(/score|rewards|treasure|points/)) speak(`You've collected ${j.session.items.length} treasures and ${j.session.xp} X P on this trip.`);
    else if (has(/overview|whole route/) && shownRoute) {
      setFollow(false);
      map.current?.fit(shownRoute.coords);
    } else if (has(/recenter|re-center|follow me/)) setFollow(true);
    else if (has(/\b(demo|simulate)\b/) && phase === "preview") startTrip(true);
    else if (has(/^(start|let's go|go)\b/) && phase === "preview") startTrip(false);
    else if (has(/end (the )?(trip|journey|navigation)|stop navigation|cancel trip/) && trip) {
      end();
      speak("Trip ended.");
    } else if (has(/surprise/) && phase === "idle") void surprise();
    else speak("Sorry, try: next turn, how far, accept, decline, or take me to a place.");
  };
  const commandRef = useRef(command);
  useEffect(() => {
    commandRef.current = command;
  });

  useEffect(() => {
    if (!mic) return;
    const stop = listen(
      (t) => commandRef.current(t),
      (reason) => {
        setMic(false);
        toast(reason);
      },
    );
    return () => stop?.();
  }, [mic, toast]);

  const toggleMic = () => {
    unlockAudio();
    if (mic) return setMic(false);
    if (!canListen()) return toast("Voice commands aren't supported in this browser — try Chrome, Edge or Safari. Spoken directions still work.");
    setHeard("");
    setMic(true);
  };

  const player = useMemo(() => {
    const f = phase === "navigating" || phase === "arrived" ? nav : gps;
    return f ? { point: f.point, heading: f.heading } : null;
  }, [phase, nav, gps]);

  const checkpoints = useMemo(() => trip?.checkpoints.filter((c) => !c.questId || c.questId === trip.activeQuestId), [trip]);
  const preview = useMemo(
    () => (trip && !trip.activeQuestId && (phase === "preview" || j.offer) ? trip.quests.map((q) => q.route.coords) : []),
    [trip, phase, j.offer],
  );
  const questSpots = useMemo(() => trip?.quests.filter((q) => q.id !== trip.activeQuestId).map((q) => q.poi), [trip]);
  const destination = useMemo(() => trip?.to ?? dropped?.point ?? pendingDest?.point ?? null, [trip, dropped, pendingDest]);

  const lv = levelInfo(profile?.player.xp ?? 0);
  const navigating = phase === "navigating";
  const total = trip?.route.distance ?? 0;
  const left = Math.max(0, total - j.progress);

  const questCard = (q: Quest, live: boolean) => {
    const on = trip?.activeQuestId === q.id;
    return (
      <article key={q.id} className={`quest ${on ? "selected" : ""}`}>
        <p className="quest-tag">⚔️ Side quest</p>
        <h3 className="font-bold">{q.title}</h3>
        <p className={`muted text-sm ${live ? "desktop-only" : ""}`}>{q.story}</p>
        <p className="mt-1 text-xs">
          +{formatDistance(q.extraDistance)} · +{formatDuration(q.extraDuration)} · <b>+{q.bonusXp} XP</b> · 🪙 {q.bonusCoins} · relic + bonus gems
        </p>
        <div className="mt-2 flex gap-2">
          {on ? (
            <button className="btn small flex-1" disabled={j.busy} onClick={() => void j.chooseQuest(null)}>
              ✓ Accepted — tap to drop
            </button>
          ) : (
            <>
              <button className="btn small primary flex-1" disabled={j.busy} onClick={() => void j.chooseQuest(q.id)}>
                Accept{live ? " quest" : ""}
              </button>
              <button className="btn small flex-1" disabled={j.busy} onClick={() => void j.declineQuest(q.id)}>
                Decline
              </button>
            </>
          )}
        </div>
      </article>
    );
  };

  return (
    <main className="app">
      {ready && (
        <MapView
          ref={map}
          themeId={theme}
          threeD={threeD}
          route={shownRoute?.coords}
          preview={preview}
          trail={navigating || phase === "arrived" ? j.trail : undefined}
          checkpoints={checkpoints}
          player={player}
          vehicle={profile?.player.vehicle}
          destination={destination}
          questSpots={questSpots}
          follow={follow && navigating}
          navigating={navigating}
          onUserMove={() => setFollow(false)}
          onError={toast}
          onPick={(point) => {
            if (phase === "idle") setDropped({ name: "Dropped pin", detail: `${point[1].toFixed(4)}, ${point[0].toFixed(4)}`, point });
          }}
        />
      )}

      {/* Top-right: level and tools */}
      <div className={`tools ${navigating ? "nav" : ""}`}>
        <button className="panel level-chip" onClick={() => profile && setJournal(true)} aria-label="Open adventure journal">
          <span className="level-badge small">{lv.level}</span>
          <span className="text-left leading-tight">
            <b className="block text-sm">{profile?.player.xp ?? 0} XP</b>
            <span className="muted text-xs">🪙 {profile?.player.coins ?? 0}</span>
          </span>
        </button>
        <button className="btn icon" onClick={() => setThemes((v) => !v)} aria-label="Map themes" title="Map themes">🎨</button>
        <button className={`btn icon ${threeD ? "primary" : ""}`} onClick={() => setThreeD((v) => !v)} aria-label="Toggle 3D" title="Toggle 3D">3D</button>
        <button className={`btn icon ${mic ? "primary listening" : ""}`} onClick={toggleMic} aria-label="Voice commands" title="Voice commands">🎙️</button>
        <button className="btn icon" onClick={() => toggleMute()} aria-label={muted ? "Unmute guide" : "Mute guide"} title="Guide sound">{muted ? "🔇" : "🔊"}</button>
        <button className={`btn icon ${navigating ? "desktop-only" : ""}`} onClick={() => (navigating ? setFollow(true) : void locate())} aria-label="My location" title="My location">🎯</button>
        <button className="btn icon desktop-only" onClick={() => map.current?.zoomBy(1)} aria-label="Zoom in">＋</button>
        <button className="btn icon desktop-only" onClick={() => map.current?.zoomBy(-1)} aria-label="Zoom out">－</button>
        <button className="btn icon desktop-only" onClick={() => map.current?.north()} aria-label="Face north">🧭</button>
      </div>

      {themes && (
        <div className="panel theme-picker">
          {THEMES.map((t) => (
            <button
              key={t.id}
              className={`theme-option ${t.id === theme ? "selected" : ""}`}
              onClick={() => {
                setTheme(t.id);
                setThemes(false);
              }}
            >
              <span className="swatch" style={{ background: `linear-gradient(135deg, ${t.land} 0 40%, ${t.water} 40% 62%, ${t.route} 62% 74%, ${t.park} 74%)` }} />
              <span className="text-xs font-bold">{t.emoji} {t.name}</span>
            </button>
          ))}
        </div>
      )}

      {mic && <div className="panel heard">🎙️ {heard ? `“${heard}”` : "Listening… try “next turn” or “take me to…”"}</div>}

      {/* Planning panel */}
      {(phase === "idle" || phase === "planning" || phase === "preview") && (
        <section className="panel sheet">
          <header className="mb-3 flex items-center justify-between">
            <h1 className="brand">🗺️ WanderQuest</h1>
            <span className="muted text-xs">every road has treasure</span>
          </header>

          {phase === "idle" && (
            <div className="space-y-3">
              {pendingDest ? (
                <>
                  <p className="text-sm">
                    Heading to <b>{pendingDest.name}</b>. Where are you starting from?
                  </p>
                  <SearchBox key="from" placeholder="Search your starting point" near={near} onSelect={(p) => { setOrigin(p); void goTo(pendingDest, p); }} />
                  <button className="btn w-full" onClick={() => { const p = { name: "Map centre", detail: "", point: map.current!.center() }; setOrigin(p); void goTo(pendingDest, p); }}>
                    Use the centre of the map
                  </button>
                  <button className="btn w-full" onClick={() => setPendingDest(null)}>Cancel</button>
                </>
              ) : (
                <>
                  <SearchBox key="to" placeholder="Where to, explorer?" near={near} onSelect={(p) => void goTo(p)} />
                  <div className="flex gap-2">
                    {MODES.map(([id, icon, label]) => (
                      <button key={id} className={`btn small flex-1 ${mode === id ? "primary" : ""}`} onClick={() => setMode(id)} aria-pressed={mode === id}>
                        {icon} {label}
                      </button>
                    ))}
                  </div>
                  {dropped ? (
                    <div className="tile">
                      <p className="text-sm">📍 {dropped.name} <span className="muted">{dropped.detail}</span></p>
                      <div className="mt-2 flex gap-2">
                        <button className="btn small primary flex-1" onClick={() => void goTo(dropped)}>Go here</button>
                        <button className="btn small flex-1" onClick={() => { setOrigin(dropped); setDropped(null); toast("Start point set. Now pick a destination."); }}>Start here</button>
                        <button className="btn small" onClick={() => setDropped(null)} aria-label="Remove pin">✕</button>
                      </div>
                    </div>
                  ) : (
                    <p className="muted text-xs">Tip: long-press (or right-click) the map to drop a pin.</p>
                  )}
                  {origin && (
                    <p className="text-xs">
                      Starting from <b>{origin.name}</b>{" "}
                      <button className="underline" onClick={() => setOrigin(null)}>use my location</button>
                    </p>
                  )}
                  <button className="btn w-full" onClick={() => void surprise()}>🎲 Surprise me with an adventure</button>
                  <InstallButton toast={toast} />
                </>
              )}
            </div>
          )}

          {phase === "planning" && (
            <div className="py-6 text-center">
              <div className="spinner mx-auto" />
              <p className="mt-3 font-bold">Scouting your adventure…</p>
              <p className="muted text-sm">Placing treasure and looking for side quests.</p>
              <button className="btn small mt-3" onClick={end}>Cancel</button>
            </div>
          )}

          {phase === "preview" && trip && shownRoute && (
            <div className="space-y-3">
              <div>
                <h2 className="truncate text-lg font-bold">{trip.toName}</h2>
                <p className="text-sm">
                  <b>{formatDuration(shownRoute.duration)}</b> · {formatDistance(shownRoute.distance)} · 💎 {checkpoints?.filter((c) => !c.collected).length} treasures
                </p>
              </div>
              {trip.status === "active" && <p className="tile text-sm">⏸️ You have a journey in progress. Resume when you're ready.</p>}
              <div className="flex gap-2">
                <button className="btn primary flex-1" disabled={j.busy} onClick={() => startTrip(false)}>▶ {trip.status === "active" ? "Resume" : "Start"} (GPS)</button>
                <button className="btn flex-1" disabled={j.busy} onClick={() => startTrip(true)}>🕹️ Demo drive</button>
              </div>
              {j.busy && <p className="muted text-sm">Updating route…</p>}
              {trip.status === "planned" && trip.quests.map((q) => questCard(q, false))}
              <button className="btn small w-full" onClick={end}>Cancel trip</button>
            </div>
          )}
        </section>
      )}

      {/* Navigation HUD */}
      {navigating && trip && (
        <>
          <div className="panel turn" aria-live="polite">
            <span className="turn-icon">{j.nextStep?.icon ?? "↑"}</span>
            <div className="min-w-0">
              <b className="block text-2xl">{formatDistance(j.nextStep?.distance ?? left)}</b>
              <span className="line-clamp-2 text-sm">{j.nextStep?.text ?? "Keep going"}</span>
              {j.nextStep?.then && <span className="muted block truncate text-xs">then {j.nextStep.then.icon} {j.nextStep.then.text}</span>}
            </div>
          </div>

          <div className="bottom-stack">
            {!follow && <button className="btn primary self-center" onClick={() => setFollow(true)}>🎯 Re-center</button>}
            {j.offer && <div className="panel p-2">{questCard(j.offer, true)}</div>}
            <div className="panel p-3">
              <div className="flex items-end justify-between gap-2">
                <div>
                  <b className="text-xl">{formatDuration((left / (total || 1)) * trip.route.duration)}</b>
                  <p className="muted text-xs">
                    {formatDistance(left)} left{nav && nav.speed > 0 && !j.simulating ? ` · ${Math.round(nav.speed * 3.6)} km/h` : ""}
                  </p>
                </div>
                <p className="text-sm font-bold">💎 {j.session.items.length} · +{j.session.xp} XP</p>
              </div>
              <div className="bar track mt-2">
                <i style={{ width: `${Math.min(100, (j.progress / (total || 1)) * 100)}%` }} />
              </div>
              {quest && (
                <div className="mt-2 flex items-center gap-2 text-xs">
                  <span className="flex-1">
                    ⚔️ {quest.title}: {trip.checkpoints.some((c) => c.questId === quest.id && c.kind === "relic" && c.collected) ? "relic found! 🎉" : `find the relic at ${quest.poiName}`}
                  </span>
                  <button className="btn small" disabled={j.busy} onClick={() => void j.chooseQuest(null)}>Drop</button>
                </div>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {j.simulating && (
                  <>
                    <span className="muted text-xs">Demo speed</span>
                    {[1, 3, 8].map((r) => (
                      <button key={r} className={`btn small ${j.simRate === r ? "primary" : ""}`} onClick={() => j.setSimRate(r)}>{r}×</button>
                    ))}
                  </>
                )}
                <span className="flex-1" />
                <button className="btn small" onClick={() => void share()}>📡 Share live</button>
                <button className="btn small danger" onClick={end}>End</button>
              </div>
            </div>
          </div>
        </>
      )}

      {phase === "arrived" && trip && (
        <div className="overlay">
          <section className="panel modal text-center">
            <div className="text-6xl">🏆</div>
            <h2 className="mt-2 text-2xl font-bold">Adventure complete!</h2>
            <p className="muted">{trip.toName}</p>
            <p className="mt-3 text-3xl font-bold">+{j.session.xp} XP</p>
            <p className="muted text-sm">includes {j.session.bonus} arrival bonus</p>
            <div className="my-4 flex flex-wrap justify-center gap-2 overflow-auto">
              {j.session.items.map((c) => (
                <span key={c.id} className="tile text-2xl" title={c.name} style={{ borderColor: RARITY[c.rarity].color }}>{c.emoji}</span>
              ))}
            </div>
            <div className="flex gap-2">
              <button className="btn flex-1" onClick={() => { end(); setJournal(true); }}>📖 Journal</button>
              <button className="btn primary flex-1" onClick={end}>New adventure</button>
            </div>
          </section>
        </div>
      )}

      {burst && (
        <div key={burst.id} className="burst" style={{ "--loot": RARITY[burst.cp.rarity].color } as React.CSSProperties}>
          {Array.from({ length: 24 }, (_, i) => (
            <i key={i} style={{ "--a": `${i * 15}deg`, "--d": `${110 + (i % 4) * 35}px`, background: ["#fbbf24", "#34d399", "#38bdf8", "#f472b6"][i % 4] } as React.CSSProperties} />
          ))}
          <div className="panel burst-card">
            <div className="text-5xl">{burst.cp.emoji}</div>
            <b className="block">{burst.cp.name}</b>
            <span className="text-xs font-bold uppercase" style={{ color: RARITY[burst.cp.rarity].color }}>{burst.cp.rarity}</span>
            <b className="block text-lg">+{burst.xp} XP</b>
          </div>
        </div>
      )}

      {journal && profile && (
        <Journal
          profile={profile}
          onClose={() => setJournal(false)}
          onUpdate={(body) => {
            api<Profile>("/api/player", { method: "POST", body })
              .then(setProfile)
              .catch((e: Error) => toast(e.message));
          }}
        />
      )}

      {toastMsg && <div key={toastMsg.id} className="panel toast" role="status">{toastMsg.text}</div>}
    </main>
  );
}
