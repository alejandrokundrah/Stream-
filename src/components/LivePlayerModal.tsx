import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ExternalLink,
  Pause,
  Play,
  RotateCw,
  SkipBack,
  SkipForward,
  TriangleAlert,
  Tv,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { countryName, type Channel } from "../lib/live-tv";
import { openExternal } from "../lib/external-link";
import { setImmersiveMode } from "../lib/immersive";
import { registerOverlayClose } from "../lib/overlay";
import { enterLandscapeTheatre, exitLandscapeTheatre } from "../lib/screen-orientation";
import { triggerHaptic } from "../lib/haptics";
import { addToLiveFavorites, loadLiveFavorites, removeFromLiveFavorites } from "../lib/library";

type LivePlayerModalProps = {
  channel: Channel;
  /** Zap to the previous / next channel in the current list. */
  onPrevious?: (() => void) | undefined;
  onNext?: (() => void) | undefined;
  close: () => void;
};

type Status = "loading" | "ready" | "error";

const START_TIMEOUT_MS = 30_000;
const CONTROLS_IDLE_MS = 6000;

/** Channel logo on a white tile; falls back to a TV icon when the logo URL is dead. */
function ChannelLogo({
  logo,
  className,
  iconClassName,
}: {
  logo: string | undefined;
  className: string;
  iconClassName: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [logo]);
  return (
    <div
      className={`flex shrink-0 items-center justify-center overflow-hidden bg-white ${className}`}
    >
      {logo && !failed ? (
        <img
          src={logo}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="size-full object-contain"
        />
      ) : (
        <Tv className={`text-black/30 ${iconClassName}`} />
      )}
    </div>
  );
}

const glass =
  "border border-white/15 bg-black/55 text-white shadow-lg backdrop-blur-xl transition hover:bg-white/20 active:scale-90";

