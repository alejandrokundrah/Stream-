import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { useSyncExternalStore } from "react";
import { tmdbFetch } from "./tmdb-client";

/**
 * A client for the Stremio add-on protocol (https://github.com/Stremio/stremio-addon-sdk), used
 * the way Stremio and Nuvio use it: the viewer installs an add-on by its manifest link, and the
 * app then asks each add-on only for what its manifest says it can answer — streams, subtitles
 * and catalogs, for the content types and id prefixes it declares. None are bundled.
 *
 * Only streams that come back as a direct http(s) url play in the native player. Torrent-only
 * results (an `infoHash` without a url) cannot play here and are counted, not listed.
 */
export type ResourceDecl = { name: string; types?: string[]; idPrefixes?: string[] };

export type CatalogExtra = { name: string; isRequired?: boolean; options?: string[] };
export type CatalogDecl = {
  type: string;
  id: string;
  name?: string;
  extra?: CatalogExtra[];
};

export type Addon = {
  id: string;
  name: string;
  base: string;
  version?: string;
  description?: string;
  logo?: string;
  /** Add-ons saved before manifests were kept have no `resources`; they are treated as stream add-ons. */
  resources?: ResourceDecl[];
  types?: string[];
  idPrefixes?: string[];
  catalogs?: CatalogDecl[];
  /** Has a configuration page (`{base}/configure`). */
  configurable?: boolean;
  /** Does nothing until configured. */
  configurationRequired?: boolean;
  /** The app's built-in add-on: always installed and listed first; it can be turned off, not removed. */
  primary?: boolean;
  /** Turned off in Settings; kept installed. */
  enabled?: boolean;
  /** When this add-on was added or switched on/off (ms); newest wins when devices sync. */
  updatedAt?: number;
  /** When the manifest was last read. */
  refreshedAt?: number;
};

export type AddonStream = {
  addonId: string;
  addonName: string;
  url: string;
  title: string;
  detail: string;
  headers?: Record<string, string>;
  subtitles: { url: string; lang?: string; label?: string }[];
  /** A link to open in the browser (Stremio's `externalUrl` or `ytId`) instead of playing. */
  external?: boolean;
  /** The add-on says this stream will not play in a browser; the native player is fine. */
  notWebReady?: boolean;
  bingeGroup?: string;
  filename?: string;
  /** A torrent: `url` is only a unique label; the torrent engine makes the playable url. */
  torrent?: { infoHash: string; fileIdx?: number; trackers: string[]; filename?: string };
};

export type AddonSubtitle = { url: string; lang?: string; label?: string };

export type AddonMeta = {
  id: string;
  /** "movie" and "series", or an add-on's own type ("tv", "channel", "sports"...) for live items. */
  type: string;
  name: string;
  poster?: string;
  year?: string;
};

const KEY = "streamplus:addons";
const EVENT = "streamplus:addons-changed";
export const ADDONS_EVENT = EVENT;
export const CHANGED_KEY = "streamplus:addons-changed-at";
let cache: Addon[] | null = null;
const EMPTY: Addon[] = [];

/** The add-on every install starts with. Its manifest is read the first time the app refreshes. */
const PRIMARY_ADDONS: Addon[] = [
  {
    id: "app.flixnest.primary",
    name: "Flixnest",
    base: "https://free.flixnest.app",
    primary: true,
  },
  { id: "site.plavio.primary", name: "Plavio", base: "https://hd.plavio.site", primary: true },
];

/** Makes sure the primary add-ons are installed (even if the viewer added the same link) and first. */
function withPrimary(list: Addon[]): Addon[] {
  const bases = new Set(PRIMARY_ADDONS.map((a) => a.base));
  const primaries = PRIMARY_ADDONS.map((builtIn) => {
    const existing = list.find((a) => a.base === builtIn.base);
    return existing ? { ...existing, primary: true } : builtIn;
  });
  return [...primaries, ...list.filter((a) => !bases.has(a.base))];
}

function load(): Addon[] {
  if (cache) return cache;
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Addon[];
    cache = withPrimary(Array.isArray(parsed) ? parsed.filter((a) => a?.base && a?.name) : []);
  } catch {
    cache = withPrimary([]);
  }
  return cache;
}

const REMOVED_KEY = "streamplus:addons-removed";

