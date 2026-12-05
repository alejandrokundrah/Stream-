import { Capacitor, registerPlugin } from "@capacitor/core";
import { useEffect, useState, useSyncExternalStore } from "react";

/**
 * Torrent streaming (Android app only): add-ons that answer with a torrent (an `infoHash`) can
 * play, through a streaming engine that runs on the device and serves the file over local http
 * while it downloads. Off until the viewer turns it on, because it connects to other peers.
 */
export type TorrentInfo = {
  infoHash: string;
  fileIdx?: number;
  trackers: string[];
  filename?: string;
};

type TorrentPlugin = {
  isAvailable: () => Promise<{ available: boolean }>;
  resolve: (options: {
    infoHash: string;
    trackers: string[];
    fileIdx?: number;
    filename?: string;
    season?: number;
    episode?: number;
    upload: boolean;
  }) => Promise<{ url: string; infoHash: string; fileName: string }>;
  release: (options: { infoHash: string }) => Promise<void>;
};

const TorrentEngine = registerPlugin<TorrentPlugin>("TorrentEngine");

const ENABLED_KEY = "streamplus:torrents";
const UPLOAD_KEY = "streamplus:torrents-upload";
const EVENT = "streamplus:torrents-changed";

function readFlag(key: string, fallback: boolean): boolean {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value === "1";
  } catch {
    return fallback;
  }
}

function writeFlag(key: string, value: boolean) {
  try {
    localStorage.setItem(key, value ? "1" : "0");
  } catch {
    // Not saved; the choice lasts until the app closes.
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(callback: () => void) {
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

export const setTorrentStreaming = (enabled: boolean) => writeFlag(ENABLED_KEY, enabled);
export const setTorrentUpload = (enabled: boolean) => writeFlag(UPLOAD_KEY, enabled);

export function useTorrentStreamingSetting(): boolean {
  return useSyncExternalStore(subscribe, () => readFlag(ENABLED_KEY, false), () => false);
}

export function useTorrentUploadSetting(): boolean {
  return useSyncExternalStore(subscribe, () => readFlag(UPLOAD_KEY, true), () => true);
}

let availability: Promise<boolean> | null = null;

/** Whether this build ships the torrent engine (Android app only). */
export function isTorrentEngineAvailable(): Promise<boolean> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") {
    return Promise.resolve(false);
  }
  availability ??= TorrentEngine.isAvailable()
    .then((result) => result.available === true)
    .catch(() => false);
  return availability;
}

/** True when the viewer has turned torrent streaming on and the engine is in this build. */
export function useTorrentStreamingReady(): boolean {
  const enabled = useTorrentStreamingSetting();
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let active = true;
    void isTorrentEngineAvailable().then((value) => {
      if (active) setAvailable(value);
    });
    return () => {
      active = false;
    };
  }, []);
  return enabled && available;
}

/** Starts the torrent and returns a local url the native player can open. */
export async function resolveTorrentStream(
  torrent: TorrentInfo,
  episode?: { season?: number | undefined; episode?: number | undefined },
) {
  return TorrentEngine.resolve({
    infoHash: torrent.infoHash,
    trackers: torrent.trackers,
    upload: readFlag(UPLOAD_KEY, true),
    ...(torrent.fileIdx !== undefined ? { fileIdx: torrent.fileIdx } : {}),
    ...(torrent.filename ? { filename: torrent.filename } : {}),
    ...(episode?.season !== undefined ? { season: episode.season } : {}),
    ...(episode?.episode !== undefined ? { episode: episode.episode } : {}),
  });
}

export function releaseTorrent(infoHash: string): void {
  void TorrentEngine.release({ infoHash }).catch(() => undefined);
}
