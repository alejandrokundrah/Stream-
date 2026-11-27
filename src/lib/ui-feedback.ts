import { triggerHaptic, lastHapticAt } from "./haptics";

/**
 * App-wide tap feedback: a soft click sound and a light vibration for every button, link and tab,
 * so no control feels dead. Buttons that already trigger their own haptic keep it (no doubling).
 * Opt out per element with `data-no-feedback`.
 */

const SELECTOR =
  'button, a[href], [role="button"], [role="tab"], [role="menuitem"], [role="switch"], [role="checkbox"], summary, label[for]';

let ctx: AudioContext | null = null;

function tick() {
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ctx ??= new Ctor();
    if (ctx.state === "suspended") void ctx.resume();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(1100, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.05);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  } catch {
    // Audio not available: stay silent.
  }
}

export function installUiFeedback(): () => void {
  const onClick = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target.closest(SELECTOR) : null;
    if (!target || target.closest("[data-no-feedback]")) return;
    if (target.matches(":disabled, [aria-disabled='true']")) return;
    tick();
    // Let the button's own handler run first; only add a haptic if it didn't fire one.
    window.setTimeout(() => {
      if (Date.now() - lastHapticAt() > 80) void triggerHaptic("light");
    }, 30);
  };
  document.addEventListener("click", onClick, true);
  return () => document.removeEventListener("click", onClick, true);
}
