import { useSyncExternalStore } from "react";

/**
 * A skin is an alternative look for the phone screens (Home, Collection, Profile and the bottom
 * bar). "classic" is the original STREAM+ design; "cinema" is the dark, rounded poster design.
 * It is a per-device preference, so it lives in localStorage rather than in the profile record.
 */
export type Skin = "classic" | "cinema";

export const SKIN_STORAGE_KEY = "streamplus:skin";
const SKIN_EVENT = "streamplus:skin-changed";

export const SKIN_OPTIONS: { value: Skin; label: string }[] = [
  { value: "classic", label: "Classic" },
  { value: "cinema", label: "Cinema" },
];

export function getSkin(): Skin {
  try {
    return localStorage.getItem(SKIN_STORAGE_KEY) === "cinema" ? "cinema" : "classic";
  } catch {
    return "classic";
  }
}

export function setSkin(skin: Skin) {
  try {
    localStorage.setItem(SKIN_STORAGE_KEY, skin);
  } catch {
    // Storage can be unavailable (private mode); the skin still switches until the app closes.
    cachedSkin = skin;
  }
  window.dispatchEvent(new Event(SKIN_EVENT));
}

// Fallback for when localStorage is unavailable.
let cachedSkin: Skin | null = null;

function readSkin(): Skin {
  try {
    const stored = localStorage.getItem(SKIN_STORAGE_KEY);
    if (stored === "cinema" || stored === "classic") return stored;
  } catch {
    // fall through to the in-memory value
  }
  return cachedSkin ?? "classic";
}

function subscribeSkin(callback: () => void) {
  window.addEventListener(SKIN_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(SKIN_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

/** The saved skin. Always "classic" on the server so the first client render matches it. */
export function useSkin(): Skin {
  return useSyncExternalStore(subscribeSkin, readSkin, () => "classic");
}

/** Same test as the `desk:` variant in styles.css: laptops, big screens and TVs. */
const DESKTOP_QUERY =
  "(min-width: 1600px), ((min-width: 768px) and (hover: hover) and (pointer: fine))";

function subscribeDesktop(callback: () => void) {
  const media = window.matchMedia(DESKTOP_QUERY);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function readDesktop() {
  return (
    window.matchMedia(DESKTOP_QUERY).matches || document.documentElement.hasAttribute("data-tv")
  );
}

/**
 * True when the Cinema skin should be drawn: it is selected and this is a phone/tablet layout.
 * Desktop and TV keep the classic layout, because the skin is designed for the phone.
 */
export function useCinemaSkin(): boolean {
  const skin = useSkin();
  const desktop = useSyncExternalStore(subscribeDesktop, readDesktop, () => false);
  return skin === "cinema" && !desktop;
}

/** Same answer as useCinemaSkin(), for code that runs outside a component (e.g. a confirm box). */
export function isCinemaSkinNow(): boolean {
  if (typeof window === "undefined") return false;
  return readSkin() === "cinema" && !readDesktop();
}

/**
 * True whenever the Cinema skin is selected, on any device. Screens that were redesigned to work
 * at every size use this one; screens that still only have a phone version use useCinemaSkin().
 */
export function useCinemaSkinAnywhere(): boolean {
  return useSkin() === "cinema";
}

/** True when the Cinema skin is selected and this is a laptop, desktop or TV layout. */
export function useCinemaDesktop(): boolean {
  const skin = useSkin();
  const desktop = useSyncExternalStore(subscribeDesktop, readDesktop, () => false);
  return skin === "cinema" && desktop;
}

/** True on laptops, big screens and TVs (the `desk:` layout), whatever skin is selected. */
export function useDesktopLayout(): boolean {
  return useSyncExternalStore(subscribeDesktop, readDesktop, () => false);
}
