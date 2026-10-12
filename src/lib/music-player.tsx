import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Capacitor } from "@capacitor/core";
import { musicApi } from "./music-client";
import type { MusicTrack } from "./music-types";
import { BackgroundAudio } from "./background-audio";

/**
 * Playback runs through YouTube's official embedded player (IFrame Player API).
 * The video stays visible — it is shown small in the mini bar and large in the
 * now-playing sheet — as the embed terms require.
 *
 * On Android (Capacitor), uses native Media3 ExoPlayer in a foreground service
 * for true background audio playback.
 */

const isAndroid = Capacitor.getPlatform() === "android";
const isNative = isAndroid && "BackgroundAudio" in window;

type YouTubePlayer = {
  loadVideoById(videoId: string): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  destroy(): void;
};

type YouTubeNamespace = {
  Player: new (
    element: HTMLElement,
    options: {
      width: string;
      height: string;
      videoId: string;
      playerVars: Record<string, string | number>;
      events: {
        onReady?: () => void;
        onStateChange?: (event: { data: number }) => void;
        onError?: (event: { data: number }) => void;
      };
    },
  ) => YouTubePlayer;
};

declare global {
  interface Window {
    YT?: YouTubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const STATE_ENDED = 0;
const STATE_PLAYING = 1;
const STATE_PAUSED = 2;

let apiPromise: Promise<void> | null = null;

function loadYouTubeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  apiPromise ??= new Promise<void>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve();
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      apiPromise = null;
      script.remove();
      reject(new Error("The YouTube player could not be loaded."));
    };
    document.head.appendChild(script);
  });
  return apiPromise;
}

function describeError(code: number): string {
  if (code === 100) return "This track is no longer available.";
  if (code === 101 || code === 150 || code === 153) {
    return "This track can’t be played inside STREAM+.";
  }
  return "This track couldn’t be played.";
}

export type MusicPlayerContextValue = {
  queue: MusicTrack[];
  index: number;
  current: MusicTrack | null;
  playing: boolean;
  error: string | null;
  expanded: boolean;
  setExpanded: (value: boolean) => void;
  /** Plays `tracks`, starting at `startIndex`. */
  play: (tracks: MusicTrack[], startIndex?: number) => void;
  toggle: () => void;
  next: () => void;
  previous: () => void;
  jump: (index: number) => void;
  seek: (seconds: number) => void;
  getTime: () => { position: number; duration: number };
  close: () => void;
};

const MusicPlayerContext = createContext<MusicPlayerContextValue | null>(null);

export function useMusicPlayer(): MusicPlayerContextValue {
  const value = useContext(MusicPlayerContext);
  if (!value) throw new Error("useMusicPlayer must be used inside <MusicPlayerProvider>");
  return value;
}

