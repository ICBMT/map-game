"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, loadProfile, storage } from "@/lib/client/api";
import { sparkle } from "@/lib/client/fx";
import { THEMES, type ThemeId } from "@/lib/client/themes";
import { useJourney, type CollectMeta } from "@/lib/client/useJourney";
import { canListen, fanfare, lastSpoken, listen, setMuted, speak, unlockAudio } from "@/lib/client/voice";
import { levelInfo, RARITY } from "@/lib/game";
import { formatDistance, formatDuration, speakDistance } from "@/lib/geo";
import type { Checkpoint, LngLat, Profile, Quest, TravelMode } from "@/lib/types";
import InstallButton from "./InstallButton";
import Journal from "./Journal";
import MapView, { type MapHandle } from "./MapView";
import SearchBox, { type Place } from "./SearchBox";
import SparkleFX from "./SparkleFX";

const MODES: [TravelMode, string, string][] = [
  ["car", "🚗", "Drive"],
  ["bike", "🚲", "Cycle"],
  ["foot", "🚶", "Walk"],
];

const PLANNING_TIPS = [
  "Scouting rare treasure spots…",
  "Treasure is scarce out there — every gem counts.",
  "Checking for side quests worth the detour…",
  "Saving an epic chest for your arrival…",
];

/** Animated number that eases toward its target (arrival XP counter). */
function useCountUp(target: number, active: boolean) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!active) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      if (reduced) {
        setValue(target);
        return;
      }
      const p = Math.min(1, (t - t0) / 950);
      setValue(Math.round(target * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, active]);
  return value;
}

