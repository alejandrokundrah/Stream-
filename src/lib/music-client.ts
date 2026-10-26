import { Capacitor } from "@capacitor/core";
import type {
  MusicAction,
  MusicArtist,
  MusicCollection,
  MusicDiscover,
  MusicLyrics,
  MusicNext,
  MusicSearchResult,
  MusicTop,
} from "./music-types";

/**
 * The Android app ships as static files, so it has no /api routes of its own.
 * Point it at a deployed STREAM+ site with VITE_MUSIC_API_ORIGIN to enable Music there.
 */
function apiBase(): string | null {
  if (!Capacitor.isNativePlatform()) return "";
  const origin = import.meta.env["VITE_MUSIC_API_ORIGIN"] as string | undefined;
  return origin ? origin.replace(/\/$/, "") : null;
}

export class MusicUnavailableError extends Error {}

async function musicFetch<T>(
  action: MusicAction,
  params: Record<string, string> = {},
  signal?: AbortSignal,
): Promise<T> {
  const base = apiBase();
  if (base === null) {
    throw new MusicUnavailableError("Music needs the online STREAM+ service.");
  }
  const query = new URLSearchParams({ action, ...params });
  const response = await fetch(`${base}/api/music?${query}`, signal ? { signal } : undefined);
  if (!response.ok) throw new Error("Music is unavailable right now.");
  return (await response.json()) as T;
}

export const musicApi = {
  discover: (signal?: AbortSignal) => musicFetch<MusicDiscover>("discover", {}, signal),
  top: (signal?: AbortSignal) => musicFetch<MusicTop>("top", {}, signal),
  search: (q: string, signal?: AbortSignal) =>
    musicFetch<MusicSearchResult>("search", { q }, signal),
  album: (id: string, signal?: AbortSignal) => musicFetch<MusicCollection>("album", { id }, signal),
  playlist: (id: string, signal?: AbortSignal) =>
    musicFetch<MusicCollection>("playlist", { id }, signal),
  artist: (id: string, signal?: AbortSignal) => musicFetch<MusicArtist>("artist", { id }, signal),
  next: (id: string, signal?: AbortSignal) => musicFetch<MusicNext>("next", { id }, signal),
  lyrics: (
    id: string,
    meta?: { title: string; artist: string; duration?: number | undefined },
    signal?: AbortSignal,
  ) =>
    musicFetch<MusicLyrics>(
      "lyrics",
      {
        id,
        ...(meta ? { title: meta.title, artist: meta.artist } : {}),
        ...(meta?.duration ? { duration: String(Math.round(meta.duration)) } : {}),
      },
      signal,
    ),
};

export function formatDuration(seconds: number | undefined): string {
  if (!seconds || !Number.isFinite(seconds)) return "";
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  return `${minutes}:${String(total % 60).padStart(2, "0")}`;
}
