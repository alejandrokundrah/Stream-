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
import { isSignedInNow, requestSignIn } from "./auth-gate";
import { musicApi } from "./music-client";
import { useCinemaSkin } from "./skin";
import type { MusicTrack } from "./music-types";

/**
 * Playback runs through YouTube's official embedded player (IFrame Player API).
 * The video stays visible — it is shown small in the mini bar and large in the
 * now-playing sheet — as the embed terms require.
 *
 * Because it is the embedded player, playback pauses when the app leaves the
 * screen: YouTube's developer policies (III.I.9) do not allow background
 * players, and pulling the audio out to play it natively would break III.I.7.
 * When the viewer comes back, playback resumes where it stopped.
 */

type YouTubePlayer = {
  loadVideoById(videoId: string): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getIframe(): HTMLIFrameElement;
  destroy(): void;
};

type YouTubeNamespace = {
  Player: new (
    element: HTMLElement,
    options: {
      width?: string;
      height?: string;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events: {
        onReady?: (event: { target: YouTubePlayer }) => void;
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

export function prepareMusicPlayer(): void {
  void loadYouTubeApi().catch((error: unknown) => {
    console.error("Could not prepare the YouTube music player:", error);
  });
}

function configurePlayerIframe(player: YouTubePlayer, expanded: boolean): void {
  const iframe = player.getIframe();
  iframe.referrerPolicy = "strict-origin-when-cross-origin";
  iframe.style.position = "absolute";
  iframe.style.border = "0";
  if (expanded) {
    iframe.style.width = "100%";
    iframe.style.height = "100%";
    iframe.style.left = "0";
    iframe.style.top = "0";
  } else {
    iframe.style.width = "200px";
    iframe.style.height = "200px";
    iframe.style.left = "-40px";
    iframe.style.top = "-44px";
  }
}

function describeError(code: number): string {
  if (code === 2) return "This track has an invalid YouTube video ID.";
  if (code === 5) return "YouTube couldn’t decode this track. Retry it or choose another track.";
  if (code === 100) return "This track is no longer available.";
  if (code === 101 || code === 150) return "The track owner doesn’t allow embedded playback.";
  if (code === 153) return "YouTube couldn’t verify STREAM+ as the player’s referring website.";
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

/**
 * Width of the video on desktop and TV when Now Playing is open. The sheet's left column
 * (MusicPlayerBar) and the floating video box below must agree on it, so both use this class.
 * It is capped by the window height so the controls under the video always fit.
 */
export const DESK_NOW_PLAYING_WIDTH = "desk:w-[min(46rem,52vw,calc((100dvh_-_22rem)*1.7778))]";

export function MusicPlayerProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<MusicTrack[]>([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const cinema = useCinemaSkin();

  const expandedRef = useRef(false);
  const queueRef = useRef<MusicTrack[]>([]);
  const indexRef = useRef(0);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const playerReadyRef = useRef(false);
  const hostRef = useRef<HTMLDivElement>(null);
  const loadingRadioRef = useRef(false);
  const skipTimerRef = useRef<number | undefined>(undefined);
  /** Lets the player callbacks reach the latest `advance` without a circular dependency. */
  const advanceRef = useRef<() => void>(() => undefined);

  const current = queue[index] ?? null;

  const updateExpanded = useCallback((value: boolean) => {
    expandedRef.current = value;
    setExpanded(value);
  }, []);

  const setPosition = useCallback((nextQueue: MusicTrack[], nextIndex: number) => {
    queueRef.current = nextQueue;
    indexRef.current = nextIndex;
    setQueue(nextQueue);
    setIndex(nextIndex);
  }, []);

  useEffect(() => {
    if (playerRef.current) configurePlayerIframe(playerRef.current, expanded);
  }, [expanded]);

  const loadCurrent = useCallback(async () => {
    const track = queueRef.current[indexRef.current];
    if (!track) return;
    window.clearTimeout(skipTimerRef.current);
    setError(null);

    if (playerRef.current) {
      if (playerReadyRef.current) playerRef.current.loadVideoById(track.id);
      return;
    }
    const createPlayer = (videoId: string): boolean => {
      const host = hostRef.current;
      const youtube = window.YT;
      if (!host || !youtube) return false;

      // The IFrame API expects a div mount and creates its own iframe/player object.
      const mount = document.createElement("div");
      host.replaceChildren(mount);
      playerReadyRef.current = false;
      playerRef.current = new youtube.Player(mount, {
        width: "200",
        height: "200",
        videoId,
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          iv_load_policy: 3,
          modestbranding: 1,
          origin: window.location.origin,
          playsinline: 1,
          rel: 0,
          widget_referrer: `${window.location.origin}${window.location.pathname}`,
        },
        events: {
          onReady: ({ target }) => {
            playerReadyRef.current = true;
            configurePlayerIframe(target, expandedRef.current);
            const latest = queueRef.current[indexRef.current];
            if (latest && latest.id !== videoId) target.loadVideoById(latest.id);
            else target.playVideo();
          },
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
            console.error("YouTube embedded player failed:", {
              code: data,
              videoId: queueRef.current[indexRef.current]?.id,
            });
            setError(describeError(data));
            if (data !== 5) {
              skipTimerRef.current = window.setTimeout(() => advanceRef.current(), 2500);
            }
          },
        },
      });
      return true;
    };

    if (window.YT?.Player) {
      createPlayer(track.id);
      return;
    }
    try {
      await loadYouTubeApi();
      // Another call may have created the player while the API script was loading.
      const latest = queueRef.current[indexRef.current] ?? track;
      if (playerRef.current) {
        if (playerReadyRef.current) playerRef.current.loadVideoById(latest.id);
      } else if (!createPlayer(latest.id)) setError("The YouTube player could not be created.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The player could not be loaded.");
    }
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
      if (!isSignedInNow()) {
        requestSignIn();
        return;
      }
      setPosition(tracks, Math.min(Math.max(startIndex, 0), tracks.length - 1));
      void loadCurrent();
    },
    [loadCurrent, setPosition],
  );

  const toggle = useCallback(() => {
    const player = playerRef.current;
    if (!player || !playerReadyRef.current) return;
    if (playing) player.pauseVideo();
    else if (error) {
      const track = queueRef.current[indexRef.current];
      if (track) {
        window.clearTimeout(skipTimerRef.current);
        setError(null);
        player.loadVideoById(track.id);
      }
    } else player.playVideo();
  }, [error, playing]);

  const previous = useCallback(() => {
    const player = playerRef.current;
    if (player && playerReadyRef.current && player.getCurrentTime() > 3) {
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
    if (playerReadyRef.current) playerRef.current?.seekTo(seconds, true);
  }, []);

  const getTime = useCallback(() => {
    const player = playerRef.current;
    if (!player || !playerReadyRef.current) return { position: 0, duration: 0 };
    return { position: player.getCurrentTime() || 0, duration: player.getDuration() || 0 };
  }, []);

  const close = useCallback(() => {
    window.clearTimeout(skipTimerRef.current);
    if (playerReadyRef.current) playerRef.current?.pauseVideo();
    setPosition([], 0);
    setPlaying(false);
    setError(null);
    updateExpanded(false);
  }, [setPosition, updateExpanded]);

  useEffect(
    () => () => {
      window.clearTimeout(skipTimerRef.current);
      playerRef.current?.destroy();
      playerRef.current = null;
      playerReadyRef.current = false;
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
      ["play", () => playerReadyRef.current && playerRef.current?.playVideo()],
      ["pause", () => playerReadyRef.current && playerRef.current?.pauseVideo()],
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
      setExpanded: updateExpanded,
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
      updateExpanded,
    ],
  );

  // The embedded player is paused by the system when the app leaves the screen.
  // Remember whether music was playing, and pick it up again on return.
  const playingRef = useRef(false);
  const resumeOnReturnRef = useRef(false);
  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        resumeOnReturnRef.current = playingRef.current;
      } else if (resumeOnReturnRef.current) {
        resumeOnReturnRef.current = false;
        if (playerReadyRef.current) playerRef.current?.playVideo();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  return (
    <MusicPlayerContext.Provider value={value}>
      {children}
      {/* One persistent video box: restyled, never remounted, so playback survives navigation. */}
      <div
        ref={hostRef}
        aria-hidden={!current}
        className={[
          "fixed z-[41] overflow-hidden bg-black [&_iframe]:size-full",
          current ? "" : "invisible pointer-events-none",
          expanded
            ? `left-0 right-0 top-[calc(env(safe-area-inset-top)+3.5rem)] z-[71] mx-auto aspect-video w-full max-w-2xl desk:left-8 desk:right-auto desk:top-[calc(env(safe-area-inset-top)+5rem)] desk:mx-0 desk:max-w-none desk:rounded-[2rem] ${DESK_NOW_PLAYING_WIDTH}`
            : cinema
            ? "bottom-[calc(5.9rem+env(safe-area-inset-bottom)+0.4rem)] left-5 h-[4.25rem] w-[7.5rem] rounded-[20px] shadow-lg desk:bottom-[1.625rem] desk:left-[calc(var(--desk-sidebar-w)+1.625rem)] desk:rounded-2xl"
            : "bottom-[calc(4.5rem+env(safe-area-inset-bottom)+0.4rem)] left-3 h-[4.25rem] w-[7.5rem] rounded-xl shadow-lg desk:bottom-[1.625rem] desk:left-[calc(var(--desk-sidebar-w)+1.625rem)] desk:rounded-2xl",
        ].join(" ")}
      />
    </MusicPlayerContext.Provider>
  );
}