export function LivePlayerModal({ channel, onPrevious, onNext, close }: LivePlayerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [attempt, setAttempt] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isFavorite, setIsFavorite] = useState(false);
  const [isFavoriteLoading, setIsFavoriteLoading] = useState(false);
  const isExternal = channel.kind === "external";

  // Pin the chrome whenever the viewer needs it: while tuning, on errors, when
  // paused, and for channels that only offer an "open in browser" action.
  const chromeVisible = controlsVisible || status !== "ready" || paused || isExternal;
  // opacity-0 does not stop hit-testing, so hidden chrome must also stop taking taps.
  const chromeInteractive = chromeVisible ? "pointer-events-auto" : "pointer-events-none";

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => setControlsVisible(false), CONTROLS_IDLE_MS);
  }, []);

  const toggleControls = useCallback(() => {
    setControlsVisible((visible) => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      if (visible) return false;
      hideTimerRef.current = setTimeout(() => setControlsVisible(false), CONTROLS_IDLE_MS);
      return true;
    });
  }, []);

  useEffect(() => {
    revealControls();
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [revealControls, channel.id]);

  // Take over the whole display while watching and hand it back afterwards.
  useEffect(() => {
    void setImmersiveMode(true);
    void enterLandscapeTheatre().catch(() => undefined);
    return () => {
      void setImmersiveMode(false);
      void exitLandscapeTheatre();
    };
  }, []);

  useEffect(() => {
    registerOverlayClose(close);
    return () => registerOverlayClose(null);
  }, [close]);

  const togglePlayback = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    triggerHaptic("medium");
    if (video.paused) video.play().catch(() => undefined);
    else video.pause();
    revealControls();
  }, [revealControls]);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    triggerHaptic("selection");
    video.muted = !video.muted;
    revealControls();
  }, [revealControls]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      else if (event.key === "ArrowLeft" && onPrevious) onPrevious();
      else if (event.key === "ArrowRight" && onNext) onNext();
      else if (event.key === " " && !isExternal) {
        event.preventDefault();
        togglePlayback();
      } else if (event.key.toLowerCase() === "m" && !isExternal) toggleMute();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, isExternal, onNext, onPrevious, toggleMute, togglePlayback]);

  // Favorite state follows the channel being watched.
  useEffect(() => {
    let active = true;
    setIsFavorite(false);
    void loadLiveFavorites().then((result) => {
      if (!active) return;
      if (result.status === "ready") {
        setIsFavorite(result.items.some((item) => item.channelId === channel.id));
      }
    });
    return () => {
      active = false;
    };
  }, [channel.id]);

  const toggleFavorite = async () => {
    if (isFavoriteLoading) return;
    setIsFavoriteLoading(true);
    triggerHaptic("selection");
    try {
      if (isFavorite) {
        await removeFromLiveFavorites(channel.id);
        setIsFavorite(false);
      } else {
        await addToLiveFavorites({
          channelId: channel.id,
          channelName: channel.name,
          channelLogo: channel.logo,
          channelUrl: channel.url,
          channelCategories: channel.categories,
          channelCountry: channel.country,
        });
        setIsFavorite(true);
      }
    } catch {
      // Saving is best-effort; the button simply keeps its previous state.
    } finally {
      setIsFavoriteLoading(false);
    }
  };

  useEffect(() => {
    if (isExternal) return;
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    let hls: import("hls.js").default | null = null;
    setStatus("loading");
    setPaused(false);
    setBuffering(false);

    const fail = () => {
      if (!cancelled) setStatus("error");
    };
    const startTimer = window.setTimeout(fail, START_TIMEOUT_MS);

    const onPlaying = () => {
      window.clearTimeout(startTimer);
      if (cancelled) return;
      setStatus("ready");
      setPaused(false);
      setBuffering(false);
    };
    const onPlay = () => setPaused(false);
    const onPause = () => setPaused(true);
    const onWaiting = () => setBuffering(true);
    const onStalled = () => {
      // If stalled for too long, try to recover
      setBuffering(true);
      video.play().catch(() => undefined);
    };
    const onVolume = () => setMuted(video.muted || video.volume === 0);
    const onVideoError = () => fail();
    video.addEventListener("playing", onPlaying);
    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    video.addEventListener("waiting", onWaiting);
    video.addEventListener("stalled", onStalled);
    video.addEventListener("volumechange", onVolume);
    video.addEventListener("error", onVideoError);
    onVolume();

    const tryPlay = () => {
      video.play().catch(() => {
        // Autoplay was refused: show the stream as ready, paused, with a big play button.
        window.clearTimeout(startTimer);
        if (cancelled) return;
        setStatus("ready");
        setPaused(true);
      });
    };

    void (async () => {
      const { default: Hls } = await import("hls.js");
      if (cancelled) return;

      if (Hls.isSupported()) {
        let networkRetries = 0;
        let mediaRecovered = false;
        hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          maxBufferLength: 60,
          maxMaxBufferLength: 120,
          maxBufferSize: 60 * 1000 * 1000,
          maxBufferHole: 0.5,
          highBufferWatchdogPeriod: 3,
          nudgeOffset: 0.1,
          nudgeMaxRetry: 3,
          maxFragLookUpTolerance: 0.25,
          liveSyncDurationCount: 3,
          liveMaxLatencyDurationCount: 10,
        });
        hls.on(Hls.Events.MANIFEST_PARSED, tryPlay);
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal || !hls) return;
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 3) {
            networkRetries += 1;
            hls.startLoad();
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !mediaRecovered) {
            mediaRecovered = true;
            hls.recoverMediaError();
          } else {
            fail();
          }
        });
        hls.loadSource(channel.url);
        hls.attachMedia(video);
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = channel.url;
        tryPlay();
      } else {
        fail();
      }
    })().catch(fail);

    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("stalled", onStalled);
      video.removeEventListener("volumechange", onVolume);
      video.removeEventListener("error", onVideoError);
      hls?.destroy();
      video.removeAttribute("src");
      video.load();
    };
  }, [channel.url, isExternal, attempt]);

  const meta = [
    channel.categories[0],
    channel.country ? countryName(channel.country) : null,
    channel.quality ?? null,
  ].filter(Boolean);

  const showTransport = !isExternal && status !== "error";

  return (
    <div
      className="force-dark fixed inset-0 z-[70] bg-black text-white"
      role="dialog"
      aria-modal="true"
      aria-label={`${channel.name} live player`}
      onPointerMove={revealControls}
    >
      {/* Stage: the picture fills the screen and a tap shows or hides the chrome. */}
      <div className="absolute inset-0 bg-black" onPointerDown={toggleControls}>
        {!isExternal && (
          <video
            ref={videoRef}
            className="size-full bg-black object-contain"
            autoPlay
            playsInline
            aria-label={`${channel.name} live stream`}
          />
        )}
      </div>

      {/* Tuning / buffering */}
      {!isExternal && status === "loading" && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-black">
          <ChannelLogo
            logo={channel.logo}
            className="size-20 rounded-2xl p-3 shadow-2xl"
            iconClassName="size-8"
          />
          <div className="flex items-center gap-2 text-sm font-medium text-white/80">
            <div className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            Tuning in…
          </div>
        </div>
      )}
      {!isExternal && status === "ready" && buffering && !paused && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <div className="size-12 animate-spin rounded-full border-[3px] border-white/30 border-t-primary" />
        </div>
      )}

      {/* Floating top bar */}
      <header
        className={`pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-3 bg-gradient-to-b from-black/90 via-black/45 to-transparent pb-10 pl-[max(0.75rem,var(--safe-left))] pr-[max(0.75rem,var(--safe-right))] pt-[max(0.6rem,var(--safe-top))] transition-opacity duration-300 ease-out ${
          chromeVisible ? "opacity-100" : "opacity-0"
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button
            type="button"
            onClick={() => {
              triggerHaptic("light");
              close();
            }}
            className={`${chromeInteractive} ${glass} flex size-10 shrink-0 items-center justify-center rounded-full`}
            aria-label="Close player"
          >
            <ChevronDown className="size-5" />
          </button>
          <ChannelLogo
            logo={channel.logo}
            className="size-10 rounded-xl p-1.5 shadow-md"
            iconClassName="size-5"
          />
          <div className="min-w-0">
            <h2 className="truncate font-display text-sm font-bold sm:text-base">{channel.name}</h2>
            <p className="flex min-w-0 items-center gap-2 text-[11px] font-semibold text-white/70">
              <span className="flex shrink-0 items-center gap-1.5 rounded-md bg-primary px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-primary-foreground">
                <span className="size-1.5 animate-pulse rounded-full bg-white" />
                Live
              </span>
              <span className="truncate">{meta.join(" · ")}</span>
            </p>
          </div>
        </div>

        <div className={`${chromeInteractive} flex shrink-0 items-center gap-2`}>
          <button
            type="button"
            onClick={toggleFavorite}
            disabled={isFavoriteLoading}
            className={`${glass} flex size-10 items-center justify-center rounded-full`}
            aria-label={isFavorite ? "Remove from favorites" : "Add to favorites"}
            aria-pressed={isFavorite}
          >
            {isFavorite ? (
              <BookmarkCheck className="size-[18px] text-primary" strokeWidth={2.5} />
            ) : (
              <Bookmark className="size-[18px]" strokeWidth={2} />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("light");
              void openExternal(channel.url);
            }}
            className={`${glass} flex size-10 items-center justify-center rounded-full`}
            aria-label="Open stream in browser"
          >
            <ExternalLink className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("light");
              close();
            }}
            className={`${glass} hidden size-10 items-center justify-center rounded-full sm:flex`}
            aria-label="Close"
          >
            <X className="size-[18px]" />
          </button>
        </div>
      </header>

      {/* Centre transport: channel zapping around a big play / pause */}
      {showTransport && (
        <div
          className={`pointer-events-none absolute inset-0 z-20 flex items-center justify-center gap-8 transition-opacity duration-300 ease-out sm:gap-12 ${
            chromeVisible && status === "ready" ? "opacity-100" : "opacity-0"
          }`}
        >
          <button
            type="button"
            onClick={() => {
              triggerHaptic("selection");
              onPrevious?.();
            }}
            disabled={!onPrevious}
            className={`${chromeInteractive} ${glass} flex size-12 items-center justify-center rounded-full disabled:opacity-30`}
            aria-label="Previous channel"
          >
            <SkipBack className="size-5 fill-current" />
          </button>
          <button
            type="button"
            onClick={togglePlayback}
            className={`${chromeInteractive} flex size-[72px] items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_12px_32px_-8px_var(--primary)] transition active:scale-90`}
            aria-label={paused ? "Play" : "Pause"}
          >
            {paused ? (
              <Play className="size-8 translate-x-0.5 fill-current" />
            ) : (
              <Pause className="size-8 fill-current" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("selection");
              onNext?.();
            }}
            disabled={!onNext}
            className={`${chromeInteractive} ${glass} flex size-12 items-center justify-center rounded-full disabled:opacity-30`}
            aria-label="Next channel"
          >
            <SkipForward className="size-5 fill-current" />
          </button>
        </div>
      )}

      {/* Open-in-browser channels (YouTube, Twitch…) */}
      {isExternal && (
        <div className="absolute inset-0 z-10 flex items-center justify-center p-5">
          <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-surface p-6 text-center shadow-2xl">
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <ExternalLink className="size-7" />
            </div>
            <h3 className="mt-4 font-display text-lg font-bold text-foreground">
              Continue in browser
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              This channel streams from another site and can’t play inside STREAM+.
            </p>
            <button
              type="button"
              onClick={() => void openExternal(channel.url)}
              className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 active:scale-[0.98]"
            >
              <ExternalLink className="size-4" />
              Open live channel
            </button>
          </div>
        </div>
      )}

      {/* Channel isn't responding */}
      {!isExternal && status === "error" && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/85 p-5">
          <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-surface p-6 text-center shadow-2xl">
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <TriangleAlert className="size-7" />
            </div>
            <h3 className="mt-4 font-display text-lg font-bold text-foreground">
              This channel isn’t responding
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              Free live channels go offline or block in-app playback from time to time. Try again,
              or switch to another channel.
            </p>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("light");
                  setAttempt((value) => value + 1);
                }}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground active:scale-[0.98]"
              >
                <RotateCw className="size-4" />
                Try again
              </button>
              {onNext && (
                <button
                  type="button"
                  aria-label="Next channel"
                  onClick={() => {
                    triggerHaptic("selection");
                    onNext();
                  }}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 text-sm font-semibold text-foreground active:scale-[0.98]"
                >
                  <SkipForward className="size-4" />
                  <span className="whitespace-nowrap">Next</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating bottom bar */}
      {!isExternal && status !== "error" && (
        <footer
          className={`pointer-events-none absolute inset-x-0 bottom-0 z-30 flex items-end justify-end bg-gradient-to-t from-black/90 via-black/45 to-transparent pb-[max(0.75rem,var(--safe-bottom))] pl-[max(0.75rem,var(--safe-left))] pr-[max(0.75rem,var(--safe-right))] pt-10 transition-opacity duration-300 ease-out ${
            chromeVisible ? "opacity-100" : "opacity-0"
          }`}
        >
          <button
            type="button"
            onClick={toggleMute}
            className={`${chromeInteractive} ${glass} flex size-10 items-center justify-center rounded-full`}
            aria-label={muted ? "Unmute" : "Mute"}
            aria-pressed={muted}
          >
            {muted ? <VolumeX className="size-[18px]" /> : <Volume2 className="size-[18px]" />}
          </button>
        </footer>
      )}
    </div>
  );
}
