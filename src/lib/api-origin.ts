import { Capacitor } from "@capacitor/core";

/**
 * The Android app is static files with no server routes of its own, so Videos, Music, live
 * scores and the like are read from the deployed STREAM+ site. Set VITE_API_ORIGIN (or the older
 * VITE_SECURITY_API_ORIGIN / VITE_MUSIC_API_ORIGIN) to that site when building the app.
 * On the web the routes are same-origin, so the prefix is empty.
 */
/** Used when the build sets none. */
const DEFAULT_ORIGIN = "https://www.streammas.fun";

export function apiOrigin(): string | null {
  if (!Capacitor.isNativePlatform()) return "";
  const env = import.meta.env as Record<string, string | undefined>;
  const origin =
    env["VITE_API_ORIGIN"] || env["VITE_SECURITY_API_ORIGIN"] || env["VITE_MUSIC_API_ORIGIN"];
  return (origin || DEFAULT_ORIGIN).replace(/\/+$/, "");
}
