import { Capacitor, registerPlugin } from "@capacitor/core";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { AddonStream } from "./addons";
import { desktopPlugin, isDesktopApp } from "./desktop";

/**
 * Offline downloads (Android app). The file transfer is done by Android's DownloadManager, so it
 * continues in the background and shows a system notification. Poster, title and subtitles are
 * saved with each download so it can be listed and played with no connection.
 */
type DownloadsPlugin = {
  start: (o: {
    url: string;
    fileName: string;
    title?: string;
    headers?: Record<string, string>;
  }) => Promise<{ id: number }>;
  status: (o: { ids: number[] }) => Promise<{ items: NativeStatus[] }>;
  remove: (o: { ids: number[] }) => Promise<void>;
};

export type NativeStatus = {
  id: number;
  state: "pending" | "running" | "paused" | "complete" | "failed" | "missing";
  downloaded: number;
  total: number;
  uri?: string;
};

const Downloads = registerPlugin<DownloadsPlugin>("Downloads", {
  web: () => Promise.resolve(desktopPlugin<DownloadsPlugin>("Downloads", ["start", "status", "remove"])),
});

export const isDownloadsAvailable = () =>
  (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") || isDesktopApp();

export type DownloadRecord = {
  key: string;
  dmId: number;
  title: string;
  mediaId: string;
  mediaType: "movie" | "tv";
  season?: number;
  episode?: number;
  /** Small poster saved as a data url so it shows offline. */
  poster?: string;
  subtitles: { dmId: number; lang?: string }[];
  addedAt: number;
  /** Kept so a failed download can be started again. */
  url?: string;
  headers?: Record<string, string>;
  fileName?: string;
};

const KEY = "streamplus:downloads";
const EVENT = "streamplus:downloads-changed";
let cache: DownloadRecord[] | null = null;
const EMPTY: DownloadRecord[] = [];

function load(): DownloadRecord[] {
  if (cache) return cache;
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "[]") as DownloadRecord[];
    cache = Array.isArray(parsed) ? parsed : [];
  } catch {
    cache = [];
  }
  return cache;
}

function save(next: DownloadRecord[]) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage full or unavailable: the list lasts until the app closes.
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useDownloadRecords(): DownloadRecord[] {
  return useSyncExternalStore(
    (callback) => {
      window.addEventListener(EVENT, callback);
      return () => window.removeEventListener(EVENT, callback);
    },
    load,
    () => EMPTY,
  );
}

export function recordKey(mediaType: string, mediaId: string, season?: number, episode?: number) {
  return `${mediaType}:${mediaId}${season != null ? `:s${season}e${episode ?? 0}` : ""}`;
}

export function hasDownload(key: string) {
  return load().some((record) => record.key === key);
}

