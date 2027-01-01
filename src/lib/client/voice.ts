let muted = false;
let listener: ((speaking: boolean) => void) | null = null;
let lastLine = "";
let pending = 0;

export function setMuted(m: boolean) {
  muted = m;
  if (m && typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
}

export const lastSpoken = () => lastLine;

/** Free, on-device speech. Urgent lines (turns) interrupt chatter. */
export function speak(text: string, urgent = false) {
  lastLine = text;
  if (muted || typeof speechSynthesis === "undefined") return;
  if (urgent) speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
  u.voice = voices.find((v) => /natural|google|samantha|aria|jenny/i.test(v.name)) ?? voices[0] ?? null;
  u.lang = u.voice?.lang ?? "en-US";
  u.rate = 1.03;
  pending++;
  listener?.(true);
  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    clearTimeout(watchdog);
    pending = Math.max(0, pending - 1);
    if (!speechSynthesis.speaking && !speechSynthesis.pending) pending = 0;
    if (!pending) listener?.(false);
  };
  // Some browsers never report the end of speech, which would leave the mic paused.
  const watchdog = setTimeout(done, 2500 + text.length * 90);
  u.onend = done;
  u.onerror = done;
  speechSynthesis.speak(u);
}

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: (e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
  start(): void;
  abort(): void;
}

type RecognitionCtor = new () => Recognition;

function ctor(): RecognitionCtor | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export const canListen = () => typeof window !== "undefined" && !!ctor();

/** Hands-free listening that pauses while the guide itself is talking. */
export function listen(onHeard: (text: string) => void, onStop: (reason: string) => void) {
  const C = ctor();
  if (!C) return null;
  const rec = new C();
  rec.lang = "en-US";
  rec.continuous = true;
  rec.interimResults = false;
  let alive = true;
  let paused = false;
  const start = () => {
    if (!alive || paused) return;
    try {
      rec.start();
    } catch {
      // already running
    }
  };
  rec.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal && !paused) onHeard(e.results[i][0].transcript.trim().toLowerCase());
    }
  };
  rec.onerror = (e) => {
    if (["not-allowed", "service-not-allowed", "audio-capture", "network"].includes(e.error)) {
      alive = false;
      onStop(e.error === "network" ? "Voice commands need an internet connection." : "Microphone access is blocked.");
    }
  };
  rec.onend = () => setTimeout(start, 300);
  listener = (speaking) => {
    paused = speaking;
    if (speaking) rec.abort();
    else setTimeout(start, 250);
  };
  start();
  return () => {
    alive = false;
    listener = null;
    rec.abort();
  };
}

let audio: AudioContext | null = null;

function tone(freq: number, at: number, dur: number, vol = 0.18, type: OscillatorType = "triangle") {
  if (!audio) return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  gain.gain.setValueAtTime(vol, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + dur);
  osc.connect(gain).connect(audio.destination);
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

function withAudio(fn: (start: number) => void) {
  if (muted) return;
  try {
    audio ??= new AudioContext();
    void audio.resume();
    fn(audio.currentTime);
  } catch {
    // audio is a nicety
  }
}

/** Rarer loot, richer arpeggio — the pickup should sound like the rarity looks. */
export function rewardSound(rarity: "common" | "rare" | "epic" | "legendary" | string = "rare") {
  const arp: Record<string, number[]> = {
    common: [659, 880],
    rare: [659, 880, 1175],
    epic: [587, 880, 1175, 1568],
    legendary: [523, 659, 784, 1047, 1319, 1568],
  };
  const notes = arp[rarity] ?? arp.rare;
  withAudio((t) => notes.forEach((f, i) => tone(f, t + i * 0.08, 0.4, rarity === "legendary" ? 0.2 : 0.16)));
  haptic(rarity === "legendary" ? [70, 60, 140] : rarity === "epic" ? [55, 40, 90] : 35);
}

export function popSound() {
  withAudio((t) => tone(520, t, 0.12, 0.12, "sine"));
}

/** Little fanfare for arrivals and level-ups. */
export function fanfare() {
  withAudio((t) => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, t + i * 0.11, 0.5, 0.18)));
  haptic([40, 50, 40, 50, 120]);
}

/** Backwards-compatible helper: big = fanfare-ish arpeggio. */
export function chime(big = false) {
  if (big) fanfare();
  else rewardSound("rare");
}

export function haptic(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // unsupported
  }
}

/** Browsers only allow speech/audio after a tap, so warm both up then. */
export function unlockAudio() {
  try {
    audio ??= new AudioContext();
    void audio.resume();
    if (typeof speechSynthesis !== "undefined") speechSynthesis.getVoices();
  } catch {
    // ignore
  }
}
