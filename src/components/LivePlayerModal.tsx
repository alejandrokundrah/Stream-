import { useCallback, useEffect, useRef, useState } from "react";
import { requireSignIn } from "../lib/auth-gate";
import {
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  ExternalLink,
  Gauge,
  LockKeyhole,
  Maximize,
  Pause,
  Play,
  RadioTower,
  RotateCcw,
  RotateCw,
  Settings,
  SkipBack,
  SkipForward,
  Sun,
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
import { useTranslation } from "../lib/i18n";
import { useCinemaSkin } from "../lib/skin";
import {
  addToLiveFavorites,
  loadLiveFavorites,
  removeFromLiveFavorites,
} from "../lib/library-supabase";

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

function formatPlayerTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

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

function LivePlayerModalInner({ channel, onPrevious, onNext, close }: LivePlayerModalProps) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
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
  const [favoriteError, setFavoriteError] = useState("");
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [quality, setQuality] = useState("Auto");
  const [qualityOptions, setQualityOptions] = useState(["Auto"]);
  const [brightness, setBrightness] = useState(100);
  const [speed, setSpeed] = useState(1);
  const [locked, setLocked] = useState(false);
  const [timeline, setTimeline] = useState({ position: 0, start: 0, end: 0 });
  const hlsRef = useRef<import("hls.js").default | null>(null);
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

  const setPlaybackSpeed = (next: number) => {
    setSpeed(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
    revealControls();
  };

  const selectQuality = (next: string) => {
    setQuality(next);
    setQualityMenuOpen(false);
    const hls = hlsRef.current;
    if (hls) {
      if (next === "Auto") hls.currentLevel = -1;
      else {
        const level = hls.levels.findIndex((item) => `${item.height}p` === next);
        if (level >= 0) hls.currentLevel = level;
      }
    }
    revealControls();
  };

  const enterFullscreen = () => {
    triggerHaptic("selection");
    const request = document.documentElement.requestFullscreen?.();
    void request?.catch(() => undefined);
    revealControls();
  };

  const updateTimeline = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const seekable = video.seekable;
    const last = seekable.length - 1;
    setTimeline({
      position: Number.isFinite(video.currentTime) ? video.currentTime : 0,
      start: last >= 0 ? seekable.start(0) : 0,
      end: last >= 0 ? seekable.end(last) : Number.isFinite(video.duration) ? video.duration : 0,
    });
  }, []);

  const seekBy = (seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    const min = timeline.start;
    const max = timeline.end;
    const next = video.currentTime + seconds;
    video.currentTime = max > min ? Math.min(max, Math.max(min, next)) : next;
    updateTimeline();
    revealControls();
  };

  const seekToProgress = (value: number) => {
    const video = videoRef.current;
    if (!video || timeline.end <= timeline.start) return;
    video.currentTime = timeline.start + (value / 100) * (timeline.end - timeline.start);
    updateTimeline();
  };

  useEffect(() => {
    if (isExternal) return;
    const video = videoRef.current;
    if (!video) return;
    const timer = window.setInterval(updateTimeline, 1000);
    video.addEventListener("timeupdate", updateTimeline);
    video.addEventListener("progress", updateTimeline);
    video.addEventListener("durationchange", updateTimeline);
    return () => {
      window.clearInterval(timer);
      video.removeEventListener("timeupdate", updateTimeline);
      video.removeEventListener("progress", updateTimeline);
      video.removeEventListener("durationchange", updateTimeline);
    };
  }, [isExternal, updateTimeline, channel.url, attempt]);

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
    setFavoriteError("");
    triggerHaptic("selection");
    try {
      if (isFavorite) {
        const removed = await removeFromLiveFavorites(channel.id);
        if (!removed) throw new Error("No active profile is available.");
        setIsFavorite(false);
      } else {
        const added = await addToLiveFavorites({
          channelId: channel.id,
          channelName: channel.name,
          channelLogo: channel.logo,
          channelUrl: channel.url,
          channelCategories: channel.categories,
          channelCountry: channel.country,
        });
        if (!added) throw new Error("No active profile is available.");
        setIsFavorite(true);
      }
    } catch (error) {
      console.error("Could not update live channel favorite:", error);
      setFavoriteError(t("Could not save favorite."));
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
    setTimeline({ position: 0, start: 0, end: 0 });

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
          lowLatencyMode: true,
          capLevelToPlayerSize: true,
          startFragPrefetch: true,
          maxBufferLength: 15,
          maxMaxBufferLength: 45,
          backBufferLength: 30,
          maxBufferSize: 30 * 1000 * 1000,
          maxBufferHole: 0.5,
          highBufferWatchdogPeriod: 2,
          nudgeOffset: 0.1,
          nudgeMaxRetry: 3,
          maxFragLookUpTolerance: 0.25,
          liveSyncDurationCount: 2,
          liveMaxLatencyDurationCount: 6,
          manifestLoadingTimeOut: 10000,
          fragLoadingTimeOut: 15000,
        });
        hlsRef.current = hls;
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          const heights = [...new Set(hls?.levels.map((level) => level.height).filter(Boolean))]
            .sort((a, b) => b - a)
            .map((height) => `${height}p`);
          setQualityOptions(["Auto", ...heights]);
          tryPlay();
        });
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
      hlsRef.current = null;
      setQualityOptions(["Auto"]);
      setQuality("Auto");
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
      aria-label={t("{name} live player", { name: channel.name })}
      onPointerMove={revealControls}
    >
      {/* Stage: the picture fills the screen and a tap shows or hides the chrome. */}
      <div className="absolute inset-0 bg-black" onPointerDown={toggleControls}>
        {!isExternal && (
          <video
            ref={videoRef}
            className="size-full bg-black object-contain"
            style={{ filter: `brightness(${brightness}%)` }}
            autoPlay
            playsInline
            aria-label={t("{name} live stream", { name: channel.name })}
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
            <div
              className={`size-4 animate-spin rounded-full border-2 ${cinema ? "border-white" : "border-primary"} border-t-transparent`}
            />
            {t("Tuning in…")}
          </div>
        </div>
      )}
      {!isExternal && status === "ready" && buffering && !paused && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <div
            className={`size-12 animate-spin rounded-full border-[3px] border-white/30 ${cinema ? "border-t-white" : "border-t-primary"}`}
          />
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
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => {
              triggerHaptic("light");
              close();
            }}
            className={`${chromeInteractive} ${glass} flex size-10 shrink-0 items-center justify-center rounded-full`}
            aria-label={t("Close player")}
          >
            <ChevronLeft className="size-6" />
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
                {t("Live")}
              </span>
              <span className="truncate">{meta.join(" · ")}</span>
            </p>
          </div>
        </div>
        {favoriteError && (
          <p
            role="alert"
            className="pointer-events-auto absolute right-4 top-[max(4.5rem,calc(env(safe-area-inset-top)+4rem))] z-40 rounded-lg bg-black/80 px-3 py-2 text-xs text-red-200"
          >
            {favoriteError}
          </p>
        )}

        <div
          className={`${chromeInteractive} flex shrink-0 items-center gap-2`}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            onClick={toggleFavorite}
            disabled={isFavoriteLoading}
            className={`${glass} flex size-10 items-center justify-center rounded-full`}
            aria-label={isFavorite ? t("Remove from favorites") : t("Add to favorites")}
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
            aria-label={t("Open stream in browser")}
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
            aria-label={t("Close")}
          >
            <X className="size-[18px]" />
          </button>
        </div>
      </header>

      {/* Centre transport: channel zapping around a big play / pause */}
      {showTransport && (
        <div
          className={`pointer-events-none absolute inset-0 z-20 flex items-center justify-center gap-8 transition-opacity duration-300 ease-out sm:gap-20 ${
            chromeVisible && status === "ready" ? "opacity-100" : "opacity-0"
          }`}
        >
          <button
            type="button"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => {
              triggerHaptic("selection");
              onPrevious?.();
            }}
            disabled={!onPrevious}
            className={`${chromeInteractive} ${glass} flex size-12 items-center justify-center rounded-full disabled:opacity-30`}
            aria-label={t("Previous channel")}
          >
            <SkipBack className="size-5 fill-current" />
          </button>
          <button
            type="button"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => {
              triggerHaptic("selection");
              seekBy(-10);
              revealControls();
            }}
            className={`${chromeInteractive} ${glass} flex size-12 items-center justify-center rounded-full`}
            aria-label={t("Rewind 10 seconds")}
          >
            <RotateCcw className="size-5" />
            <span className="absolute text-[9px] font-bold">10</span>
          </button>
          <button
            type="button"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={togglePlayback}
            className={`${chromeInteractive} flex size-[72px] items-center justify-center rounded-full ${cinema ? "bg-white text-black shadow-[0_12px_32px_-8px_rgba(255,255,255,0.35)]" : "bg-primary text-primary-foreground shadow-[0_12px_32px_-8px_var(--primary)]"} transition active:scale-90`}
            aria-label={paused ? t("Play") : t("Pause")}
          >
            {paused ? (
              <Play className="size-8 translate-x-0.5 fill-current" />
            ) : (
              <Pause className="size-8 fill-current" />
            )}
          </button>
          <button
            type="button"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => {
              triggerHaptic("selection");
              seekBy(10);
              revealControls();
            }}
            className={`${chromeInteractive} ${glass} flex size-12 items-center justify-center rounded-full`}
            aria-label={t("Forward 10 seconds")}
          >
            <RotateCw className="size-5" />
            <span className="absolute text-[9px] font-bold">10</span>
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("selection");
              onNext?.();
            }}
            disabled={!onNext}
            className={`${chromeInteractive} ${glass} flex size-12 items-center justify-center rounded-full disabled:opacity-30`}
            aria-label={t("Next channel")}
          >
            <SkipForward className="size-5 fill-current" />
          </button>
        </div>
      )}

      {!isExternal && chromeVisible && status === "ready" && !locked && (
        <div
          className={`${chromeInteractive} absolute left-[max(1rem,var(--safe-left))] top-1/2 z-30 flex -translate-y-1/2 flex-col items-center gap-3 rounded-full bg-black/45 px-2.5 py-3 backdrop-blur-xl`}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <Sun className="size-5" />
          <input
            type="range"
            min="55"
            max="130"
            value={brightness}
            onChange={(event) => setBrightness(Number(event.target.value))}
            className="h-32 w-1 accent-white [writing-mode:vertical-lr] [direction:rtl]"
            aria-label={t("Brightness")}
          />
        </div>
      )}

      {/* Open-in-browser channels (YouTube, Twitch…) */}
      {isExternal && (
        <div className="absolute inset-0 z-10 flex items-center justify-center p-5">
          <div
            className={`w-full max-w-sm ${cinema ? "rounded-[32px] bg-[#121212] p-7" : "rounded-3xl border border-white/10 bg-surface p-6"} text-center shadow-2xl`}
          >
            <div
              className={`mx-auto flex ${cinema ? "size-16 items-center justify-center rounded-full bg-white/10 text-white" : "size-14 items-center justify-center rounded-2xl bg-primary/15 text-primary"}`}
            >
              <ExternalLink className="size-7" />
            </div>
            <h3
              className={`mt-4 font-display ${cinema ? "text-[24px] tracking-tight" : "text-lg"} font-bold text-foreground`}
            >
              {t("Continue in browser")}
            </h3>
            <p
              className={`mt-2 ${cinema ? "text-[15px]" : "text-xs"} leading-relaxed text-muted-foreground`}
            >
              {t("This channel streams from another site and can’t play inside STREAM+.")}
            </p>
            <button
              type="button"
              onClick={() => void openExternal(channel.url)}
              className={`mt-5 inline-flex ${cinema ? "min-h-[56px] w-full items-center justify-center gap-2 rounded-full bg-white px-4 text-[17px] font-bold text-black shadow-none" : "min-h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20"} active:scale-[0.98]`}
            >
              <ExternalLink className="size-4" />
              {t("Open live channel")}
            </button>
          </div>
        </div>
      )}

      {/* Channel isn't responding */}
      {!isExternal && status === "error" && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/85 p-5">
          <div
            className={`w-full max-w-sm ${cinema ? "rounded-[32px] bg-[#121212] p-7" : "rounded-3xl border border-white/10 bg-surface p-6"} text-center shadow-2xl`}
          >
            <div
              className={`mx-auto flex ${cinema ? "size-16 items-center justify-center rounded-full bg-white/10 text-white" : "size-14 items-center justify-center rounded-2xl bg-primary/15 text-primary"}`}
            >
              <TriangleAlert className="size-7" />
            </div>
            <h3
              className={`mt-4 font-display ${cinema ? "text-[24px] tracking-tight" : "text-lg"} font-bold text-foreground`}
            >
              {t("This channel isn’t responding")}
            </h3>
            <p
              className={`mt-2 ${cinema ? "text-[15px]" : "text-xs"} leading-relaxed text-muted-foreground`}
            >
              {t(
                "Free live channels go offline or block in-app playback from time to time. Try again, or switch to another channel.",
              )}
            </p>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("light");
                  setAttempt((value) => value + 1);
                }}
                className={`inline-flex ${cinema ? "min-h-[56px] flex-1 items-center justify-center gap-2 rounded-full bg-white px-4 text-[17px] font-bold text-black" : "min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground"} active:scale-[0.98]`}
              >
                <RotateCw className="size-4" />
                {t("Try again")}
              </button>
              {onNext && (
                <button
                  type="button"
                  aria-label={t("Next channel")}
                  onClick={() => {
                    triggerHaptic("selection");
                    onNext();
                  }}
                  className={`inline-flex ${cinema ? "min-h-[56px] flex-1 items-center justify-center gap-2 rounded-full border-0 bg-white/[0.09] px-4 text-[17px] font-semibold" : "min-h-11 flex-1 items-center justify-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 text-sm font-semibold"} text-foreground active:scale-[0.98]`}
                >
                  <SkipForward className="size-4" />
                  <span className="whitespace-nowrap">{t("Next")}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {qualityMenuOpen && !isExternal && (
        <div
          className={`absolute bottom-[calc(5rem+var(--safe-bottom))] right-[max(1rem,var(--safe-right))] z-40 ${cinema ? "w-36 rounded-[26px] border-0 bg-[#121212]/95 p-2" : "w-32 rounded-2xl border border-white/10 bg-black/75 p-1.5"} shadow-2xl backdrop-blur-xl`}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {qualityOptions.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => selectQuality(option)}
              className={`block w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ${quality === option ? (cinema ? "bg-white text-black" : "bg-primary text-primary-foreground") : "text-white/85 hover:bg-white/10"}`}
            >
              {t(option)}
            </button>
          ))}
        </div>
      )}

      {/* Floating bottom bar */}
      {!isExternal && status !== "error" && (
        <footer
          className={`pointer-events-none absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/95 via-black/55 to-transparent pb-[max(0.75rem,var(--safe-bottom))] pl-[max(1rem,var(--safe-left))] pr-[max(1rem,var(--safe-right))] pt-16 transition-opacity duration-300 ease-out ${
            chromeVisible ? "opacity-100" : "opacity-0"
          }`}
        >
          <div className="flex items-center gap-3 text-sm font-semibold tabular-nums">
            <span className="text-white/90">
              {formatPlayerTime(timeline.position - timeline.start)}
            </span>
            <input
              type="range"
              min="0"
              max="100"
              step="0.1"
              value={
                timeline.end > timeline.start
                  ? Math.min(
                      100,
                      Math.max(
                        0,
                        ((timeline.position - timeline.start) / (timeline.end - timeline.start)) *
                          100,
                      ),
                    )
                  : 100
              }
              onChange={(event) => seekToProgress(Number(event.target.value))}
              className={`live-progress min-w-0 flex-1 ${cinema ? "accent-white" : "accent-primary"}`}
              aria-label={t("Seek live stream")}
            />
            <span className="rounded-md bg-primary px-2 py-1 text-[10px] font-black uppercase tracking-wider text-primary-foreground">
              {timeline.end > timeline.start
                ? formatPlayerTime(timeline.end - timeline.start)
                : t("Live")}
            </span>
          </div>
          <div
            className={`${chromeInteractive} mt-3 flex items-center justify-between gap-3`}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleMute}
                className={`${glass} flex size-10 items-center justify-center rounded-full`}
                aria-label={muted ? t("Unmute") : t("Mute")}
                aria-pressed={muted}
              >
                {muted ? <VolumeX className="size-[18px]" /> : <Volume2 className="size-[18px]" />}
              </button>
              <button
                type="button"
                onClick={() => setPlaybackSpeed(speed === 1 ? 1.5 : 1)}
                className="inline-flex h-10 items-center gap-1.5 rounded-full px-2 text-sm font-semibold text-white"
                aria-label={t("Playback speed")}
              >
                <Gauge className="size-5" /> {speed}x
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setQualityMenuOpen((open) => !open)}
                className={`${glass} flex h-10 items-center gap-2 rounded-full px-3 sm:px-4`}
                aria-label={t("Video quality")}
              >
                <Settings className="size-4" /> {t(quality)}
              </button>
              <button
                type="button"
                onClick={() => setLocked((value) => !value)}
                className={`${glass} flex size-10 items-center justify-center rounded-full`}
                aria-label={locked ? t("Unlock controls") : t("Lock controls")}
                aria-pressed={locked}
              >
                <LockKeyhole className="size-[18px]" />
              </button>
              <button
                type="button"
                onClick={enterFullscreen}
                className={`${glass} flex size-10 items-center justify-center rounded-full`}
                aria-label={t("Fullscreen")}
              >
                <Maximize className="size-[18px]" />
              </button>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}

/** Needs an account: signed-out visitors see the sign-in prompt instead. */
export const LivePlayerModal = requireSignIn(LivePlayerModalInner);