interface Burst {
  cp: Checkpoint;
  xp: number;
  coins: number;
  multiplier: number;
  id: number;
  ms: number;
}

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
  const [burst, setBurst] = useState<Burst | null>(null);
  const [levelUp, setLevelUp] = useState<{ level: number; id: number } | null>(null);
  const [coach, setCoach] = useState(false);
  const [origin, setOrigin] = useState<Place | null>(null);
  const [pendingDest, setPendingDest] = useState<Place | null>(null);
  const [dropped, setDropped] = useState<Place | null>(null);
  const [follow, setFollow] = useState(true);
  const [muted, setMutedState] = useState(false);
  const [mic, setMic] = useState(false);
  const [heard, setHeard] = useState("");
  const [tipIdx, setTipIdx] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(true);

  const toast = useCallback((text: string) => setToast({ text, id: Date.now() }), []);
  const refresh = useCallback(() => {
    loadProfile()
      .then(setProfile)
      .catch((e: Error) => toast(e.message));
  }, [toast]);
  const celebrate = useCallback((cp: Checkpoint, xp: number, meta: CollectMeta) => {
    const big = cp.rarity === "legendary" || cp.rarity === "epic";
    setBurst({
      cp,
      xp,
      coins: meta.coins,
      multiplier: meta.multiplier,
      id: Date.now(),
      ms: cp.rarity === "legendary" ? 3400 : big ? 2800 : 2200,
    });
    sparkle(0.5, 0.4, RARITY[cp.rarity].color, big);
  }, []);

  const j = useJourney({ toast, celebrate, refresh });
  const { trip, phase, nav, gps, resume, startGps } = j;

  useEffect(() => {
    refresh();
    void resume();
    const boot = setTimeout(() => {
      const saved = storage.get("wq_theme") as ThemeId | null;
      if (saved && THEMES.some((t) => t.id === saved)) setTheme(saved);
      if (storage.get("wq_coach") !== "seen") setCoach(true);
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
    const id = setTimeout(() => setBurst(null), burst.ms);
    return () => clearTimeout(id);
  }, [burst]);

  // Level-up celebration: watch XP cross a threshold.
  const prevLevel = useRef<number | null>(null);
  const profileXp = profile?.player.xp;
  useEffect(() => {
    if (profileXp === undefined) return;
    const lv = levelInfo(profileXp).level;
    if (prevLevel.current !== null && lv > prevLevel.current) {
      setLevelUp({ level: lv, id: Date.now() });
      sparkle(0.5, 0.45, "#fbbf24", true);
      fanfare();
    }
    prevLevel.current = lv;
  }, [profileXp]);
  useEffect(() => {
    if (!levelUp) return;
    const id = setTimeout(() => setLevelUp(null), 2800);
    return () => clearTimeout(id);
  }, [levelUp]);

  // Rotating planning tips.
  useEffect(() => {
    if (phase !== "planning") return;
    const id = setInterval(() => setTipIdx((i) => (i + 1) % PLANNING_TIPS.length), 2200);
    return () => clearInterval(id);
  }, [phase]);

  // Arrival fireworks.
  useEffect(() => {
    if (phase !== "arrived") return;
    sparkle(0.5, 0.38, "#fbbf24", true);
    const a = setTimeout(() => sparkle(0.28, 0.3, "#38bdf8", false), 380);
    const b = setTimeout(() => sparkle(0.72, 0.3, "#f472b6", false), 720);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [phase]);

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
    setSheetOpen(true);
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
    } else if (has(/(next|nearest) (treasure|gem|reward)/)) {
      speak(
        j.nextTreasure
          ? `${j.nextTreasure.cp.emoji} ${j.nextTreasure.distance < 60 ? "Right here — grab it!" : `${formatDistance(j.nextTreasure.distance)} ahead`}: a ${j.nextTreasure.cp.rarity} ${j.nextTreasure.cp.name}.`
          : "No treasure ahead on this route. The chest waits at the end!",
      );
    } else if (has(/(gps|signal|accuracy|location)/)) {
      speak(gps ? `GPS signal is ${j.gpsQuality?.label.toLowerCase() ?? "good"}, within about ${Math.round(gps.accuracy)} metres.` : "No GPS fix yet. You can run the demo drive instead.");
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
    else speak("Sorry, try: next turn, how far, next treasure, accept, decline, or take me to a place.");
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
  const arrivalXp = useCountUp(j.session.xp, phase === "arrived");

  // ETA: trust the smoothed real speed once moving; fall back to route timing.
  const etaSeconds =
    !j.simulating && j.smoothSpeed > 0.6 && left > 0 ? left / j.smoothSpeed : total > 0 ? (left / total) * trip!.route.duration : 0;
  const streakMultiplier = 1 + Math.min(Math.max(0, j.session.items.length - 1), 10) * 0.1;
  const openTreasure = checkpoints?.filter((c) => !c.collected && c.kind === "gem").length ?? 0;
  const mounted = navigating || phase === "arrived";

  const questCard = (q: Quest, live: boolean) => {
    const on = trip?.activeQuestId === q.id;
    return (
      <article key={q.id} className={`quest ${on ? "selected" : ""}`}>
        <span className="quest-tag">⚔️ Side quest</span>
        <h3 className="mt-1 font-black">{q.title}</h3>
        <p className="muted text-sm line-clamp-3">{q.story}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <span className="chip">🛣 +{formatDistance(q.extraDistance)}</span>
          <span className="chip">⏱ +{formatDuration(q.extraDuration)}</span>
          <span className="chip" style={{ borderColor: "#f59e0b", color: "#d97706" }}>⭐ +{q.bonusXp} XP</span>
          <span className="chip">🪙 {q.bonusCoins}</span>
          <span className="chip">👑 relic + gems</span>
        </div>
        <div className="mt-2.5 flex gap-2">
          {on ? (
            <button className="btn small flex-1" disabled={j.busy} onClick={() => void j.chooseQuest(null)}>
              ✓ Accepted — tap to drop
            </button>
          ) : (
            <>
              <button className="btn small primary flex-1" disabled={j.busy} onClick={() => void j.chooseQuest(q.id)}>
                Accept{live ? " quest" : ""}
              </button>
              <button className="btn small ghost flex-1" disabled={j.busy} onClick={() => void j.declineQuest(q.id)}>
                Decline
              </button>
            </>
          )}
        </div>
      </article>
    );
  };

  const gpsChip = j.gpsQuality && (
    <span className="chip" title={`GPS accuracy ≈ ${Math.round(j.gpsQuality.accuracy)} m`}>
      <span className={`gpsbars ${j.gpsQuality.bars <= 1 ? "bad" : j.gpsQuality.bars === 2 ? "warn" : ""}`} aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <i key={i} className={i < j.gpsQuality!.bars ? "on" : ""} />
        ))}
      </span>
      GPS {j.gpsQuality.label} · ±{Math.round(j.gpsQuality.accuracy)} m
    </span>
  );

  return (
    <main className="app">
      <SparkleFX />
      {ready && (
        <MapView
          ref={map}
          themeId={theme}
          threeD={threeD}
          route={shownRoute?.coords}
          preview={preview}
          trail={mounted ? j.trail : undefined}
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

      {!mounted && (
        <button className="panel brand-pill" onClick={() => profile && setJournal(true)} aria-label="Open adventure journal">
          <span className="logo-mark" aria-hidden />
          <span className="text-left leading-tight">
            <span className="brand-name block">WanderQuest</span>
            <span className="brand-tag block">Every road has treasure</span>
          </span>
        </button>
      )}

      {/* Top-right: level + tools */}
      <div className={`tools ${navigating ? "nav" : ""}`}>
        <button className="panel level-chip" onClick={() => profile && setJournal(true)} aria-label="Open adventure journal">
          <span className="level-badge small" style={{ "--p": lv.progress } as React.CSSProperties}>
            <span>{lv.level}</span>
          </span>
          <span className="chip-text text-left leading-tight">
            <b className="tnum block text-sm">{profile?.player.xp ?? 0} XP</b>
            <span className="muted text-xs">🪙 {profile?.player.coins ?? 0}</span>
          </span>
        </button>
        <div className="panel toolbar">
          <button className={`tool-btn ${themes ? "active" : ""}`} onClick={() => setThemes((v) => !v)} aria-label="Map themes" title="Map themes">🎨</button>
          <button className={`tool-btn ${threeD ? "active" : ""}`} onClick={() => setThreeD((v) => !v)} aria-label="Toggle 3D" title="Toggle 3D buildings">3D</button>
          <button className={`tool-btn ${mic ? "active listening" : ""}`} onClick={toggleMic} aria-label="Voice commands" title="Voice commands">🎙️</button>
          <button className="tool-btn" onClick={() => toggleMute()} aria-label={muted ? "Unmute guide" : "Mute guide"} title="Guide sound">{muted ? "🔇" : "🔊"}</button>
          <button className="tool-btn" onClick={() => (navigating ? setFollow(true) : void locate())} aria-label="My location" title="My location">🎯</button>
          <button className="tool-btn desktop-only" onClick={() => map.current?.zoomBy(1)} aria-label="Zoom in">＋</button>
          <button className="tool-btn desktop-only" onClick={() => map.current?.zoomBy(-1)} aria-label="Zoom out">－</button>
          <button className="tool-btn desktop-only" onClick={() => map.current?.north()} aria-label="Face north">🧭</button>
        </div>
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

      {mic && (
        <div className="panel heard">
          <span className="eq" aria-hidden><i /><i /><i /><i /></span>
          <span className="truncate">{heard ? `“${heard}”` : "Listening… try “next treasure” or “take me to…”"}</span>
        </div>
      )}

      {/* Planning panel */}
      {(phase === "idle" || phase === "planning" || phase === "preview") && (
        <section className={`panel sheet ${sheetOpen ? "" : "collapsed"}`}>
          <button
            className="btn ghost sheet-toggle"
            onClick={() => setSheetOpen((v) => !v)}
            aria-expanded={sheetOpen}
            aria-label={sheetOpen ? "Collapse panel" : "Expand panel"}
            title={sheetOpen ? "Hide panel to see the map" : "Show panel"}
          >
            {sheetOpen ? "▾" : "▴"}
          </button>
          {!sheetOpen && (
            <div className="fade-up pr-10" key={`collapsed-${phase}`}>
              {phase === "planning" && (
                <p className="flex items-center gap-2 text-sm font-bold"><span className="spinner" aria-hidden /> Planning your adventure…</p>
              )}
              {phase === "preview" && trip && (
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <b className="block truncate text-sm">{trip.toName}</b>
                    <span className="muted tnum text-xs">💎 {openTreasure} treasures · 🎁 epic chest</span>
                  </div>
                  <button className="btn small primary" disabled={j.busy} onClick={() => startTrip(false)}>▶ Start</button>
                </div>
              )}
              {phase === "idle" && (
                <p className="text-sm"><b>🗺️ Plan a trip</b> <span className="muted">— tap ▴ to search a destination</span></p>
              )}
            </div>
          )}
          <div className={sheetOpen ? "" : "hidden"}>
          {phase === "idle" && (
            <div className="space-y-3 fade-up" key="idle">
              {pendingDest ? (
                <>
                  <p className="text-sm">
                    Heading to <b>{pendingDest.name}</b>. Where are you starting from?
                  </p>
                  <SearchBox key="from" placeholder="Search your starting point" near={near} onSelect={(p) => { setOrigin(p); void goTo(pendingDest, p); }} />
                  <button className="btn w-full" onClick={() => { const p = { name: "Map centre", detail: "", point: map.current!.center() }; setOrigin(p); void goTo(pendingDest, p); }}>
                    Use the centre of the map
                  </button>
                  <button className="btn ghost w-full" onClick={() => setPendingDest(null)}>Cancel</button>
                </>
              ) : (
                <>
                  <div className="pr-9">
                    <h1 className="text-[1.35rem] font-black leading-tight">Where to, explorer?</h1>
                    <p className="muted text-sm">Rare gems along the way, optional side quests, and an epic chest waiting at the end.</p>
                  </div>
                  <SearchBox key="to" placeholder="Search a destination…" near={near} onSelect={(p) => void goTo(p)} />
                  <div className="seg" role="group" aria-label="Travel mode">
                    {MODES.map(([id, icon, label]) => (
                      <button key={id} aria-pressed={mode === id} onClick={() => setMode(id)}>
                        <span aria-hidden>{icon}</span> {label}
                      </button>
                    ))}
                  </div>
                  {coach && (
                    <div className="coach">
                      <span className="text-xl" aria-hidden>✨</span>
                      <p className="flex-1 text-sm">
                        <b>How it works:</b> drive through the glowing crystals to collect treasure. Gems are <b>scarce by design</b> — chain pickups on one trip to build a <b>streak bonus</b> up to ×2.
                      </p>
                      <button className="btn ghost small" aria-label="Dismiss tips" onClick={() => { setCoach(false); storage.set("wq_coach", "seen"); }}>✕</button>
                    </div>
                  )}
                  {dropped ? (
                    <div className="tile">
                      <p className="text-sm">📍 {dropped.name} <span className="muted">{dropped.detail}</span></p>
                      <div className="mt-2 flex gap-2">
                        <button className="btn small primary flex-1" onClick={() => void goTo(dropped)}>Go here</button>
                        <button className="btn small flex-1" onClick={() => { setOrigin(dropped); setDropped(null); toast("Start point set. Now pick a destination."); }}>Start here</button>
                        <button className="btn small ghost" onClick={() => setDropped(null)} aria-label="Remove pin">✕</button>
                      </div>
                    </div>
                  ) : (
                    <p className="muted text-xs">Tip: long-press (or right-click) the map to drop a pin anywhere.</p>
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
            <div className="space-y-3 fade-up py-1" aria-live="polite">
              <div className="skel h-8 w-3/5" />
              <div className="skel skel-line" />
              <div className="skel skel-line w-5/6" />
              <div className="skel skel-line w-2/3" />
              <div className="mt-4 flex items-center gap-2">
                <span className="spinner" aria-hidden />
                <p className="font-bold">{PLANNING_TIPS[tipIdx]}</p>
              </div>
              <button className="btn ghost small" onClick={end}>Cancel</button>
            </div>
          )}

          {phase === "preview" && trip && shownRoute && (
            <div className="space-y-3 fade-up" key="preview">
              <div className="pr-9">
                <h2 className="truncate text-xl font-black">{trip.toName}</h2>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className="chip tnum">⏱ {formatDuration(shownRoute.duration)}</span>
                  <span className="chip tnum">🛣 {formatDistance(shownRoute.distance)}</span>
                  <span className="chip" style={{ borderColor: RARITY.epic.color }}>💎 {openTreasure} treasure{openTreasure === 1 ? "" : "s"}</span>
                  <span className="chip" style={{ borderColor: RARITY.legendary.color }}>🎁 epic chest</span>
                  {(checkpoints?.reduce((a, c) => a + (c.collected ? 0 : c.xp), 0) ?? 0) > 0 && (
                    <span className="chip tnum">⭐ up to {checkpoints?.reduce((a, c) => a + (c.collected ? 0 : c.xp), 0)} XP</span>
                  )}
                </div>
                {openTreasure > 0 && (
                  <p className="muted mt-1.5 text-xs">
                    Gems are spaced about {formatDistance(shownRoute.distance / (openTreasure + 1))} apart on this route — rare, so hunt them down. Chain pickups to raise your streak to ×2.
                  </p>
                )}
              </div>
              {trip.status === "active" && <p className="tile text-sm">⏸️ You have a journey in progress. Resume when you&apos;re ready.</p>}
              <div className="flex gap-2">
                <button className="btn primary cta flex-[1.35]" disabled={j.busy} onClick={() => startTrip(false)}>▶ {trip.status === "active" ? "Resume" : "Start"} · GPS</button>
                <button className="btn cta flex-1" disabled={j.busy} onClick={() => startTrip(true)}>🕹️ Demo drive</button>
              </div>
              {j.busy && <p className="muted text-sm">Updating route…</p>}
              {trip.status === "planned" && trip.quests.map((q, i) => (
                <div key={q.id} style={{ animationDelay: `${i * 120}ms` }} className="[&>*]:h-full">{questCard(q, false)}</div>
              ))}
              <button className="btn ghost small w-full" onClick={end}>Cancel trip</button>
            </div>
          )}
          </div>
        </section>
      )}

      {/* Navigation HUD */}
      {navigating && trip && (
        <>
          <div className="panel turn" aria-live="polite">
            <span className="turn-icon" key={`${j.nextStep?.index ?? "end"}:${j.nextStep?.icon ?? ""}`} aria-hidden>{j.nextStep?.icon ?? "🏁"}</span>
            <div className="min-w-0">
              <b className="tnum block text-2xl leading-none">{formatDistance(j.nextStep?.distance ?? left)}</b>
              <span className="mt-1 line-clamp-2 block text-sm font-bold">{j.nextStep?.text ?? "Keep going"}</span>
              {j.nextStep?.then && <span className="muted block truncate text-xs">then {j.nextStep.then.icon} {j.nextStep.then.text}</span>}
            </div>
          </div>

          <div className="bottom-stack">
            <div className="flex flex-wrap items-center gap-1.5">
              {j.offRoute && <span className="chip offroute">🧭 Off route — recalculating…</span>}
              {gpsChip}
              {!j.simulating && j.smoothSpeed > 0.6 && <span className="chip tnum">🏎 {Math.round(j.smoothSpeed * 3.6)} km/h</span>}
              {j.simulating && <span className="chip">🕹️ Demo drive</span>}
              {j.nextTreasure && (
                <span
                  className={`chip tnum ${j.nextTreasure.distance < 220 ? "hot" : ""}`}
                  style={{ "--loot": RARITY[j.nextTreasure.cp.rarity].color } as React.CSSProperties}
                  title={`${j.nextTreasure.cp.name} · ${j.nextTreasure.cp.rarity}`}
                >
                  {j.nextTreasure.cp.emoji} {j.nextTreasure.cp.rarity} treasure in {formatDistance(j.nextTreasure.distance)}
                </span>
              )}
              {!follow && <button className="btn primary small" onClick={() => setFollow(true)}>🎯 Re-center</button>}
            </div>
            {j.offer && <div className="panel p-2">{questCard(j.offer, true)}</div>}
            <div className="panel p-3">
              <div className="flex items-end justify-between gap-2">
                <div>
                  <b className="tnum text-[1.4rem] leading-none">{formatDuration(etaSeconds)}</b>
                  <p className="muted tnum mt-0.5 text-xs">{formatDistance(left)} left · {trip.toName}</p>
                </div>
                <div className="text-right">
                  <p className="tnum text-sm font-black">💎 {j.session.items.length} · ⭐ +{j.session.xp} · 🪙 {j.session.coins}</p>
                  {j.session.items.length >= 2 && (
                    <p className="text-xs font-black text-orange-500">🔥 streak ×{streakMultiplier.toFixed(1)}</p>
                  )}
                </div>
              </div>
              <div className="bar mt-2.5" role="progressbar" aria-valuenow={Math.round((j.progress / (total || 1)) * 100)} aria-valuemin={0} aria-valuemax={100}>
                <i style={{ width: `${Math.min(100, (j.progress / (total || 1)) * 100)}%` }} />
              </div>
              {quest && (
                <div className="mt-2 flex items-center gap-2 text-xs">
                  <span className="flex-1">
                    ⚔️ {quest.title}: {trip.checkpoints.some((c) => c.questId === quest.id && c.kind === "relic" && c.collected) ? "relic found! 🎉" : `find the relic at ${quest.poiName}`}
                  </span>
                  <button className="btn small ghost" disabled={j.busy} onClick={() => void j.chooseQuest(null)}>Drop</button>
                </div>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {j.simulating && (
                  <>
                    <span className="muted text-xs font-bold">Demo speed</span>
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
          <section className="modal text-center">
            <div className="burst-emoji" aria-hidden>🏆</div>
            <h2 className="mt-1 text-2xl font-black">Adventure complete!</h2>
            <p className="muted truncate">{trip.toName}</p>
            <p className="count-up mt-3 text-4xl font-black text-amber-500">+{arrivalXp} XP</p>
            <p className="muted text-sm">including +{j.session.bonus} arrival bonus · 🪙 {j.session.coins} coins banked</p>
            <div className="my-4 flex flex-wrap justify-center gap-2">
              {j.session.items.map((c, i) => (
                <span
                  key={c.id}
                  className="tile arrive-item text-2xl"
                  title={`${c.name} · ${c.rarity}`}
                  style={{ borderColor: RARITY[c.rarity].color, animationDelay: `${150 + i * 90}ms` }}
                >
                  {c.emoji}
                </span>
              ))}
              {!j.session.items.length && <p className="muted text-sm">No treasure this time — the chest still paid out!</p>}
            </div>
            <div className="mb-4 flex flex-wrap justify-center gap-1.5">
              <span className="chip tnum">💎 {j.session.items.length} collected</span>
              <span className="chip tnum">🛣 {formatDistance(trip.route.distance)}</span>
              <span className="chip tnum">⏱ {formatDuration(trip.route.duration)}</span>
            </div>
            <div className="flex gap-2">
              <button className="btn flex-1" onClick={() => { end(); setJournal(true); }}>📖 Journal</button>
              <button className="btn primary flex-1" onClick={end}>New adventure</button>
            </div>
          </section>
        </div>
      )}

      {burst && (
        <div key={burst.id} className="burst" aria-live="polite">
          <div className="panel burst-card" style={{ "--loot": RARITY[burst.cp.rarity].color, borderColor: RARITY[burst.cp.rarity].color } as React.CSSProperties}>
            <div className="burst-emoji">{burst.cp.emoji}</div>
            <b className="block leading-tight">{burst.cp.name}</b>
            <span className="burst-rarity" style={{ color: RARITY[burst.cp.rarity].color }}>{burst.cp.rarity}</span>
            <b className="tnum block text-xl">+{burst.xp} XP</b>
            <span className="tnum muted block text-sm font-bold">🪙 +{burst.coins} coins</span>
            {burst.multiplier > 1.05 && (
              <span className="chip mt-1" style={{ borderColor: "#f97316", color: "#ea580c" }}>🔥 streak ×{burst.multiplier.toFixed(1)}</span>
            )}
          </div>
        </div>
      )}

      {levelUp && (
        <div key={levelUp.id} className="burst" aria-live="polite">
          <div className="panel levelup-card">
            <div className="text-4xl" aria-hidden>⭐</div>
            <b className="block text-xl font-black">LEVEL UP!</b>
            <span className="muted text-sm font-bold">You reached level {levelUp.level}</span>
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