/** Add-ons the viewer removed (base -> when), so a sync does not bring them back. */
export function readRemovedAddons(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(REMOVED_KEY) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

export function writeRemovedAddons(removed: Record<string, number>) {
  try {
    localStorage.setItem(REMOVED_KEY, JSON.stringify(removed));
  } catch {
    // Not saved; worst case a removed add-on comes back from another device once.
  }
}

/** `fromSync`: the list came from the account, so do not treat it as the viewer's own edit. */
function save(next: Addon[], fromSync = false) {
  if (!fromSync) {
    const before = cache ?? [];
    const now = Date.now();
    next = next.map((addon) => {
      const old = before.find((a) => a.base === addon.base);
      const changed = !old || old.enabled !== addon.enabled;
      return changed ? { ...addon, updatedAt: now } : addon;
    });
    const removed = readRemovedAddons();
    for (const old of before) {
      if (!next.some((a) => a.base === old.base)) removed[old.base] = now;
    }
    for (const addon of next) delete removed[addon.base];
    writeRemovedAddons(removed);
    try {
      localStorage.setItem(CHANGED_KEY, String(now));
    } catch {
      // Order recency is only a tie-breaker.
    }
  }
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

/** Replaces the list with what the account sync worked out (no tombstones, no edit timestamps). */
export function applySyncedAddons(list: Addon[]) {
  save(withPrimary(list), true);
}

export function getAddons(): Addon[] {
  return load();
}

export function isAddonEnabled(addon: Addon): boolean {
  return addon.enabled !== false;
}

/** "stremio://host/x/manifest.json" or "https://host/x" -> "https://host/x" */
export function normalizeAddonUrl(input: string): string {
  let url = input.trim().replace(/^stremio:\/\//i, "https://");
  url = url.replace(/\/manifest\.json\/?$/i, "").replace(/\/+$/, "");
  return url;
}

type RawManifest = {
  id?: string;
  name?: string;
  version?: string;
  description?: string;
  logo?: string;
  types?: string[];
  idPrefixes?: string[];
  resources?: (string | { name?: string; types?: string[]; idPrefixes?: string[] })[];
  catalogs?: {
    type?: string;
    id?: string;
    name?: string;
    extra?: { name?: string; isRequired?: boolean; options?: string[] }[];
    extraRequired?: string[];
    extraSupported?: string[];
  }[];
  behaviorHints?: { configurable?: boolean; configurationRequired?: boolean };
};

const USEFUL = ["stream", "subtitles", "catalog"];

function toDecls(manifest: RawManifest): ResourceDecl[] {
  const out: ResourceDecl[] = [];
  for (const raw of manifest.resources ?? []) {
    if (typeof raw === "string") {
      out.push({ name: raw });
    } else if (raw?.name) {
      out.push({
        name: raw.name,
        ...(Array.isArray(raw.types) ? { types: raw.types } : {}),
        ...(Array.isArray(raw.idPrefixes) ? { idPrefixes: raw.idPrefixes } : {}),
      });
    }
  }
  // Older add-ons list `catalogs` without naming the resource.
  if ((manifest.catalogs?.length ?? 0) > 0 && !out.some((r) => r.name === "catalog")) {
    out.push({ name: "catalog" });
  }
  return out;
}

function toCatalogs(manifest: RawManifest): CatalogDecl[] {
  const out: CatalogDecl[] = [];
  for (const raw of manifest.catalogs ?? []) {
    if (!raw?.type || !raw.id) continue;
    // The older `extraRequired` / `extraSupported` lists mean the same as `extra`.
    const extra: CatalogExtra[] = (raw.extra ?? [])
      .filter((e) => e?.name)
      .map((e) => ({
        name: e.name as string,
        ...(e.isRequired ? { isRequired: true } : {}),
        ...(Array.isArray(e.options) ? { options: e.options } : {}),
      }));
    for (const name of raw.extraSupported ?? []) {
      if (!extra.some((e) => e.name === name)) extra.push({ name });
    }
    for (const name of raw.extraRequired ?? []) {
      const found = extra.find((e) => e.name === name);
      if (found) found.isRequired = true;
      else extra.push({ name, isRequired: true });
    }
    out.push({
      type: raw.type,
      id: raw.id,
      ...(raw.name ? { name: raw.name } : {}),
      ...(extra.length ? { extra } : {}),
    });
  }
  return out;
}

/**
 * Reads an add-on URL. The Android app uses its native HTTP client (no CORS limits); the web app
 * tries a direct request first and falls back to the site's own proxy, since most add-ons do not
 * send CORS headers.
 */
/** Ids go in the path as Stremio writes them: series ids keep their colons (tt123:1:2). */
function idPath(id: string): string {
  return encodeURIComponent(id).replace(/%3A/gi, ":");
}

async function addonFetchOnce(url: string, init: { signal?: AbortSignal } = {}): Promise<Response> {
  if (Capacitor.isNativePlatform()) {
    const result = await CapacitorHttp.get({
      url,
      headers: { Accept: "application/json" },
      connectTimeout: 15000,
      readTimeout: 30000,
    });
    const body = typeof result.data === "string" ? result.data : JSON.stringify(result.data);
    return new Response(body, { status: result.status });
  }
  try {
    return await fetch(url, init);
  } catch (error) {
    if (init.signal?.aborted) throw error;
    return await fetch(`/api/addon-proxy?url=${encodeURIComponent(url)}`, init);
  }
}

/** One more try when an add-on is briefly down or slow; Stremio does the same. */
async function addonFetch(url: string, init: { signal?: AbortSignal } = {}): Promise<Response> {
  try {
    const response = await addonFetchOnce(url, init);
    if (response.status < 500 || init.signal?.aborted) return response;
  } catch (error) {
    if (init.signal?.aborted) throw error;
  }
  await new Promise((resolve) => setTimeout(resolve, 800));
  return addonFetchOnce(url, init);
}

async function readManifest(base: string): Promise<Addon> {
  let response: Response;
  try {
    response = await addonFetch(`${base}/manifest.json`, { signal: AbortSignal.timeout(20000) });
  } catch {
    throw new Error("Could not reach that add-on. Check the link and your connection.");
  }
  if (!response.ok) throw new Error("That link did not return an add-on");
  let manifest: RawManifest;
  try {
    manifest = (await response.json()) as RawManifest;
  } catch {
    throw new Error("That link is not a Stremio add-on");
  }
  if (!manifest.id || !manifest.name) throw new Error("That link is not a Stremio add-on");
  const resources = toDecls(manifest);
  if (!resources.some((r) => USEFUL.includes(r.name)))
    throw new Error(
      "That add-on provides nothing this app can use (streams, subtitles or catalogs)",
    );
  const catalogs = toCatalogs(manifest);
  return {
    id: manifest.id,
    name: manifest.name,
    base,
    resources,
    refreshedAt: Date.now(),
    ...(manifest.version ? { version: manifest.version } : {}),
    ...(manifest.description ? { description: manifest.description } : {}),
    ...(manifest.logo ? { logo: manifest.logo } : {}),
    ...(Array.isArray(manifest.types) ? { types: manifest.types } : {}),
    ...(Array.isArray(manifest.idPrefixes) ? { idPrefixes: manifest.idPrefixes } : {}),
    ...(catalogs.length ? { catalogs } : {}),
    ...(manifest.behaviorHints?.configurable ? { configurable: true } : {}),
    ...(manifest.behaviorHints?.configurationRequired ? { configurationRequired: true } : {}),
  };
}

export async function addAddon(input: string): Promise<Addon> {
  const base = normalizeAddonUrl(input);
  if (!/^https?:\/\//i.test(base))
    throw new Error("Enter the add-on link (https://…/manifest.json)");
  const fetched = await readManifest(base);
  // An add-on is identified by its link. Configurable add-ons (one per debrid key, language or
  // setup) all share one manifest id, so matching on that id made each new one replace the last.
  const existing = load().find((a) => a.base === base);
  let id = existing?.id ?? fetched.id;
  if (!existing && load().some((a) => a.id === id)) {
    let hash = 0;
    for (const char of base) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    id = `${fetched.id}~${hash.toString(36)}`;
  }
  const addon: Addon = { ...fetched, id };
  const next: Addon = existing
    ? { ...addon, ...(existing.enabled === false ? { enabled: false } : {}) }
    : addon;
  save(existing ? load().map((a) => (a.base === base ? next : a)) : [...load(), next]);
  return next;
}

export function removeAddon(id: string) {
  save(load().filter((a) => a.id !== id || a.primary));
}

export function setAddonEnabled(id: string, enabled: boolean) {
  save(load().map((a) => (a.id === id ? { ...a, enabled } : a)));
}

/** Moves an add-on up or down; the order is the order its results are listed in. */
export function moveAddon(id: string, direction: -1 | 1) {
  const list = [...load()];
  const index = list.findIndex((a) => a.id === id);
  const target = index + direction;
  // The primary add-on stays first, and nothing can be moved above it.
  if (index < 0 || target < 0 || target >= list.length || list[index]?.primary) return;
  if (list[target]?.primary) return;
  const [item] = list.splice(index, 1);
  if (item) list.splice(target, 0, item);
  save(list);
}

export function addonConfigureUrl(addon: Addon): string {
  return `${addon.base}/configure`;
}

let refreshed = false;
const REFRESH_AFTER_MS = 1000 * 60 * 60 * 6;

/**
 * Reads every installed add-on's manifest again, so add-ons saved by an older version learn
 * their catalogs and supported types, and updated add-ons show their new catalogs. Once per
 * session; a failing add-on keeps what it had.
 */
export async function refreshAddons(force = false): Promise<void> {
  if (refreshed && !force && load().every((a) => a.resources)) return;
  refreshed = true;
  const stale = load().filter(
    (a) => force || !a.resources || !a.refreshedAt || Date.now() - a.refreshedAt > REFRESH_AFTER_MS,
  );
  if (stale.length === 0) return;
  const updated = await Promise.all(
    stale.map(async (addon) => {
      try {
        return await readManifest(addon.base);
      } catch {
        return null;
      }
    }),
  );
  // Manifests take seconds to read. Only the manifest fields are taken from them, applied to the
  // list as it is NOW, so an add-on switched on or off while they loaded keeps the viewer's choice.
  const byBase = new Map<string, Addon>();
  for (const item of updated) if (item) byBase.set(item.base, item);
  if (byBase.size === 0) return;
  save(
    load().map((current) => {
      const fresh = byBase.get(current.base);
      if (!fresh) return current;
      const { id: _id, ...manifest } = fresh;
      return {
        ...manifest,
        id: current.id,
        ...(current.primary ? { primary: true } : {}),
        ...(current.enabled === false ? { enabled: false } : {}),
        ...(current.updatedAt ? { updatedAt: current.updatedAt } : {}),
      } as Addon;
    }),
    true,
  );
}

/**
 * Whether an add-on can answer a request, by the manifest's rules: the resource must be listed,
 * the content type must be one it declares for that resource (or for the add-on), and if it
 * declares id prefixes the id must start with one of them.
 */
export function addonSupports(
  addon: Addon,
  resource: "stream" | "subtitles" | "catalog" | "meta",
  type: string,
  id?: string,
): boolean {
  if (!isAddonEnabled(addon) || addon.configurationRequired) return false;
  if (!addon.resources) return resource === "stream";
  const decl = addon.resources.find((r) => r.name === resource);
  if (!decl) return false;
  const types = decl.types ?? addon.types;
  if (types && types.length > 0 && !types.includes(type)) return false;
  const prefixes = decl.idPrefixes ?? addon.idPrefixes;
  if (id !== undefined && prefixes && prefixes.length > 0) {
    return prefixes.some((prefix) => id.startsWith(prefix));
  }
  return true;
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
  ytId?: string;
  infoHash?: string;
  fileIdx?: number;
  sources?: string[];
  externalUrl?: string;
  name?: string;
  title?: string;
  description?: string;
  subtitles?: { url?: string; lang?: string }[];
  behaviorHints?: {
    proxyHeaders?: { request?: Record<string, string> };
    notWebReady?: boolean;
    bingeGroup?: string;
    filename?: string;
  };
};

export type StreamLookup = {
  streams: AddonStream[];
  addonsAsked: number;
  failed: number;
  /** Add-ons that have not answered yet. */
  pending: number;
  /** Torrent-only results this app cannot play. */
  torrentsSkipped: number;
};

const tidy = (text: string) => text.replace(/\s*\n\s*/g, " · ");

function streamId(
  imdbId: string,
  mediaType: "movie" | "tv",
  season?: number,
  episode?: number,
): { type: string; id: string } {
  return mediaType === "movie"
    ? { type: "movie", id: imdbId }
    : { type: "series", id: `${imdbId}:${season ?? 1}:${episode ?? 1}` };
}

/**
 * Asks every add-on that can answer for this title for its streams. Results are reported as each
 * add-on replies (through [onUpdate]) so the list fills in instead of waiting for the slowest.
 */
export async function fetchAddonStreams(
  imdbId: string,
  mediaType: "movie" | "tv",
  season?: number,
  episode?: number,
  onUpdate?: (lookup: StreamLookup) => void,
  includeTorrents = false,
): Promise<StreamLookup> {
  const { type, id } = streamId(imdbId, mediaType, season, episode);
  return fetchStreamsFor(type, id, onUpdate, includeTorrents);
}

/** Streams for any add-on item (a live channel, a sports event...) by its own type and id. */
export async function fetchStreamsFor(
  type: string,
  id: string,
  onUpdate?: (lookup: StreamLookup) => void,
  includeTorrents = false,
): Promise<StreamLookup> {
  const addons = load().filter((a) => addonSupports(a, "stream", type, id));
  const slots: AddonStream[][] = addons.map(() => []);
  const state = { failed: 0, pending: addons.length, torrentsSkipped: 0 };
  const snapshot = (): StreamLookup => ({
    streams: slots.flat(),
    addonsAsked: addons.length,
    failed: state.failed,
    pending: state.pending,
    torrentsSkipped: state.torrentsSkipped,
  });

  await Promise.all(
    addons.map(async (addon, index) => {
      try {
        const response = await addonFetch(
          `${addon.base}/stream/${type}/${idPath(id)}.json`,
          {
            signal: AbortSignal.timeout(35000),
          },
        );
        if (!response.ok) throw new Error(String(response.status));
        const body = (await response.json()) as { streams?: RawStream[] };
        const seen = new Set<string>();
        const out: AddonStream[] = [];
        for (const raw of body.streams ?? []) {
          const hints = raw.behaviorHints;
          let url = raw.url;
          let external = false;
          if (!url && raw.ytId) {
            url = `https://www.youtube.com/watch?v=${encodeURIComponent(raw.ytId)}`;
            external = true;
          } else if (!url && raw.externalUrl) {
            url = raw.externalUrl;
            external = true;
          }
          let torrent: AddonStream["torrent"];
          if (!url && raw.infoHash && /^[0-9a-f]{40}$/i.test(raw.infoHash)) {
            if (!includeTorrents) {
              state.torrentsSkipped += 1;
              continue;
            }
            const trackers = (raw.sources ?? [])
              .map((source) => source.replace(/^tracker:/i, ""))
              .filter((source) => /^(udp|http|https|wss?):\/\//i.test(source));
            torrent = {
              infoHash: raw.infoHash.toLowerCase(),
              trackers,
              ...(typeof raw.fileIdx === "number" ? { fileIdx: raw.fileIdx } : {}),
              ...(hints?.filename ? { filename: hints.filename } : {}),
            };
            url = `magnet:?xt=urn:btih:${torrent.infoHash}${
              torrent.fileIdx !== undefined ? `&idx=${torrent.fileIdx}` : ""
            }`;
          }
          if (url && url.startsWith("//")) url = `https:${url}`;
          else if (url && url.startsWith("/")) url = `${addon.base}${url}`;
          if (!url || (!torrent && !/^https?:\/\//i.test(url))) {
            if (raw.infoHash) state.torrentsSkipped += 1;
            continue;
          }
          if (seen.has(url)) continue;
          seen.add(url);
          const headers = hints?.proxyHeaders?.request;
          const name = raw.name ?? addon.name;
          out.push({
            addonId: addon.id,
            addonName: addon.name,
            url,
            title: tidy(name),
            detail: tidy(raw.title ?? raw.description ?? ""),
            subtitles: (raw.subtitles ?? [])
              .filter((s) => s.url)
              .map((s) => ({ url: s.url as string, ...(s.lang ? { lang: s.lang } : {}) })),
            ...(headers ? { headers } : {}),
            ...(external ? { external: true } : {}),
            ...(torrent ? { torrent } : {}),
            ...(hints?.notWebReady ? { notWebReady: true } : {}),
            ...(hints?.bingeGroup ? { bingeGroup: hints.bingeGroup } : {}),
            ...(hints?.filename ? { filename: hints.filename } : {}),
          });
        }
        slots[index] = out;
      } catch {
        state.failed += 1;
      } finally {
        state.pending -= 1;
        onUpdate?.(snapshot());
      }
    }),
  );
  return snapshot();
}

type RawSubtitle = { id?: string; url?: string; lang?: string };

/**
 * Subtitles from the add-ons that provide them (OpenSubtitles and others), for the same title
 * the streams were asked for. Languages come back as codes like "eng".
 */
export async function fetchAddonSubtitles(
  imdbId: string,
  mediaType: "movie" | "tv",
  season?: number,
  episode?: number,
  filename?: string,
): Promise<AddonSubtitle[]> {
  const { type, id } = streamId(imdbId, mediaType, season, episode);
  const addons = load().filter((a) => addonSupports(a, "subtitles", type, id));
  const extra = filename ? `/filename=${encodeURIComponent(filename)}` : "";
  const lists = await Promise.all(
    addons.map(async (addon): Promise<AddonSubtitle[]> => {
      try {
        const response = await addonFetch(
          `${addon.base}/subtitles/${type}/${idPath(id)}${extra}.json`,
          { signal: AbortSignal.timeout(20000) },
        );
        if (!response.ok) return [];
        const body = (await response.json()) as { subtitles?: RawSubtitle[] };
        return (body.subtitles ?? [])
          .filter(
            (s): s is RawSubtitle & { url: string } =>
              Boolean(s.url) && /^https?:/i.test(s.url ?? ""),
          )
          .map((s) => ({
            url: s.url,
            ...(s.lang ? { lang: s.lang } : {}),
            label: `${(s.lang ?? "und").toUpperCase()} · ${addon.name}`,
          }));
      } catch {
        return [];
      }
    }),
  );
  return lists.flat();
}

/** Puts the viewer's preferred language first, drops repeats, and caps the list. */
export function arrangeSubtitles(
  own: AddonSubtitle[],
  fromAddons: AddonSubtitle[],
  preferredLang: string | null,
  limit = 40,
): AddonSubtitle[] {
  const preferred = (preferredLang ?? "").toLowerCase().slice(0, 2);
  const matches = (s: AddonSubtitle) =>
    preferred !== "" && (s.lang ?? "").toLowerCase().startsWith(preferred);
  const seen = new Set<string>();
  const merged: AddonSubtitle[] = [];
  for (const s of [...own, ...fromAddons]) {
    if (seen.has(s.url)) continue;
    seen.add(s.url);
    merged.push(s);
  }
  return [...merged.filter(matches), ...merged.filter((s) => !matches(s))].slice(0, limit);
}

// ---------------------------------------------------------------- catalogs

export type CatalogRef = { addon: Addon; catalog: CatalogDecl };

const catalogLabel = (c: CatalogDecl) => c.name ?? c.id;

export function catalogTitle(ref: CatalogRef): string {
  return `${catalogLabel(ref.catalog)} · ${ref.addon.name}`;
}

/** The app pages an add-on catalog can feed. */
export type AddonSection = "movies" | "series" | "live" | "sports" | "kids";

const SPORTS_WORDS =
  /sport|football|soccer|futbol|basket|nba|nfl|nhl|mlb|f1|formula|motogp|ufc|mma|boxing|wwe|wrestl|cricket|tennis|rugby|golf|dazn|espn|bein|sky ?sports|premier league|champions league|liga|olympic/i;
const LIVE_WORDS = /iptv|live ?tv|\blive\b|channel|m3u|television|\btv\b|playlist/i;
const KIDS_WORDS = /\bkids?\b|children|cartoon|toon|disney|nick(elodeon)?|junior|family/i;

const LIVE_TYPES = ["tv", "channel", "events", "event", "live", "other", "sports", "sport"];

/**
 * Decides which app page a catalog belongs on, from its Stremio type and its names. Sports wins
 * over live (a sports channel list belongs on Sports); kids catalogs are movies or series for kids.
 */
export function catalogSection(ref: CatalogRef): AddonSection | null {
  const { addon, catalog } = ref;
  const type = catalog.type.toLowerCase();
  // Any type that is not movie/series is a live-style catalog (add-ons invent types such as
  // "sports", "football" or "events").
  const isLiveType = type !== "movie" && type !== "series";
  if (isLiveType || type === "movie" || type === "series") {
    // Only the catalog's own name decides sport, so a general add-on that merely has a sports
    // catalog does not move all of its other catalogs to Sports.
    const own = `${catalog.name ?? ""} ${catalog.id}`;
    if (SPORTS_WORDS.test(own) || SPORTS_WORDS.test(type)) return "sports";
    if (SPORTS_WORDS.test(`${addon.name} ${addon.description ?? ""}`) && isLiveType)
      return "sports";
  }
  if (isLiveType) return "live";
  if (
    LIVE_WORDS.test(`${catalog.name ?? ""} ${catalog.id}`) &&
    type !== "movie" &&
    type !== "series"
  )
    return "live";
  if (type === "movie" || type === "series") {
    if (KIDS_WORDS.test(`${catalog.name ?? ""} ${catalog.id}`)) return "kids";
    return type === "movie" ? "movies" : "series";
  }
  return null;
}

/** Catalogs for one app page, each capped to the ones that need no typed input. */
export function catalogsForSection(addons: Addon[], section: AddonSection): CatalogRef[] {
  const out: CatalogRef[] = [];
  for (const addon of addons) {
    for (const catalog of addon.catalogs ?? []) {
      if (!isAddonEnabled(addon) || addon.configurationRequired) continue;
      if (!addonSupports(addon, "catalog", catalog.type)) continue;
      // A required "genre" with a fixed list opens on its first option; other required inputs
      // (a search box...) cannot be shown without the viewer typing, so those are skipped.
      if (
        (catalog.extra ?? []).some(
          (e) => e.isRequired && !(e.name === "genre" && e.options?.length),
        )
      )
        continue;
      const ref = { addon, catalog };
      if (catalogSection(ref) === section) out.push(ref);
    }
  }
  return out;
}

/** Catalogs that can be shown without the viewer typing something (no required search / extra). */
export function browsableCatalogs(addons: Addon[]): CatalogRef[] {
  const out: CatalogRef[] = [];
  for (const addon of addons) {
    for (const catalog of addon.catalogs ?? []) {
      if (catalog.type !== "movie" && catalog.type !== "series") continue;
      if (!addonSupports(addon, "catalog", catalog.type)) continue;
      if ((catalog.extra ?? []).some((e) => e.isRequired)) continue;
      out.push({ addon, catalog });
    }
  }
  return out;
}

/**
 * Every catalog an add-on offers for Home, like Stremio's Board: movies, series and also
 * channels, sports, events or any other type the add-on declares. A required "genre" with a list
 * opens on its first option; other required inputs (a typed search) cannot be shown.
 */
export function homeCatalogs(addons: Addon[]): CatalogRef[] {
  const out: CatalogRef[] = [];
  for (const addon of addons) {
    if (!isAddonEnabled(addon) || addon.configurationRequired) continue;
    for (const catalog of addon.catalogs ?? []) {
      if (
        (catalog.extra ?? []).some(
          (e) => e.isRequired && !(e.name === "genre" && e.options?.length),
        )
      )
        continue;
      out.push({ addon, catalog });
    }
  }
  return out;
}

/** Catalogs that answer a typed search: they list `search` in their extras and need nothing else. */
export function searchableCatalogs(addons: Addon[]): CatalogRef[] {
  const out: CatalogRef[] = [];
  for (const addon of addons) {
    for (const catalog of addon.catalogs ?? []) {
      if (catalog.type !== "movie" && catalog.type !== "series") continue;
      if (!addonSupports(addon, "catalog", catalog.type)) continue;
      const extra = catalog.extra ?? [];
      if (!extra.some((e) => e.name === "search")) continue;
      if (extra.some((e) => e.isRequired && e.name !== "search")) continue;
      out.push({ addon, catalog });
    }
  }
  return out;
}

export function catalogKey(ref: CatalogRef): string {
  return ["addon", ref.addon.id, ref.catalog.type, ref.catalog.id].join("|");
}

export function findCatalogByKey(key: string | undefined, addons: Addon[]): CatalogRef | null {
  if (!key?.startsWith("addon|")) return null;
  const [, addonId, type, ...rest] = key.split("|");
  const id = rest.join("|");
  const addon = addons.find((a) => a.id === addonId);
  const catalog = addon?.catalogs?.find((c) => c.type === type && c.id === id);
  return addon && catalog ? { addon, catalog } : null;
}

type RawMeta = {
  logo?: string;
  background?: string;
  id?: string;
  type?: string;
  name?: string;
  poster?: string;
  releaseInfo?: string;
  year?: string | number;
};

export async function fetchAddonCatalog(
  ref: CatalogRef,
  options: { skip?: number; search?: string; genre?: string } = {},
): Promise<AddonMeta[]> {
  const extras: string[] = [];
  if (options.search) extras.push(`search=${encodeURIComponent(options.search)}`);
  if (options.genre) extras.push(`genre=${encodeURIComponent(options.genre)}`);
  if (options.skip) extras.push(`skip=${options.skip}`);
  const extra = extras.length ? `/${extras.join("&")}` : "";
  const { addon, catalog } = ref;
  const required = (catalog.extra ?? []).find((e) => e.isRequired && e.name === "genre");
  if (required?.options?.length && !options.genre) {
    extras.unshift(`genre=${encodeURIComponent(required.options[0] as string)}`);
  }
  const extraPath = extras.length ? `/${extras.join("&")}` : extra;
  const response = await addonFetch(
    `${addon.base}/catalog/${catalog.type}/${idPath(catalog.id)}${extraPath}.json`,
    { signal: AbortSignal.timeout(35000) },
  );
  if (!response.ok) throw new Error(String(response.status));
  const body = (await response.json()) as { metas?: RawMeta[] };
  const out: AddonMeta[] = [];
  for (const meta of body.metas ?? []) {
    if (!meta.id || !meta.name) continue;
    const type = meta.type ?? catalog.type;
    const liveCatalog = catalog.type !== "movie" && catalog.type !== "series";
    if (!liveCatalog && type !== "movie" && type !== "series") continue;
    const year = String(meta.year ?? meta.releaseInfo ?? "").match(/\d{4}/)?.[0];
    out.push({
      id: meta.id,
      type,
      name: meta.name,
      ...(() => {
        const image = [meta.poster, meta.logo, meta.background].find(
          (u) => u && /^https?:/i.test(u),
        );
        return image ? { poster: image } : {};
      })(),
      ...(year ? { year } : {}),
    });
  }
  return out;
}

/** Catalogs page with `skip`; most add-ons use 20 to 100 per page, so the next page is by count. */
export const CATALOG_SKIP_SUPPORTED = (c: CatalogDecl) =>
  (c.extra ?? []).some((e) => e.name === "skip");

const tmdbIds = new Map<string, { id: string; type: "movie" | "tv" } | null>();

/**
 * Finds the TMDB title for a catalog item so the normal title page can open it: by IMDb id when
 * the item has one, otherwise by name and year (Kitsu, MAL and other id schemes).
 */
export async function resolveMetaToTmdb(
  meta: AddonMeta,
): Promise<{ id: string; type: "movie" | "tv" } | null> {
  const cached = tmdbIds.get(meta.id);
  if (cached !== undefined) return cached;
  const type = meta.type === "movie" ? "movie" : "tv";
  let found: { id: string; type: "movie" | "tv" } | null = null;
  try {
    if (/^tt\d+/.test(meta.id)) {
      const imdb = meta.id.split(":")[0] as string;
      const data = await tmdbFetch<{
        movie_results?: { id: number }[];
        tv_results?: { id: number }[];
      }>(`find/${imdb}`, { external_source: "imdb_id" });
      const movie = data.movie_results?.[0];
      const tv = data.tv_results?.[0];
      if (type === "movie" && movie) found = { id: String(movie.id), type: "movie" };
      else if (tv) found = { id: String(tv.id), type: "tv" };
      else if (movie) found = { id: String(movie.id), type: "movie" };
    } else {
      const params: Record<string, string> = { query: meta.name };
      if (meta.year) params[type === "movie" ? "year" : "first_air_date_year"] = meta.year;
      const data = await tmdbFetch<{ results?: { id: number }[] }>(`search/${type}`, params);
      const hit = data.results?.[0];
      if (hit) found = { id: String(hit.id), type };
    }
  } catch {
    found = null;
  }
  tmdbIds.set(meta.id, found);
  return found;
}