export function MusicPlayerProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<MusicTrack[]>([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  const queueRef = useRef<MusicTrack[]>([]);
  const indexRef = useRef(0);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const nativePlayerRef = useRef<typeof BackgroundAudio | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const loadingRadioRef = useRef(false);
  const skipTimerRef = useRef<number | undefined>(undefined);
  /** Lets the player callbacks reach the latest `advance` without a circular dependency. */
  const advanceRef = useRef<() => void>(() => undefined);

  const current = queue[index] ?? null;

  // Initialize native audio on Android
  useEffect(() => {
    if (isNative) {
      nativePlayerRef.current = BackgroundAudio;
      BackgroundAudio.initialize().catch(() => undefined);
    }
  }, []);

  const setPosition = useCallback((nextQueue: MusicTrack[], nextIndex: number) => {
    queueRef.current = nextQueue;
    indexRef.current = nextIndex;
    setQueue(nextQueue);
    setIndex(nextIndex);
  }, []);

  const loadCurrent = useCallback(async () => {
    const track = queueRef.current[indexRef.current];
    if (!track) return;
    window.clearTimeout(skipTimerRef.current);
    setError(null);

    if (isNative && nativePlayerRef.current) {
      // Use native Android background audio
      try {
        await nativePlayerRef.current.play({
          url: `https://www.youtube.com/watch?v=${track.id}`,
          title: track.title,
          artist: track.artists,
          artworkUrl: track.image,
          position: 0,
        });
        setPlaying(true);
        return;
      } catch (e) {
        console.warn("Native audio failed, falling back to YouTube embed:", e);
      }
    }

    if (playerRef.current) {
      playerRef.current.loadVideoById(track.id);
      return;
    }
    try {
      await loadYouTubeApi();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The player could not be loaded.");
      return;
    }
    // Another call may have created the player while the API script was loading.
    const latest = queueRef.current[indexRef.current] ?? track;
    const existing = playerRef.current as YouTubePlayer | null;
    if (existing) {
      existing.loadVideoById(latest.id);
      return;
    }
    const host = hostRef.current;
    const youtube = window.YT;
    if (!host || !youtube) return;
    // The API swaps this element for an iframe, so React must not own it.
    const mount = document.createElement("div");
    host.appendChild(mount);
    playerRef.current = new youtube.Player(mount, {
      width: "100%",
      height: "100%",
      videoId: latest.id,
      playerVars: {
        autoplay: 1,
        playsinline: 1,
        rel: 0,
        modestbranding: 1,
        controls: 0,
        disablekb: 1,
        fs: 0,
        origin: window.location.origin,
      },
      events: {
        onStateChange: ({ data }) => {
          if (data === STATE_PLAYING) setPlaying(true);
          else if (data === STATE_PAUSED) setPlaying(false);
          else if (data === STATE_ENDED) {
            setPlaying(false);
            advanceRef.current();
          }
        },
        onError: ({ data }) => {
          setPlaying(false);
          setError(describeError(data));
          // Skip unplayable tracks on their own so the queue keeps moving.
          if (indexRef.current < queueRef.current.length - 1) {
            skipTimerRef.current = window.setTimeout(() => advanceRef.current(), 2500);
          }
        },
      },
    });
  }, []);

  /** Next track; when the queue runs out, continue with YouTube Music's radio for the last one. */
  const advance = useCallback(() => {
    const nextIndex = indexRef.current + 1;
    if (nextIndex < queueRef.current.length) {
      setPosition(queueRef.current, nextIndex);
      void loadCurrent();
      return;
    }
    const last = queueRef.current[queueRef.current.length - 1];
    if (!last || loadingRadioRef.current) return;
    loadingRadioRef.current = true;
    musicApi
      .next(last.id)
      .then(({ tracks }) => {
        const known = new Set(queueRef.current.map((track) => track.id));
        const fresh = tracks.filter((track) => !known.has(track.id));
        if (fresh.length === 0) return;
        const extended = [...queueRef.current, ...fresh];
        setPosition(extended, queueRef.current.length);
        void loadCurrent();
      })
      .catch(() => undefined)
      .finally(() => {
        loadingRadioRef.current = false;
      });
  }, [loadCurrent, setPosition]);

  useEffect(() => {
    advanceRef.current = advance;
  }, [advance]);

  const play = useCallback(
    (tracks: MusicTrack[], startIndex = 0) => {
      if (tracks.length === 0) return;
      setPosition(tracks, Math.min(Math.max(startIndex, 0), tracks.length - 1));
      void loadCurrent();
    },
    [loadCurrent, setPosition],
  );

  const toggle = useCallback(() => {
    if (isNative && nativePlayerRef.current) {
      if (playing) {
        nativePlayerRef.current.pause();
      } else {
        nativePlayerRef.current.play({
          url: `https://www.youtube.com/watch?v=${current?.id}`,
          title: current?.title,
          artist: current?.artists,
          artworkUrl: current?.image,
        });
      }
      setPlaying(!playing);
      return;
    }
    const player = playerRef.current;
    if (!player) return;
    if (playing) player.pauseVideo();
    else player.playVideo();
  }, [playing, current]);

  const previous = useCallback(() => {
    if (isNative && nativePlayerRef.current) {
      nativePlayerRef.current.previous();
      return;
    }
    const player = playerRef.current;
    if (player && player.getCurrentTime() > 3) {
      player.seekTo(0, true);
      return;
    }
    if (indexRef.current > 0) {
      setPosition(queueRef.current, indexRef.current - 1);
      void loadCurrent();
    }
  }, [loadCurrent, setPosition]);

  const jump = useCallback(
    (target: number) => {
      if (target < 0 || target >= queueRef.current.length) return;
      setPosition(queueRef.current, target);
      void loadCurrent();
    },
    [loadCurrent, setPosition],
  );

  const seek = useCallback((seconds: number) => {
    if (isNative && nativePlayerRef.current) {
      nativePlayerRef.current.seek({ position: seconds });
      return;
    }
    playerRef.current?.seekTo(seconds, true);
  }, []);

  const getTime = useCallback(() => {
    if (isNative && nativePlayerRef.current) {
      // Would need to get state from native
      return { position: 0, duration: 0 };
    }
    const player = playerRef.current;
    if (!player) return { position: 0, duration: 0 };
    return { position: player.getCurrentTime() || 0, duration: player.getDuration() || 0 };
  }, []);

  const close = useCallback(() => {
    window.clearTimeout(skipTimerRef.current);
    if (isNative && nativePlayerRef.current) {
      nativePlayerRef.current.stop();
    }
    playerRef.current?.pauseVideo();
    setPosition([], 0);
    setPlaying(false);
    setError(null);
    setExpanded(false);
  }, [setPosition]);

  useEffect(
    () => () => {
      window.clearTimeout(skipTimerRef.current);
      playerRef.current?.destroy();
      playerRef.current = null;
    },
    [],
  );

  // Space the page content so the mini bar never covers it.
  useEffect(() => {
    document.body.toggleAttribute("data-music-active", current !== null);
    return () => document.body.removeAttribute("data-music-active");
  }, [current]);

  // Lock-screen / hardware media keys.
  useEffect(() => {
    if (!current || !("mediaSession" in navigator)) return;
    const session = navigator.mediaSession;
    session.metadata = new MediaMetadata({
      title: current.title,
      artist: current.artists,
      album: current.album ?? "",
      artwork: current.image ? [{ src: current.image }] : [],
    });
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ["play", () => playerRef.current?.playVideo()],
      ["pause", () => playerRef.current?.pauseVideo()],
      ["previoustrack", previous],
      ["nexttrack", advance],
    ];
    for (const [action, handler] of handlers) session.setActionHandler(action, handler);
    return () => {
      for (const [action] of handlers) session.setActionHandler(action, null);
    };
  }, [current, previous, advance]);

  const value = useMemo<MusicPlayerContextValue>(
    () => ({
      queue,
      index,
      current,
      playing,
      error,
      expanded,
      setExpanded,
      play,
      toggle,
      next: advance,
      previous,
      jump,
      seek,
      getTime,
      close,
    }),
    [
      queue,
      index,
      current,
      playing,
      error,
      expanded,
      play,
      toggle,
      advance,
      previous,
      jump,
      seek,
      getTime,
      close,
    ],
  );

  // Handle page visibility for background playback support
  useEffect(() => {
    if (!current) return;
    const player = playerRef.current;
    if (!player) return;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        // Page hidden - try to keep audio playing by not pausing
        // Note: Browser policies may still pause the iframe
      } else if (playing) {
        // Page visible again - ensure playback resumes
        player.playVideo().catch(() => undefined);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [current, playing]);

  return (
    <MusicPlayerContext.Provider value={value}>
      {children}
      {/* One persistent video box: restyled, never remounted, so playback survives navigation. */}
      <div
        ref={hostRef}
        aria-hidden={!current}
        className={[
          "fixed z-[41] overflow-hidden bg-black [&_iframe]:size-full",
          current ? "" : "hidden",
          expanded
            ? "inset-x-0 top-[calc(env(safe-area-inset-top)+3.5rem)] z-[71] mx-auto aspect-video w-full max-w-2xl"
            : "bottom-[calc(4.5rem+env(safe-area-inset-bottom)+0.4rem)] left-3 h-[4.25rem] w-[7.5rem] rounded-xl shadow-lg md:bottom-3",
        ].join(" ")}
      />
    </MusicPlayerContext.Provider>
  );
}
