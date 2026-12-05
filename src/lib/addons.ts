import { useSyncExternalStore } from "react";
import { tmdbFetch } from "./tmdb-client";

/**
 * A small client for the Stremio add-on protocol (https://github.com/Stremio/stremio-addon-sdk).
 * The viewer adds add-on manifest urls themselves; none are bundled. Only streams that come back
 * as a direct http(s) url can be played by the native player, so torrent-only results are skipped.
 */
export type Addon = { id: string; name: string; base: string; version?: string };

export type AddonStream = {
  addonId: string;
  addonName: string;
  url: string;
  title: string;
  detail: string;
  headers?: Record<string, string>;
  subtitles: { url: string; lang?: string; label?: string }[];
};

const KEY = "streamplus:addons";
const EVENT = "streamplus:addons-changed";
let cache: Addon[] | null = null;
const EMPTY: Addon[] = [];

function load(): Addon[] {
  if (cache) return cache;
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Addon[];
    cache = Array.isArray(parsed) ? parsed.filter((a) => a?.base && a?.name) : [];
  } catch {
    cache = [];
  }
  return cache;
}

function save(next: Addon[]) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Not saved; the list lasts until the app closes.
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useAddons(): Addon[] {
  return useSyncExternalStore(
    (callback) => {
      window.addEventListener(EVENT, callback);
      return () => window.removeEventListener(EVENT, callback);
    },
    load,
    () => EMPTY,
  );
}

export function getAddons(): Addon[] {
  return load();
}

/** "stremio://host/x/manifest.json" or "https://host/x" -> "https://host/x" */
export function normalizeAddonUrl(input: string): string {
  let url = input.trim().replace(/^stremio:\/\//i, "https://");
  url = url.replace(/\/manifest\.json\/?$/i, "").replace(/\/+$/, "");
  return url;
}

type Manifest = {
  id?: string;
  name?: string;
  version?: string;
  resources?: (string | { name?: string })[];
};

export async function addAddon(input: string): Promise<Addon> {
  const base = normalizeAddonUrl(input);
  if (!/^https?:\/\//i.test(base))
    throw new Error("Enter the add-on link (https://…/manifest.json)");
  const response = await fetch(`${base}/manifest.json`, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error("That link did not return an add-on");
  const manifest = (await response.json()) as Manifest;
  if (!manifest.id || !manifest.name) throw new Error("That link is not a Stremio add-on");
  const provides = (manifest.resources ?? []).map((r) => (typeof r === "string" ? r : r?.name));
  if (!provides.includes("stream")) throw new Error("That add-on does not provide streams");
  const addon: Addon = {
    id: manifest.id,
    name: manifest.name,
    base,
    ...(manifest.version ? { version: manifest.version } : {}),
  };
  save([...load().filter((a) => a.id !== addon.id), addon]);
  return addon;
}

export function removeAddon(id: string) {
  save(load().filter((a) => a.id !== id));
}

/** Add-ons identify titles by IMDb id, which TMDB provides. */
export async function resolveImdbId(
  tmdbId: string,
  mediaType: "movie" | "tv",
): Promise<string | null> {
  const data = await tmdbFetch<{ imdb_id?: string | null }>(`${mediaType}/${tmdbId}/external_ids`);
  return data.imdb_id ?? null;
}

type RawStream = {
  url?: string;
  name?: string;
  title?: string;
  description?: string;
  subtitles?: { url?: string; lang?: string }[];
  behaviorHints?: { proxyHeaders?: { request?: Record<string, string> } };
};

export type StreamLookup = { streams: AddonStream[]; addonsAsked: number; failed: number };

export async function fetchAddonStreams(
  imdbId: string,
  mediaType: "movie" | "tv",
  season?: number,
  episode?: number,
): Promise<StreamLookup> {
  const addons = load();
  const type = mediaType === "movie" ? "movie" : "series";
  const id = mediaType === "movie" ? imdbId : `${imdbId}:${season ?? 1}:${episode ?? 1}`;
  let failed = 0;
  const results = await Promise.all(
    addons.map(async (addon): Promise<AddonStream[]> => {
      try {
        const response = await fetch(
          `${addon.base}/stream/${type}/${encodeURIComponent(id)}.json`,
          {
            signal: AbortSignal.timeout(15000),
          },
        );
        if (!response.ok) throw new Error(String(response.status));
        const body = (await response.json()) as { streams?: RawStream[] };
        const out: AddonStream[] = [];
        for (const raw of body.streams ?? []) {
          if (!raw.url || !/^https?:\/\//i.test(raw.url)) continue;
          const headers = raw.behaviorHints?.proxyHeaders?.request;
          out.push({
            addonId: addon.id,
            addonName: addon.name,
            url: raw.url,
            title: (raw.name ?? addon.name).replace(/\s*\n\s*/g, " · "),
            detail: (raw.title ?? raw.description ?? "").replace(/\s*\n\s*/g, " · "),
            ...(headers ? { headers } : {}),
            subtitles: (raw.subtitles ?? [])
              .filter((s) => s.url)
              .map((s) => ({ url: s.url as string, ...(s.lang ? { lang: s.lang } : {}) })),
          });
        }
        return out;
      } catch {
        failed += 1;
        return [];
      }
    }),
  );
  return { streams: results.flat(), addonsAsked: addons.length, failed };
}
