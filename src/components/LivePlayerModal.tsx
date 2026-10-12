import { useEffect, useRef, useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  RotateCw,
  TriangleAlert,
  Tv,
  X,
} from "lucide-react";
import { countryName, type Channel } from "../lib/live-tv";
import { openExternal } from "../lib/external-link";
import { registerOverlayClose } from "../lib/overlay";
import { triggerHaptic } from "../lib/haptics";
import { addToLiveFavorites, loadLiveFavorites, removeFromLiveFavorites } from "../lib/library";

type LivePlayerModalProps = {
  channel: Channel;
  /** Zap to the previous / next channel in the current list. */
  onPrevious?: (() => void) | undefined;
  onNext?: (() => void) | undefined;
  close: () => void;
};

type Status = "loading" | "playing" | "error";

const START_TIMEOUT_MS = 20_000;

export function LivePlayerModal({ channel, onPrevious, onNext, close }: LivePlayerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [attempt, setAttempt] = useState(0);
  const [isFavorite, setIsFavorite] = useState(false);
  const [isFavoriteLoading, setIsFavoriteLoading] = useState(false);
  const isExternal = channel.kind === "external";

  useEffect(() => {
    registerOverlayClose(close);
    return () => registerOverlayClose(null);
  }, [close]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      else if (event.key === "ArrowLeft" && onPrevious) onPrevious();
      else if (event.key === "ArrowRight" && onNext) onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, onNext, onPrevious]);

  // Load favorite status on mount
  useEffect(() => {
    let active = true;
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
      // Error handled silently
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

    const fail = () => {
      if (!cancelled) setStatus("error");
    };
    const startTimer = window.setTimeout(fail, START_TIMEOUT_MS);
    const onPlaying = () => {
      window.clearTimeout(startTimer);
      if (!cancelled) setStatus("playing");
    };
    const onVideoError = () => fail();
    video.addEventListener("playing", onPlaying);
    video.addEventListener("error", onVideoError);

    const tryPlay = () => {
      // Autoplay can be refused; the native controls then let the viewer press play.
      video.play().catch(() => undefined);
    };

    void (async () => {
      const { default: Hls } = await import("hls.js");
      if (cancelled) return;

      if (Hls.isSupported()) {
        let networkRetries = 0;
        let mediaRecovered = false;
        hls = new Hls({ enableWorker: true, lowLatencyMode: true, maxBufferLength: 30 });
        hls.on(Hls.Events.MANIFEST_PARSED, tryPlay);
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal || !hls) return;
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 2) {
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
      video.removeEventListener("error", onVideoError);
      hls?.destroy();
      video.removeAttribute("src");
      video.load();
    };
  }, [channel.url, isExternal, attempt]);

  const details = [
    channel.categories.join(" · "),
    channel.country ? countryName(channel.country) : null,
    channel.quality ?? null,
  ].filter(Boolean);

  const iconButton =
    "flex size-9 shrink-0 items-center justify-center rounded-full bg-background/80 backdrop-blur-sm border border-border text-foreground transition hover:bg-background active:scale-95";
  const zapButton =
    "flex size-11 shrink-0 items-center justify-center rounded-full bg-background/80 backdrop-blur-sm border border-border text-foreground transition active:scale-90 disabled:opacity-30";

  return (
    <div
      className="force-dark fixed inset-0 z-[70] flex flex-col bg-background"
      role="dialog"
      aria-modal="true"
      aria-label={`${channel.name} live player`}
    >
      <header className="flex shrink-0 items-center gap-2 border-b border-border bg-background/95 backdrop-blur-sm px-3.5 py-2.5 pt-[max(0.65rem,env(safe-area-inset-top))]">
        <button type="button" onClick={close} className={iconButton} aria-label="Close player">
          <ChevronDown className="size-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-sm font-bold text-foreground">
            {channel.name}
          </h2>
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-primary">
            <span className="relative flex size-1.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-75" />
              <span className="relative inline-flex size-1.5 rounded-full bg-primary" />
            </span>
            LIVE
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleFavorite}
            disabled={isFavoriteLoading}
            className={iconButton}
            aria-label={isFavorite ? "Remove from favorites" : "Add to favorites"}
            aria-pressed={isFavorite}
          >
            {isFavorite ? (
              <BookmarkCheck className="size-4.5 text-primary" strokeWidth={2.5} />
            ) : (
              <Bookmark className="size-4.5" strokeWidth={2} />
            )}
          </button>
          <button type="button" onClick={close} className={iconButton} aria-label="Close player">
            <X className="size-4" />
          </button>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1 items-center justify-center bg-muted/50">
        {isExternal ? (
          <div className="flex w-full items-center justify-center p-5">
            <div className="w-full max-w-sm rounded-3xl border border-border bg-surface p-6 text-center shadow-2xl">
              <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <ExternalLink className="size-7" />
              </div>
              <h3 className="mt-4 font-display text-lg font-bold text-foreground">
                Continue in browser
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                This channel streams from another site and can't play inside STREAM+.
              </p>
              <button
                type="button"
                onClick={() => void openExternal(channel.url)}
                className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-lg shadow-primary/20 active:scale-[0.98]"
              >
                <ExternalLink className="size-4" />
                Open live channel
              </button>
            </div>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              className="size-full bg-muted object-contain"
              controls
              autoPlay
              playsInline
              aria-label={`${channel.name} live stream`}
            />
            {status === "loading" && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/60 text-sm font-medium text-white">
                <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                Tuning in…
              </div>
            )}
            {status === "error" && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/85 p-5">
                <div className="w-full max-w-sm rounded-3xl border border-border bg-surface p-6 text-center shadow-2xl">
                  <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                    <TriangleAlert className="size-7" />
                  </div>
                  <h3 className="mt-4 font-display text-lg font-bold text-foreground">
                    This channel isn't responding
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    Free live channels go offline or block in-app playback from time to time. Try
                    again, or switch to another channel.
                  </p>
                  <div className="mt-5 flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic("light");
                        setAttempt((value) => value + 1);
                      }}
                      className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground active:scale-[0.98]"
                    >
                      <RotateCw className="size-4" />
                      Try again
                    </button>
                    <button
                      type="button"
                      onClick={() => void openExternal(channel.url)}
                      className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-background/80 border border-border px-4 text-xs font-bold text-foreground active:scale-[0.98]"
                    >
                      <ExternalLink className="size-4" />
                      Open link
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <footer className="flex shrink-0 items-center gap-3 border-t border-border bg-background/95 backdrop-blur-sm px-3.5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => {
            triggerHaptic("selection");
            onPrevious?.();
          }}
          disabled={!onPrevious}
          className={zapButton}
          aria-label="Previous channel"
        >
          <ChevronLeft className="size-5" />
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/10 p-1.5">
            {channel.logo ? (
              <img src={channel.logo} alt="" className="size-full object-contain" />
            ) : (
              <Tv className="size-5 text-white/40" />
            )}
          </div>
          <p className="min-w-0 truncate text-xs text-muted-foreground">
            {details.join(" · ") || "Live channel"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            triggerHaptic("selection");
            onNext?.();
          }}
          disabled={!onNext}
          className={zapButton}
          aria-label="Next channel"
        >
          <ChevronRight className="size-5" />
        </button>
      </footer>
    </div>
  );
}
