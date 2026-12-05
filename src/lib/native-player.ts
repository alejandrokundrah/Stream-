import { Capacitor, registerPlugin } from "@capacitor/core";
import { useSyncExternalStore } from "react";

/**
 * The native ExoPlayer (Android app only). It plays direct stream urls returned by the viewer's
 * Stremio-style add-ons. The on/off switch lives in Settings, in the Cinema skin.
 */
export type NativePlayerSubtitle = { url: string; lang?: string; label?: string };

type NativePlayerPlugin = {
  play: (options: {
    url: string;
    title?: string;
    startSeconds?: number;
    headers?: Record<string, string>;
    subtitles?: NativePlayerSubtitle[];
  }) => Promise<{ positionSeconds?: number; durationSeconds?: number; error?: string }>;
};

const NativePlayer = registerPlugin<NativePlayerPlugin>("NativePlayer");

/** True only inside the Android app, where the plugin exists. */
export function isNativePlayerAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

export async function playNative(options: Parameters<NativePlayerPlugin["play"]>[0]) {
  return NativePlayer.play(options);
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
