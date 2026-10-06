import { Capacitor } from "@capacitor/core";

// TypeScript's lib.dom declares unlock() but never lock(), even though Chrome
// implements it. Narrow the type to the capability we actually rely on.
type OrientatableScreen = ScreenOrientation & {
  lock: (orientation: string) => Promise<void>;
};

export function isLandscapeViewport(): boolean {
  if (typeof window === "undefined") return true;
  return window.innerWidth >= window.innerHeight;
}

/**
 * Puts the device into a full-screen landscape theatre. On native this locks
 * the Android activity; on web the orientation lock is only permitted while a
 * document is fullscreen, so we enter fullscreen first.
 *
 * Returns false when the platform refused the lock (desktop browsers, or a
 * webview that blocks it) so callers can fall back to a rotate prompt.
 */
export async function enterLandscapeTheatre(): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    const { ScreenOrientation } = await import("@capacitor/screen-orientation");
    await ScreenOrientation.lock({ orientation: "landscape" });
    return true;
  }

  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
    }
    await (screen.orientation as OrientatableScreen).lock("landscape");
    return true;
  } catch {
    return false;
  }
}

export async function exitLandscapeTheatre(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const { ScreenOrientation } = await import("@capacitor/screen-orientation");
    await ScreenOrientation.unlock();
    return;
  }

  try {
    screen.orientation.unlock();
  } catch {
    // Lock was never acquired.
  }

  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    }
  } catch {
    // Already exited.
  }
}
