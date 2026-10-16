/**
 * Which layout the app uses on large screens. `auto` lets the app decide (laptops and desktops get
 * the desktop layout; TVs are recognised from their browser or from having no mouse or touch).
 * `tv` forces the TV layout on any screen, and `standard` turns TV mode off.
 */
export type DisplayMode = "auto" | "tv" | "standard";

const KEY = "streamplus:display";
const LEGACY_TV_KEY = "streamplus:tv";
export const DISPLAY_MODE_EVENT = "streamplus:display-changed";

export function getDisplayMode(): DisplayMode {
  try {
    const param = new URLSearchParams(window.location.search).get("tv");
    if (param === "1") setDisplayMode("tv");
    if (param === "0") setDisplayMode("standard");
    const stored = localStorage.getItem(KEY);
    if (stored === "tv" || stored === "standard") return stored;
    if (localStorage.getItem(LEGACY_TV_KEY) === "1") return "tv";
  } catch {
    // Private mode: fall back to automatic detection.
  }
  return "auto";
}

export function setDisplayMode(mode: DisplayMode): void {
  try {
    if (mode === "auto") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, mode);
    localStorage.removeItem(LEGACY_TV_KEY);
  } catch {
    // Storage unavailable; the choice just lasts until the page is closed.
  }
  window.dispatchEvent(new Event(DISPLAY_MODE_EVENT));
}

const TV_AGENT =
  /SMART-?TV|SmartTV|Tizen|Web0S|WebOS|NetCast|HbbTV|AFTS|AFTM|AFTB|AFTT|Android TV|GoogleTV|Google TV|BRAVIA|Hisense|VIDAA|Roku|CrKey|PHILIPSTV|AppleTV|Xbox|PlayStation|Chromecast|Fire TV/i;

/** True when this browser looks like a television: a TV browser, or a big screen with no mouse and no touch. */
export function looksLikeTv(): boolean {
  if (TV_AGENT.test(navigator.userAgent)) return true;
  const noMouse =
    window.matchMedia("(hover: none)").matches || window.matchMedia("(pointer: none)").matches;
  const noTouch = (navigator.maxTouchPoints ?? 0) === 0;
  return noMouse && noTouch && window.innerWidth >= 800;
}

export function isTvActive(): boolean {
  const mode = getDisplayMode();
  if (mode === "tv") return true;
  if (mode === "standard") return false;
  return looksLikeTv();
}