async function posterDataUrl(path: string | null | undefined): Promise<string | undefined> {
  if (!path) return undefined;
  try {
    const response = await fetch(`https://image.tmdb.org/t/p/w185${path}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return undefined;
    const blob = await response.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

function fileSafe(text: string) {
  return (
    text
      .replace(/[^a-z0-9]+/gi, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "video"
  );
}

function extensionOf(url: string, fallback: string) {
  const match = /\.([a-z0-9]{2,4})(?:\?|#|$)/i.exec(url.split("?")[0] ?? "");
  return match?.[1]?.toLowerCase() ?? fallback;
}

const starting = new Set<string>();

function patchRecord(key: string, patch: Partial<DownloadRecord>) {
  save(load().map((record) => (record.key === key ? { ...record, ...patch } : record)));
}

export async function startDownload(input: {
  stream: AddonStream;
  title: string;
  mediaId: string;
  mediaType: "movie" | "tv";
  season?: number | undefined;
  episode?: number | undefined;
  posterPath?: string | null | undefined;
}): Promise<void> {
  const { stream } = input;
  if (/\.m3u8(\?|$)/i.test(stream.url)) {
    throw new Error("This source is a live-style stream (HLS) and cannot be saved offline.");
  }
  const key = recordKey(input.mediaType, input.mediaId, input.season, input.episode);
  if (starting.has(key)) throw new Error("Already downloading. Find it in Downloads.");
  starting.add(key);
  try {
    const existing = load().find((record) => record.key === key);
    if (existing) {
      const { items } = await Downloads.status({ ids: [existing.dmId] }).catch(() => ({
        items: [] as NativeStatus[],
      }));
      const state = items[0]?.state ?? "missing";
      if (state === "complete") throw new Error("Already downloaded. Find it in Downloads.");
      if (state === "running" || state === "pending" || state === "paused") {
        throw new Error("Already downloading. Find it in Downloads.");
      }
      // A stopped or lost download: clear it and start again.
      await removeDownload(existing);
    }
    const stamp = Date.now();
    const base = `${fileSafe(input.title)}${input.season != null ? `-s${input.season}e${input.episode ?? 0}` : ""}-${stamp}`;
    const fileName = `${base}.${extensionOf(stream.url, "mp4")}`;
    const { id } = await Downloads.start({
      url: stream.url,
      fileName,
      title: input.title,
      ...(stream.headers ? { headers: stream.headers } : {}),
    });
    // Listed straight away, so it shows with its progress while the extras are fetched.
    save([
      {
        key,
        dmId: id,
        title: input.title,
        mediaId: input.mediaId,
        mediaType: input.mediaType,
        ...(input.season != null ? { season: input.season } : {}),
        ...(input.episode != null ? { episode: input.episode } : {}),
        subtitles: [],
        addedAt: stamp,
        url: stream.url,
        fileName,
        ...(stream.headers ? { headers: stream.headers } : {}),
      },
      ...load(),
    ]);
    const subtitles: DownloadRecord["subtitles"] = [];
    for (const [index, sub] of stream.subtitles.slice(0, 3).entries()) {
      try {
        const started = await Downloads.start({
          url: sub.url,
          fileName: `${base}-sub${index}.${extensionOf(sub.url, "srt")}`,
          title: `${input.title} (subtitles)`,
        });
        subtitles.push({ dmId: started.id, ...(sub.lang ? { lang: sub.lang } : {}) });
      } catch {
        // Subtitles are a bonus; the video download carries on.
      }
    }
    patchRecord(key, { subtitles });
    void posterDataUrl(input.posterPath).then((poster) => {
      if (poster) patchRecord(key, { poster });
    });
  } finally {
    starting.delete(key);
  }
}

/** Starts a failed download again from the same link. */
export async function retryDownload(record: DownloadRecord): Promise<void> {
  if (!record.url) throw new Error("This download cannot be restarted. Delete it and try again.");
  await Downloads.remove({ ids: [record.dmId] }).catch(() => undefined);
  const { id } = await Downloads.start({
    url: record.url,
    fileName: record.fileName ?? `${fileSafe(record.title)}-${Date.now()}.mp4`,
    title: record.title,
    ...(record.headers ? { headers: record.headers } : {}),
  });
  patchRecord(record.key, { dmId: id });
}

export async function removeDownload(record: DownloadRecord) {
  await Downloads.remove({ ids: [record.dmId, ...record.subtitles.map((s) => s.dmId)] }).catch(
    () => undefined,
  );
  save(load().filter((item) => item.key !== record.key));
}

export async function subtitleFiles(record: DownloadRecord) {
  const { items } = await Downloads.status({ ids: record.subtitles.map((s) => s.dmId) });
  return items
    .filter((item) => item.state === "complete" && item.uri)
    .map((item) => ({
      url: item.uri as string,
      lang: record.subtitles.find((s) => s.dmId === item.id)?.lang,
    }));
}

export type LiveDownload = NativeStatus & { speed: number };

/** Live progress for every download, refreshed each second, with bytes-per-second speed. */
export function useDownloadProgress(records: DownloadRecord[]): Map<number, LiveDownload> {
  const [live, setLive] = useState<Map<number, LiveDownload>>(new Map());
  const last = useRef<Map<number, { bytes: number; at: number }>>(new Map());
  const ids = records.map((record) => record.dmId).join(",");

  const poll = useCallback(async () => {
    const wanted = ids ? ids.split(",").map(Number) : [];
    if (wanted.length === 0 || !isDownloadsAvailable()) return;
    try {
      const { items } = await Downloads.status({ ids: wanted });
      const now = Date.now();
      const next = new Map<number, LiveDownload>();
      for (const item of items) {
        const before = last.current.get(item.id);
        let speed = 0;
        if (item.state === "running" && before && now > before.at) {
          speed = Math.max(0, ((item.downloaded - before.bytes) / (now - before.at)) * 1000);
        }
        last.current.set(item.id, { bytes: item.downloaded, at: now });
        next.set(item.id, { ...item, speed });
      }
      setLive(next);
    } catch {
      // Keep the last known numbers.
    }
  }, [ids]);

  useEffect(() => {
    void poll();
    const timer = window.setInterval(() => void poll(), 1000);
    return () => window.clearInterval(timer);
  }, [poll]);

  return live;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(0)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}
