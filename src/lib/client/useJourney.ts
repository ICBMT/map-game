"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cumulative, distance, formatDuration, pointAt, projectRoute, projectSegment, speakDistance } from "@/lib/geo";
import type { Checkpoint, LngLat, Quest, Route, TravelMode, Trip } from "@/lib/types";
import { api, storage } from "./api";
import { fanfare, popSound, rewardSound, speak, unlockAudio } from "./voice";

export type Phase = "idle" | "planning" | "preview" | "navigating" | "arrived";

export interface Fix {
  point: LngLat;
  heading: number;
  speed: number;
  accuracy: number;
}

export interface Session {
  xp: number;
  coins: number;
  items: Checkpoint[];
  bonus: number;
}

const SIM_SPEED: Record<TravelMode, number> = { car: 14, bike: 5, foot: 1.6 };
const CUES: Record<TravelMode, [number, number, number]> = { car: [500, 180, 45], bike: [220, 80, 25], foot: [100, 45, 15] };
const TRIP_KEY = "wq_trip";

const fresh = (): Session => ({ xp: 0, coins: 0, items: [], bonus: 0 });
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export interface CollectMeta {
  streak: number;
  multiplier: number;
  coins: number;
}

export interface GpsQuality {
  /** 1 (weak) – 4 (excellent) signal bars. */
  bars: number;
  label: string;
  accuracy: number;
}

export function gpsQualityOf(accuracy: number): GpsQuality {
  if (accuracy <= 15) return { bars: 4, label: "Excellent", accuracy };
  if (accuracy <= 35) return { bars: 3, label: "Good", accuracy };
  if (accuracy <= 80) return { bars: 2, label: "Fair", accuracy };
  return { bars: 1, label: "Weak", accuracy };
}

