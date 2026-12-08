import { Capacitor, registerPlugin } from "@capacitor/core";
import { useSyncExternalStore } from "react";
import { desktopPlugin, isDesktopApp } from "./desktop";

/** "auto" starts in ExoPlayer and switches to mpv by itself if ExoPlayer cannot play the stream. */
export type NativeEngine = "auto" | "exoplayer" | "mpv";

/**
 * The native player (Android app only): ExoPlayer, or mpv. It plays direct stream urls returned by the viewer's
 * Stremio-style add-ons. The on/off switch lives in Settings, in the Cinema skin.
 */
export type NativePlayerSubtitle = { url: string; lang?: string; label?: string };

type NativePlayerPlugin = {
  play: (options: {
    engine?: NativeEngine;
    url: string;
    title?: string;
    startSeconds?: number;
    headers?: Record<string, string>;
    subtitles?: NativePlayerSubtitle[];
    segments?: { type: string; start: number; end: number }[];
    autoSkip?: boolean;
    nextLabel?: string;
  }) => Promise<{
    positionSeconds?: number;
    durationSeconds?: number;
    error?: string;
    playNext?: boolean;
  }>;
  openExternal: (options: { url: string; title?: string }) => Promise<void>;
};

const NativePlayer = registerPlugin<NativePlayerPlugin>("NativePlayer", {
  web: () => Promise.resolve(desktopPlugin<NativePlayerPlugin>("NativePlayer", ["play", "openExternal"])),
});

/** True inside the Android app and the Windows app, where the player exists. */
export function isNativePlayerAvailable(): boolean {
  return (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") || isDesktopApp();
}

/** Hands a stream to any installed video app (VLC, MX Player...). Android app only. */
export async function openInExternalPlayer(url: string, title?: string): Promise<void> {
  await NativePlayer.openExternal({ url, ...(title ? { title } : {}) });
}

export async function playNative(options: Parameters<NativePlayerPlugin["play"]>[0]) {
  return NativePlayer.play({ engine: getNativeEngine(), ...options });
}

const ENGINE_KEY = "streamplus:native-engine";
const ENGINE_EVENT = "streamplus:native-engine-changed";

export function getNativeEngine(): NativeEngine {
  try {
    const value = localStorage.getItem(ENGINE_KEY);
    return value === "exoplayer" || value === "mpv" ? value : "auto";
  } catch {
    return "auto";
  }
}

export function setNativeEngine(engine: NativeEngine) {
  try {
    localStorage.setItem(ENGINE_KEY, engine);
  } catch {
    // Not saved; the choice lasts until the app closes.
  }
  window.dispatchEvent(new Event(ENGINE_EVENT));
}

export function useNativeEngine(): NativeEngine {
  return useSyncExternalStore(
    (callback) => {
      window.addEventListener(ENGINE_EVENT, callback);
      window.addEventListener("storage", callback);
      return () => {
        window.removeEventListener(ENGINE_EVENT, callback);
        window.removeEventListener("storage", callback);
      };
    },
    getNativeEngine,
    () => "auto" as NativeEngine,
  );
}

const KEY = "streamplus:native-player";
const EVENT = "streamplus:native-player-changed";

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setNativePlayerEnabled(enabled: boolean) {
  try {
    localStorage.setItem(KEY, enabled ? "1" : "0");
  } catch {
    // Not saved; the choice lasts until the app closes.
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useNativePlayerEnabled(): boolean {
  return useSyncExternalStore(
    (callback) => {
      window.addEventListener(EVENT, callback);
      window.addEventListener("storage", callback);
      return () => {
        window.removeEventListener(EVENT, callback);
        window.removeEventListener("storage", callback);
      };
    },
    read,
    () => false,
  );
}
