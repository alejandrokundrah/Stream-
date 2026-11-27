import { useSyncExternalStore } from "react";
import { triggerHaptic, lastHapticAt } from "./haptics";

/**
 * App-wide tap feedback: a soft click sound and a light vibration for every button, link and tab,
 * so no control feels dead. Buttons that already trigger their own haptic keep it (no doubling).
 * Opt out per element with `data-no-feedback`. Sound pack, sound off and vibration off are
 * per-device settings (Settings > Appearance).
 */

const SELECTOR =
  'button, a[href], [role="button"], [role="tab"], [role="menuitem"], [role="switch"], [role="checkbox"], summary, label[for]';

/* ------------------------------ Preferences -------------------------------- */

export type SoundPack = "soft" | "pop" | "tap" | "chime" | "bleep" | "click";

export const SOUND_PACKS: { value: SoundPack; label: string }[] = [
  { value: "soft", label: "Soft" },
  { value: "pop", label: "Pop" },
  { value: "tap", label: "Wood tap" },
  { value: "chime", label: "Chime" },
  { value: "bleep", label: "Retro bleep" },
  { value: "click", label: "Sharp click" },
];

export type FeedbackPrefs = { sound: boolean; pack: SoundPack; vibrate: boolean };

const KEY = "streamplus:ui-feedback";
const DEFAULTS: FeedbackPrefs = { sound: true, pack: "soft", vibrate: true };
let cached: FeedbackPrefs | null = null;
const listeners = new Set<() => void>();

function readPrefs(): FeedbackPrefs {
  if (cached) return cached;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<FeedbackPrefs>;
    cached = {
      sound: raw.sound !== false,
      pack: SOUND_PACKS.some((entry) => entry.value === raw.pack) ? raw.pack! : DEFAULTS.pack,
      vibrate: raw.vibrate !== false,
    };
  } catch {
    cached = DEFAULTS;
  }
  return cached;
}

export function setFeedbackPrefs(next: Partial<FeedbackPrefs>) {
  cached = { ...readPrefs(), ...next };
  try {
    localStorage.setItem(KEY, JSON.stringify(cached));
  } catch {
    // Not saved, still applies until the app closes.
  }
  listeners.forEach((listener) => listener());
}

export function useFeedbackPrefs(): FeedbackPrefs {
  return useSyncExternalStore(
    (callback) => {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
    readPrefs,
    () => DEFAULTS,
  );
}

/* --------------------------------- Sounds ---------------------------------- */

let ctx: AudioContext | null = null;

type Voice = {
  type: OscillatorType;
  from: number;
  to: number;
  peak: number;
  attack: number;
  length: number;
  at?: number;
};

const PACKS: Record<SoundPack, Voice[]> = {
  soft: [{ type: "sine", from: 1100, to: 620, peak: 0.09, attack: 0.004, length: 0.07 }],
  pop: [{ type: "sine", from: 420, to: 900, peak: 0.14, attack: 0.003, length: 0.09 }],
  tap: [{ type: "triangle", from: 260, to: 150, peak: 0.2, attack: 0.002, length: 0.06 }],
  chime: [
    { type: "sine", from: 1320, to: 1320, peak: 0.08, attack: 0.005, length: 0.22 },
    { type: "sine", from: 1760, to: 1760, peak: 0.05, attack: 0.005, length: 0.26, at: 0.045 },
  ],
  bleep: [{ type: "square", from: 880, to: 880, peak: 0.04, attack: 0.002, length: 0.06 }],
  click: [{ type: "square", from: 2400, to: 1200, peak: 0.03, attack: 0.001, length: 0.025 }],
};

export function playUiSound(pack: SoundPack) {
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ctx ??= new Ctor();
    if (ctx.state === "suspended") void ctx.resume();
    for (const voice of PACKS[pack]) {
      const start = ctx.currentTime + (voice.at ?? 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = voice.type;
      osc.frequency.setValueAtTime(voice.from, start);
      if (voice.to !== voice.from) {
        osc.frequency.exponentialRampToValueAtTime(voice.to, start + voice.length * 0.7);
      }
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(voice.peak, start + voice.attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + voice.length);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + voice.length + 0.02);
    }
  } catch {
    // Audio not available: stay silent.
  }
}

export function installUiFeedback(): () => void {
  const onClick = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target.closest(SELECTOR) : null;
    if (!target || target.closest("[data-no-feedback]")) return;
    if (target.matches(":disabled, [aria-disabled='true']")) return;
    const prefs = readPrefs();
    if (prefs.sound) playUiSound(prefs.pack);
    // Let the button's own handler run first; only add a haptic if it didn't fire one.
    if (prefs.vibrate) {
      window.setTimeout(() => {
        if (Date.now() - lastHapticAt() > 80) void triggerHaptic("light");
      }, 30);
    }
  };
  document.addEventListener("click", onClick, true);
  return () => document.removeEventListener("click", onClick, true);
}