export function useJourney(opts: {
  toast: (msg: string) => void;
  celebrate: (c: Checkpoint, xp: number, meta: CollectMeta) => void;
  refresh: () => void;
}) {
  const [trip, setTripState] = useState<Trip | null>(null);
  const [phase, setPhaseState] = useState<Phase>("idle");
  const [gps, setGps] = useState<Fix | null>(null);
  const [nav, setNav] = useState<Fix | null>(null);
  const [progress, setProgress] = useState(0);
  const [trail, setTrail] = useState<LngLat[]>([]);
  const [offer, setOffer] = useState<Quest | null>(null);
  const [session, setSession] = useState<Session>(fresh);
  const [simulating, setSimulating] = useState(false);
  const [simRate, setSimRate] = useState(3);
  const [busy, setBusy] = useState(false);
  const [offRoute, setOffRoute] = useState(false);
  const [smoothSpeed, setSmoothSpeed] = useState(0);

  const tripRef = useRef<Trip | null>(null);
  const phaseRef = useRef<Phase>("idle");
  const gpsRef = useRef<Fix | null>(null);
  const optsRef = useRef(opts);
  const rate = useRef(3);
  const run = useRef({
    simulate: false,
    offset: 0,
    prev: null as LngLat | null,
    spoken: new Set<string>(),
    offCount: 0,
    lastReroute: 0,
    lastPost: 0,
    offered: false,
    offerAt: 0,
    busy: false,
    session: fresh(),
    pending: new Map<string, Promise<void>>(),
    retryAt: new Map<string, number>(),
    speedSmooth: null as number | null,
  });
  const offerRef = useRef<Quest | null>(null);
  const cumRef = useRef<{ route: Route; cum: number[] } | null>(null);
  const watchId = useRef<number | null>(null);
  const waiters = useRef<((f: Fix | null) => void)[]>([]);

  useEffect(() => {
    optsRef.current = opts;
    rate.current = simRate;
  });

  const setTrip = useCallback((t: Trip | null) => {
    tripRef.current = t;
    setTripState(t);
  }, []);
  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);
  const showOffer = useCallback((q: Quest | null) => {
    offerRef.current = q;
    setOffer(q);
  }, []);

  const cumFor = (route: Route) => {
    if (cumRef.current?.route !== route) cumRef.current = { route, cum: cumulative(route.coords) };
    return cumRef.current.cum;
  };

  const collect = useCallback(
    (cp: Checkpoint, at: LngLat) => {
      const r = run.current;
      const t = tripRef.current;
      if (!t || r.pending.has(cp.id) || (r.retryAt.get(cp.id) ?? 0) > Date.now()) return;
      const job = api<{ xp: number; coins: number; questBonus: number; streak?: number; multiplier?: number }>(
        `/api/trips/${t.id}/collect`,
        {
          method: "POST",
          body: { checkpointId: cp.id, position: at },
        },
      )
        .then((res) => {
          const cur = tripRef.current;
          if (cur) setTrip({ ...cur, checkpoints: cur.checkpoints.map((c) => (c.id === cp.id ? { ...c, collected: true } : c)) });
          if (!res.xp) return;
          r.session = {
            ...r.session,
            xp: r.session.xp + res.xp,
            coins: r.session.coins + res.coins,
            items: [...r.session.items, cp],
          };
          setSession(r.session);
          rewardSound(cp.rarity);
          const meta: CollectMeta = { streak: res.streak ?? 0, multiplier: res.multiplier ?? 1, coins: res.coins };
          optsRef.current.celebrate(cp, res.xp, meta);
          const streakLine = meta.multiplier > 1.05 ? ` Streak bonus times ${meta.multiplier.toFixed(1)}!` : "";
          speak(
            res.questBonus
              ? `Side quest complete! You found the ${cp.rarity} ${cp.name}. Plus ${res.xp} X P!${streakLine}`
              : `${cp.rarity === "common" ? "Nice!" : "Wow!"} You collected ${cp.name}. Plus ${res.xp} X P.${streakLine}`,
          );
          optsRef.current.refresh();
        })
        .catch(() => {
          r.retryAt.set(cp.id, Date.now() + 3000);
        })
        .finally(() => r.pending.delete(cp.id));
      r.pending.set(cp.id, job);
    },
    [setTrip],
  );

  const reroute = useCallback(
    async (body: { action: "quest" | "reroute"; questId?: string | null; position?: LngLat }) => {
      const t = tripRef.current;
      const r = run.current;
      if (!t || r.busy) return false;
      r.busy = true;
      setBusy(true);
      try {
        const next = await api<Trip>(`/api/trips/${t.id}`, { method: "PATCH", body });
        r.offset = 0;
        r.spoken.clear();
        r.offCount = 0;
        setOffRoute(false);
        setProgress(0);
        setTrip({ ...next, status: t.status });
        return true;
      } catch (e) {
        optsRef.current.toast((e as Error).message);
        return false;
      } finally {
        r.busy = false;
        setBusy(false);
      }
    },
    [setTrip],
  );

  const arrive = useCallback(
    async (point: LngLat) => {
      const t = tripRef.current;
      if (!t) return;
      const r = run.current;
      setPhase("arrived");
      showOffer(null);
      const chest = t.checkpoints.find((c) => c.kind === "chest" && !c.collected);
      if (chest) collect(chest, [chest.lng, chest.lat]);
      await Promise.all(r.pending.values());
      try {
        const res = await api<{ bonus: number }>(`/api/trips/${t.id}`, {
          method: "PATCH",
          body: { action: "finish", position: point },
        });
        r.session = { ...r.session, bonus: res.bonus, xp: r.session.xp + res.bonus };
        setSession(r.session);
      } catch (e) {
        optsRef.current.toast((e as Error).message);
      }
      storage.set(TRIP_KEY, null);
      fanfare();
      speak(`You have arrived at ${t.toName}. Amazing adventure! You collected ${r.session.items.length} treasures.`);
      optsRef.current.refresh();
    },
    [collect, setPhase, showOffer],
  );

  const process = useCallback(
    (fix: Fix) => {
      const t = tripRef.current;
      const r = run.current;
      if (!t || phaseRef.current !== "navigating" || r.busy) return;
      const { point } = fix;
      const cum = cumFor(t.route);
      const total = cum[cum.length - 1];
      const proj = projectRoute(point, t.route.coords, cum, r.offset, Math.max(600, fix.speed * 20));
      const onRoute = proj.dist < Math.max(60, fix.accuracy * 1.5);
      if (onRoute) r.offset = proj.offset;
      setProgress(r.offset);
      setNav(fix);
      if (fix.speed > 0) {
        r.speedSmooth = r.speedSmooth === null ? fix.speed : r.speedSmooth * 0.65 + fix.speed * 0.35;
        setSmoothSpeed(r.speedSmooth);
      }
      setTrail((tr) => (tr.length && distance(tr[tr.length - 1], point) < 10 ? tr : [...tr.slice(-3000), point]));

      // Rewards: test the whole segment travelled so fast drivers don't skip any.
      const from = r.prev && distance(r.prev, point) < 250 ? r.prev : point;
      r.prev = point;
      if (fix.accuracy < 80) {
        for (const c of t.checkpoints) {
          if (c.collected || (c.questId && c.questId !== t.activeQuestId)) continue;
          if (c.kind === "chest" && total - r.offset > 200) continue;
          const s = projectSegment([c.lng, c.lat], from, point);
          if (s.dist <= c.radius) collect(c, s.point);
        }
      }

      // Turn-by-turn voice.
      const i = t.route.steps.findIndex((s, n) => n > 0 && s.offset > r.offset + 8);
      const step = t.route.steps[i];
      if (step && onRoute) {
        const d = step.offset - r.offset;
        const [far, near, now] = CUES[t.mode];
        const tier = d <= now ? 2 : d <= near ? 1 : d <= far ? 0 : -1;
        if (tier >= 0 && !r.spoken.has(`${i}:${tier}`)) {
          for (let k = 0; k <= tier; k++) r.spoken.add(`${i}:${k}`);
          speak(tier === 2 ? step.text : `In ${speakDistance(d)}, ${lowerFirst(step.text)}.`, true);
        } else if (tier < 0 && d > far * 2 && i > 1 && !r.spoken.has(`${i}:on`)) {
          r.spoken.add(`${i}:on`);
          speak(`Continue for ${speakDistance(d)}.`);
        }
      }

      // Offer a side quest once the journey is under way.
      if (!r.offered && !t.activeQuestId && r.offset > Math.min(total * 0.08, 400)) {
        const q = t.quests.find((x) => distance(point, x.poi) < total - r.offset + 800);
        r.offered = true;
        if (q) {
          r.offerAt = Date.now();
          showOffer(q);
          popSound();
          speak(
            `Side quest! ${q.title}. ${q.story} It adds about ${formatDuration(q.extraDuration)}, for ${q.bonusXp} bonus X P. Say accept, or decline.`,
          );
        }
      }
      if (offerRef.current && Date.now() - r.offerAt > 30000) {
        showOffer(null);
        speak("No problem, we'll stay on course.");
      }

      // Off route (real GPS only).
      if (!r.simulate) {
        r.offCount = onRoute ? 0 : r.offCount + 1;
        setOffRoute(r.offCount >= 2);
        if (r.offCount >= 4 && Date.now() - r.lastReroute > 20000) {
          r.lastReroute = Date.now();
          speak("Recalculating your route.", true);
          void reroute({ action: "reroute", position: point });
        }
      }

      const end = t.route.coords[t.route.coords.length - 1];
      if (total - r.offset < 35 && distance(point, end) < 80) {
        void arrive(point);
        return;
      }

      if (Date.now() - r.lastPost > 3000) {
        r.lastPost = Date.now();
        storage.set(TRIP_KEY, JSON.stringify({ id: t.id, offset: r.offset, simulate: r.simulate }));
        void api(`/api/trips/${t.id}`, {
          method: "PATCH",
          body: { action: "position", position: point, heading: fix.heading },
        }).catch(() => {});
      }
    },
    [arrive, collect, reroute, showOffer],
  );

  // ---- GPS ----
  const startGps = useCallback(() => {
    return new Promise<Fix | null>((resolve) => {
      if (gpsRef.current) return resolve(gpsRef.current);
      if (!("geolocation" in navigator) || !window.isSecureContext) {
        optsRef.current.toast("GPS needs HTTPS or localhost. You can still use the demo drive.");
        return resolve(null);
      }
      waiters.current.push(resolve);
      if (watchId.current !== null) return;
      let prev: LngLat | null = null;
      let heading = 0;
      // Circular smoothing: raw GPS headings swing wildly at low speed.
      const smoothHeading = (from: number, to: number, alpha: number) => {
        const d = ((to - from + 540) % 360) - 180;
        return (from + d * alpha + 360) % 360;
      };
      watchId.current = navigator.geolocation.watchPosition(
        (p) => {
          const point: LngLat = [p.coords.longitude, p.coords.latitude];
          let rawHeading: number | null = null;
          if (p.coords.heading !== null && (p.coords.speed ?? 0) > 1) rawHeading = p.coords.heading;
          else if (prev && distance(prev, point) > 6) {
            rawHeading =
              (Math.atan2((point[0] - prev[0]) * Math.cos((point[1] * Math.PI) / 180), point[1] - prev[1]) * 180) / Math.PI;
          }
          if (rawHeading !== null) {
            heading = smoothHeading(heading, rawHeading, (p.coords.speed ?? 0) > 3 ? 0.7 : 0.4);
          }
          if (!prev || distance(prev, point) > 6) prev = point;
          const fix = { point, heading, speed: p.coords.speed ?? 0, accuracy: p.coords.accuracy };
          gpsRef.current = fix;
          setGps(fix);
          waiters.current.splice(0).forEach((w) => w(fix));
          if (!run.current.simulate) process(fix);
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED || !gpsRef.current) {
            optsRef.current.toast(
              err.code === err.PERMISSION_DENIED
                ? "Location is blocked. Search a start point, or use the demo drive."
                : "Couldn't find your location yet.",
            );
          }
          if (err.code === err.PERMISSION_DENIED && watchId.current !== null) {
            navigator.geolocation.clearWatch(watchId.current);
            watchId.current = null;
          }
          waiters.current.splice(0).forEach((w) => w(gpsRef.current));
        },
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 12000 },
      );
    });
  }, [process]);

  useEffect(
    () => () => {
      if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    },
    [],
  );

  // ---- Demo drive ----
  useEffect(() => {
    if (phase !== "navigating" || !simulating) return;
    let at = run.current.offset;
    let lastOffset = run.current.offset;
    let last = performance.now();
    const id = setInterval(() => {
      const t = tripRef.current;
      const r = run.current;
      const now = performance.now();
      const dt = Math.min(1, (now - last) / 1000);
      last = now;
      if (!t || r.busy) return;
      if (r.offset !== lastOffset && r.offset === 0) at = 0; // route was replaced
      const cum = cumFor(t.route);
      const speed = SIM_SPEED[t.mode] * rate.current;
      at = Math.min(cum[cum.length - 1], at + speed * dt);
      const p = pointAt(t.route.coords, cum, at);
      // The demo knows exactly where it is on the route.
      r.offset = at;
      process({ point: p.point, heading: p.heading, speed, accuracy: 5 });
      lastOffset = r.offset;
    }, 250);
    return () => clearInterval(id);
  }, [phase, simulating, process]);

  // Keep the screen awake while navigating.
  useEffect(() => {
    if (phase !== "navigating") return;
    let lock: { release(): Promise<void> } | null = null;
    let done = false;
    const request = async () => {
      try {
        const l = await (navigator as Navigator & { wakeLock?: { request(t: "screen"): Promise<typeof lock> } }).wakeLock?.request("screen");
        if (done) await l?.release();
        else lock = l ?? null;
      } catch {
        // not supported
      }
    };
    void request();
    document.addEventListener("visibilitychange", request);
    return () => {
      done = true;
      document.removeEventListener("visibilitychange", request);
      void lock?.release().catch(() => {});
    };
  }, [phase]);

  const resetRun = () => {
    run.current = {
      ...run.current,
      offset: 0,
      prev: null,
      spoken: new Set(),
      offCount: 0,
      offered: false,
      session: fresh(),
      retryAt: new Map(),
      speedSmooth: null,
    };
    setSession(fresh());
    setProgress(0);
    setTrail([]);
    setNav(null);
    setOffRoute(false);
    setSmoothSpeed(0);
  };

  const plan = useCallback(
    async (from: LngLat, to: LngLat, toName: string, mode: TravelMode) => {
      resetRun();
      showOffer(null);
      setPhase("planning");
      try {
        const t = await api<Trip>("/api/trips", { method: "POST", body: { from, to, toName, mode } });
        if (phaseRef.current !== "planning") return;
        setTrip(t);
        setPhase("preview");
      } catch (e) {
        optsRef.current.toast((e as Error).message);
        setTrip(null);
        setPhase("idle");
      }
    },
    [setPhase, setTrip, showOffer],
  );

  const start = useCallback(
    async (simulate: boolean) => {
      const t = tripRef.current;
      if (!t) return;
      unlockAudio();
      if (!simulate && !(await startGps())) return;
      try {
        await api(`/api/trips/${t.id}`, { method: "PATCH", body: { action: "start", simulated: simulate } });
      } catch (e) {
        optsRef.current.toast((e as Error).message);
        return;
      }
      const r = run.current;
      r.simulate = simulate;
      setSimulating(simulate);
      setTrip({ ...t, status: "active" });
      setPhase("navigating");
      const first = pointAt(t.route.coords, cumFor(t.route), r.offset);
      setNav({ point: first.point, heading: first.heading, speed: 0, accuracy: 5 });
      storage.set(TRIP_KEY, JSON.stringify({ id: t.id, offset: r.offset, simulate }));
      speak(
        `Let's go! ${speakDistance(t.route.distance - r.offset)} to ${t.toName}. ${t.route.steps[0]?.text ?? ""}. Drive through the glowing circles to collect treasure.`,
        true,
      );
      if (!simulate && gpsRef.current) process(gpsRef.current);
    },
    [process, setPhase, setTrip, startGps],
  );

  const chooseQuest = useCallback(
    async (questId: string | null) => {
      const navigating = phaseRef.current === "navigating";
      showOffer(null);
      const position = navigating ? (run.current.simulate ? run.current.prev : gpsRef.current?.point) : undefined;
      const ok = await reroute({ action: "quest", questId, position: position ?? undefined });
      if (ok && navigating) speak(questId ? "Quest accepted! Follow the new route." : "Quest dropped. Heading straight there.", true);
    },
    [reroute, showOffer],
  );

  const declineQuest = useCallback(
    async (questId: string) => {
      const t = tripRef.current;
      if (!t) return;
      showOffer(null);
      setTrip({ ...t, quests: t.quests.filter((q) => q.id !== questId) });
      if (phaseRef.current === "navigating") speak("Okay, staying on course.");
      await api(`/api/trips/${t.id}`, { method: "PATCH", body: { action: "decline", questId } }).catch(() => {});
    },
    [setTrip, showOffer],
  );

  /** End or discard the current trip and return to the explore screen. */
  const close = useCallback(() => {
    const t = tripRef.current;
    if (t && phaseRef.current !== "arrived") {
      void api(`/api/trips/${t.id}`, { method: "PATCH", body: { action: "abandon" } })
        .catch(() => {})
        .finally(() => optsRef.current.refresh());
    }
    storage.set(TRIP_KEY, null);
    run.current.simulate = false;
    setSimulating(false);
    showOffer(null);
    setTrip(null);
    setPhase("idle");
    resetRun();
  }, [setPhase, setTrip, showOffer]);

  const resume = useCallback(async () => {
    const saved = storage.get(TRIP_KEY);
    if (!saved) return;
    try {
      const { id, offset } = JSON.parse(saved) as { id: string; offset: number };
      const t = await api<Trip>(`/api/trips/${id}`);
      if (t.status !== "active" || phaseRef.current !== "idle") return;
      run.current.offset = offset;
      run.current.offered = true;
      // Restore what was already collected so the arrival summary is complete.
      const items = t.checkpoints.filter((c) => c.collected);
      const relicBonus = items.some((c) => c.kind === "relic") ? t.quests.find((q) => q.id === t.activeQuestId) : undefined;
      run.current.session = {
        xp: items.reduce((a, c) => a + c.xp, relicBonus?.bonusXp ?? 0),
        coins: items.reduce((a, c) => a + c.coins, relicBonus?.bonusCoins ?? 0),
        items,
        bonus: 0,
      };
      setSession(run.current.session);
      setProgress(offset);
      setTrip(t);
      setPhase("preview");
    } catch {
      storage.set(TRIP_KEY, null);
    }
  }, [setPhase, setTrip]);

  const nextStep = useMemo(() => {
    if (!trip) return null;
    const i = trip.route.steps.findIndex((s, n) => n > 0 && s.offset > progress + 8);
    const s = trip.route.steps[i];
    return s ? { ...s, distance: s.offset - progress, then: trip.route.steps[i + 1], index: i } : null;
  }, [trip, progress]);

  /** Nearest uncollected gem still ahead on this route ("treasure radar"). */
  const nextTreasure = useMemo(() => {
    if (!trip) return null;
    const cum = cumulative(trip.route.coords);
    let best: { cp: Checkpoint; distance: number } | null = null;
    for (const cp of trip.checkpoints) {
      if (cp.collected || cp.kind === "chest") continue;
      if (cp.questId && cp.questId !== trip.activeQuestId) continue;
      const proj = projectRoute([cp.lng, cp.lat], trip.route.coords, cum, progress, 3000);
      const ahead = proj.offset - progress;
      if (ahead < -60) continue;
      const d = Math.max(0, ahead);
      if (!best || d < best.distance) best = { cp, distance: d };
    }
    return best;
  }, [trip, progress]);

  const gpsQuality = useMemo(() => {
    const fix = phase === "navigating" || phase === "arrived" ? nav : gps;
    return fix && !simulating ? gpsQualityOf(fix.accuracy) : null;
  }, [phase, nav, gps, simulating]);

  return {
    trip,
    phase,
    gps,
    nav,
    progress,
    trail,
    offer,
    session,
    simulating,
    simRate,
    setSimRate,
    busy,
    offRoute,
    smoothSpeed,
    nextTreasure,
    gpsQuality,
    nextStep,
    startGps,
    plan,
    start,
    chooseQuest,
    declineQuest,
    close,
    resume,
  };
}
