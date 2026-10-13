import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ExternalLink,
  Layers,
  ListVideo,
  Play,
  RotateCcw,
  Server,
  Share2,
  SkipForward,
  X,
} from "lucide-react";
import { WatchlistIcon } from "./WatchlistIcon";
import { triggerHaptic } from "../lib/haptics";
import { openExternal } from "../lib/external-link";
import { setImmersiveMode } from "../lib/immersive";
import { registerOverlayClose } from "../lib/overlay";
import { recordWatch } from "../lib/library";
import { EmbeddedPlayerFrame } from "./EmbeddedPlayerFrame";
import {
  buildCommunityEmbedUrl,
  communityEmbedServers,
  COMMUNITY_SERVER_REGISTRY_URL,
} from "../lib/community-servers";
import {
  enterLandscapeTheatre,
  exitLandscapeTheatre,
  isLandscapeViewport,
} from "../lib/screen-orientation";

export type StreamEpisode = {
  episode_number: number;
  name: string;
  overview?: string;
  still_path?: string | null;
  air_date?: string | null;
};

export type StreamServer = {
  key: string;
  name: string;
  tag: string;
  url: string;
  referrerPolicy?: ReferrerPolicy;
};

const PRIMARY_SERVER_KEY = "vidstuck";
const PRIMARY_SERVER_FALLBACK_KEY = "vidsrc";
const VIMEUS_VIEW_KEY = "H1VQYVjeGACaQh3P-NccKYLi0h1QNb2gWjgzWrc-tl0";

// Generous idle window: users need a beat to notice a dead server and reach the
// picker before the chrome fades out from under them.
const CONTROLS_IDLE_MS = 8000;
// Watchdog for providers that never resolve and never fire onError.
// Increased from 15s to 25s to accommodate slower embed servers and iOS,
// where iframe video can take longer to initialize and may buffer before
// reporting a successful load.
const LOAD_WATCHDOG_MS = 25000;

type StreamPlayerModalProps = {
  id: string | number;
  title: string;
  mediaType: "movie" | "tv";
  backdrop?: string | null | undefined;
  season?: number;
  episode?: number;
  totalEpisodes?: number;
  episodesList?: StreamEpisode[];
  onSelectEpisode?: (epNumber: number) => void;
  close: () => void;
  isSaved?: boolean;
  onToggleWatchlist?: () => void;
};

export function StreamPlayerModal({
  id,
  title,
  mediaType,
  season = 1,
  episode = 1,
  totalEpisodes = 1,
  episodesList = [],
  backdrop,
  onSelectEpisode,
  close,
  isSaved,
  onToggleWatchlist,
}: StreamPlayerModalProps) {
  const [currentEpisode, setCurrentEpisode] = useState(episode);
  const [activeServerKey, setActiveServerKey] = useState(PRIMARY_SERVER_KEY);
  const [isIframeLoading, setIsIframeLoading] = useState(true);
  const [showEpisodesDrawer, setShowEpisodesDrawer] = useState(false);
  const [isServerMenuOpen, setIsServerMenuOpen] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [initialProgress, setInitialProgress] = useState(0);
  // Bumped to re-key the iframe so re-picking the same server actually retries.
  const [playerNonce, setPlayerNonce] = useState(0);
  const [isLandscape, setIsLandscape] = useState(isLandscapeViewport);
  const [isServerButtonHidden, setIsServerButtonHidden] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const playerRef = useRef<HTMLDivElement>(null);
  const loadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const iframeLoadedRef = useRef(false);
  const progressRef = useRef(0);
  const historyEntry = useMemo(
    () => ({
      mediaId: String(id),
      mediaType,
      title,
      posterPath: backdrop?.replace(/^https:\/\/image\.tmdb\.org\/t\/p\/[^/]+/, "") ?? null,
    }),
    [backdrop, id, mediaType, title],
  );

  // Take over the whole display while playing, and hand the system bars back
  // on unmount (close button, hardware back, or route change).
  useEffect(() => {
    void setImmersiveMode(true);
    return () => {
      void setImmersiveMode(false);
    };
  }, []);

  // Lock to a landscape theatre on open and hand the device back on close.
  useEffect(() => {
    void enterLandscapeTheatre().catch(() => undefined);

    const syncOrientation = () => setIsLandscape(isLandscapeViewport());
    window.addEventListener("resize", syncOrientation);
    window.addEventListener("orientationchange", syncOrientation);
    // A native rotation resizes the webview asynchronously, so re-check once
    // the layout has had time to settle.
    const settleFast = setTimeout(syncOrientation, 400);
    const settleSlow = setTimeout(syncOrientation, 1000);

    return () => {
      clearTimeout(settleFast);
      clearTimeout(settleSlow);
      window.removeEventListener("resize", syncOrientation);
      window.removeEventListener("orientationchange", syncOrientation);
      void exitLandscapeTheatre();
    };
  }, []);

  // Stay pinned while an embed is still resolving or has failed — the loading and
  // error copy both tell the user to pick another server, so the chrome hosting
  // that button must not auto-hide underneath it.
  const chromeVisible =
    controlsVisible || isServerMenuOpen || showEpisodesDrawer || isIframeLoading || loadFailed;

  // opacity-0 does not stop hit-testing, so the auto-hidden bars would keep
  // swallowing taps on controls the user cannot see. Gate the interactive
  // children on the same flag that drives the fade.
  const chromeInteractive = chromeVisible ? "pointer-events-auto" : "pointer-events-none";

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => setControlsVisible(false), CONTROLS_IDLE_MS);
  }, []);

  useEffect(() => {
    revealControls();
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [revealControls]);

  const toggleControls = useCallback(() => {
    setControlsVisible((visible) => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      if (visible) return false;
      hideTimerRef.current = setTimeout(() => setControlsVisible(false), CONTROLS_IDLE_MS);
      return true;
    });
  }, []);

  useEffect(() => {
    setCurrentEpisode(episode);
  }, [episode]);

  useEffect(() => {
    registerOverlayClose(close);
    return () => registerOverlayClose(null);
  }, [close]);

  // Load initial progress from history for resume capability
  useEffect(() => {
    const loadProgress = async () => {
      try {
        const { loadHistory } = await import("../lib/library");
        const history = await loadHistory();
        const entry = history.find(
          (h) =>
            h.mediaId === String(id) &&
            h.mediaType === mediaType &&
            (mediaType !== "tv" || (h.progress && h.progress > 0)),
        );
        if (entry?.progress && entry.progress > 10) {
          setInitialProgress(entry.progress);
        }
      } catch {
        // Ignore errors
      }
    };
    loadProgress();
  }, [id, mediaType]);

  // iframes frequently don't fire onLoad reliably, so clear the spinner on a
  // watchdog. If the embed never reported a load by then, treat the server as
  // dead: pin the chrome and surface the picker instead of hiding the only
  // control that can recover playback.
  useEffect(() => {
    setIsIframeLoading(true);
    setLoadFailed(false);
    iframeLoadedRef.current = false;

    if (loadTimerRef.current) clearTimeout(loadTimerRef.current);
    loadTimerRef.current = setTimeout(() => {
      setIsIframeLoading(false);
      if (iframeLoadedRef.current) return;
      setLoadFailed(true);
      setIsServerMenuOpen(true);
    }, LOAD_WATCHDOG_MS);

    return () => {
      if (loadTimerRef.current) clearTimeout(loadTimerRef.current);
    };
  }, [activeServerKey, currentEpisode, playerNonce]);

  // Record into watch history (best-effort, posterPath must be null not a full URL)
  useEffect(() => {
    if (!id || !title) return;
    void recordWatch(historyEntry, progressRef.current);
  }, [historyEntry, id, title]);

  useEffect(() => {
    const saveAndClose = () => {
      void recordWatch(historyEntry, progressRef.current);
      close();
    };
    window.addEventListener("streamplus:profile-switching", saveAndClose);
    return () => window.removeEventListener("streamplus:profile-switching", saveAndClose);
  }, [close, historyEntry]);

  const episodeMediaPath = (ep = currentEpisode) =>
    mediaType === "tv" ? `tv/${id}/${season}/${ep}` : `movie/${id}`;

  const buildVidoutUrl = (ep = currentEpisode) => {
    if (mediaType === "tv") return `https://vidout.pages.dev/tv/${id}/S${season}/E${ep}`;
    return `https://vidout.pages.dev/movie/${id}`;
  };

  const buildBingrUrl = (ep = currentEpisode) =>
    mediaType === "tv"
      ? `https://bingr.one/watch/tv/${id}/${season}/${ep}`
      : `https://bingr.one/watch/movie/${id}`;

  const buildBingrAnimeUrl = (ep = currentEpisode) => `https://bingr.one/watch/anime/${id}/${ep}`;

  const buildMultiEmbedUrl = (ep = currentEpisode) => {
    if (mediaType === "tv")
      return `https://multiembed.mov/?video_id=${id}&tmdb=1&s=${season}&e=${ep}`;
    return `https://multiembed.mov/?video_id=${id}&tmdb=1`;
  };

  const buildVimeusUrl = (ep = currentEpisode) => {
    const base =
      mediaType === "tv"
        ? `https://vimeus.com/e/serie?tmdb=${id}&se=${season}&ep=${ep}`
        : `https://vimeus.com/e/movie?tmdb=${id}`;
    const params = new URLSearchParams({
      view_key: VIMEUS_VIEW_KEY,
      title: "Stream",
      loader: "v3",
      font: "v2",
      playUI: "v3",
      epanel: "v3",
      splash: "v3",
      autoplay: "1",
    });
    return `${base}&${params.toString()}`;
  };

  const buildVidboltUrl = (ep = currentEpisode) => {
    const path = mediaType === "tv" ? `/tv/${id}/S${season}/E${ep}` : `/movie/${id}`;
    return `https://vidbolt.xyz${path}`;
  };

  const buildFilmuUrl = (ep = currentEpisode) =>
    mediaType === "tv"
      ? `https://embed.filmu.in/tv/${id}/${season}/${ep}`
      : `https://embed.filmu.in/movie/${id}`;

  const buildZxcstreamUrl = (ep = currentEpisode) => {
    const path = mediaType === "tv" ? `/player/tv/${id}/${season}/${ep}` : `/player/movie/${id}`;
    return `https://zxcstream.xyz${path}?dubLang=en`;
  };

  const buildVidstuckUrl = (ep = currentEpisode, startTime?: number) => {
    const base =
      mediaType === "tv"
        ? `https://vidstuck.xyz/embed/tv/${id}/${season}/${ep}`
        : `https://vidstuck.xyz/embed/movie/${id}`;

    const params = new URLSearchParams({
      color: "e50914",
      branding: "Stream",
      subtitle: "english",
      overlay: "true",
    });

    if (mediaType === "tv") {
      params.set("nextEpisode", "true");
      params.set("episodeSelector", "true");
      params.set("autoplayNextEpisode", "true");
    }

    if (startTime && startTime > 0) {
      params.set("progress", String(Math.floor(startTime)));
    }

    return `${base}?${params.toString()}`;
  };

  const buildVidukiUrl = (ep = currentEpisode) =>
    mediaType === "tv"
      ? `https://viduki.net/1/tv/${id}/${season}/${ep}?color=e50914`
      : `https://viduki.net/1/movie/${id}?color=e50914`;

  const buildVidukiApi3Url = (ep = currentEpisode) =>
    mediaType === "tv"
      ? `https://viduki.net/3/tv/${id}/${season}/${ep}?color=e50914`
      : `https://viduki.net/3/movie/${id}?color=e50914`;

  const servers: [StreamServer, ...StreamServer[]] = [
    {
      key: "vidstuck",
      name: "VIDSTUCK",
      tag: "HD",
      url: buildVidstuckUrl(currentEpisode, initialProgress),
    },
    { key: "vidsrc", name: "VidOut", tag: "HD", url: buildVidoutUrl() },
    {
      key: "bingr",
      name: "Bingr",
      tag: "HD",
      url: buildBingrUrl(),
    },
    {
      key: "bingr-anime",
      name: "Bingr Anime",
      tag: "ANIME",
      url: buildBingrAnimeUrl(),
    },
    {
      key: communityEmbedServers[0].key,
      name: communityEmbedServers[0].name,
      tag: communityEmbedServers[0].tag,
      url: buildCommunityEmbedUrl(communityEmbedServers[0], mediaType, id, season, currentEpisode),
      referrerPolicy: "origin",
    },
    { key: "viduki-api-1", name: "Viduki API 1", tag: "HD", url: buildVidukiUrl() },
    { key: "viduki-api-3", name: "Viduki API 3", tag: "HD", url: buildVidukiApi3Url() },
    { key: "stream-plus-3", name: "VidBolt", tag: "HD", url: buildVidboltUrl() },
    { key: "filmu", name: "Filmu", tag: "HD", url: buildFilmuUrl() },
    { key: "zxcstream", name: "ZXCStream", tag: "MULTI-LANG", url: buildZxcstreamUrl() },
    { key: "multiembed", name: "Multi Embed", tag: "HD", url: buildMultiEmbedUrl() },
    { key: "vimeus", name: "Vimeus", tag: "SPANISH", url: buildVimeusUrl(), referrerPolicy: "origin" },
  ];

  const activeServer = servers.find((s) => s.key === activeServerKey) ?? servers[0];

  // Viduki API 1 can exhaust its backend cascade without firing iframe
  // onError. Its documented event is the reliable signal to move to API 3.
  useEffect(() => {
    const handleVidukiMessage = (event: MessageEvent) => {
      if (event.origin !== "https://viduki.net") return;
      const payload = event.data;
      if (!payload || payload.type !== "viduki:all-servers-failed") return;
      if (activeServerKey !== "viduki-api-1") return;

      const media = payload.media;
      const sameMedia =
        media &&
        String(media.tmdbid) === String(id) &&
        media.type === mediaType &&
        (mediaType !== "tv" ||
          (String(media.season) === String(season) &&
            String(media.episode) === String(currentEpisode)));
      if (!sameMedia) return;

      triggerHaptic("light");
      iframeLoadedRef.current = false;
      setLoadFailed(false);
      setIsIframeLoading(true);
      setActiveServerKey("viduki-api-3");
      setPlayerNonce((nonce) => nonce + 1);
      setIsServerMenuOpen(false);
    };

    window.addEventListener("message", handleVidukiMessage);
    return () => window.removeEventListener("message", handleVidukiMessage);
  }, [activeServerKey, currentEpisode, id, mediaType, season]);

  // Keep Viduki's richer progress payload available for the continue watching layer.
  useEffect(() => {
    const handleVidukiProgress = (event: MessageEvent) => {
      if (event.origin !== "https://viduki.net") return;
      if (event.data?.type !== "MEDIA_DATA" || !event.data.data) return;
      try {
        window.localStorage.setItem("vidukinet-Progress", JSON.stringify(event.data.data));
        const rawProgress =
          event.data.data.progress ?? event.data.data.currentTime ?? event.data.data.position;
        if (typeof rawProgress === "number" && Number.isFinite(rawProgress)) {
          progressRef.current = rawProgress;
          void recordWatch(historyEntry, rawProgress);
        }
      } catch {
        // Storage can be unavailable in private browsing or restricted webviews.
      }
    };

    window.addEventListener("message", handleVidukiProgress);
    return () => window.removeEventListener("message", handleVidukiProgress);
  }, [historyEntry]);

  // VidStuck progress events for continue watching resume.
  // Vidstuck sends playback info via postMessage as a JSON string.
  // Payload fields: id, type (movie/tv/anime), progress (%), timestamp (seconds),
  // duration (seconds), season, episode.
  useEffect(() => {
    const handleVidstuckProgress = (event: MessageEvent) => {
      if (event.origin !== "https://vidstuck.xyz") return;

      let payload: any = event.data;

      // Documentation: event.data is a JSON string that must be parsed.
      if (typeof payload === "string") {
        try {
          payload = JSON.parse(payload);
        } catch {
          return;
        }
      }

      if (!payload) return;

      // New documented format uses `timestamp` for current position in seconds.
      // Fall back to older field names for backward compatibility.
      const rawProgress =
        payload.timestamp ?? payload.currentTime ?? payload.position ?? payload.time;

      if (typeof rawProgress === "number" && Number.isFinite(rawProgress)) {
        progressRef.current = rawProgress;
        void recordWatch(historyEntry, rawProgress);
      }
    };

    window.addEventListener("message", handleVidstuckProgress);
    return () => window.removeEventListener("message", handleVidstuckProgress);
  }, [historyEntry]);

  // Seek to saved progress in VidStuck after iframe loads (fallback if URL param doesn't work)
  useEffect(() => {
    if (activeServerKey !== "vidstuck" || !initialProgress || initialProgress <= 10) return;
    if (!iframeRef.current) return;

    const seekToProgress = () => {
      try {
        iframeRef.current?.contentWindow?.postMessage(
          { type: "seek", time: initialProgress },
          "https://vidstuck.xyz",
        );
      } catch {
        // Ignore cross-origin errors
      }
    };

    // Try seeking after a short delay to ensure player is ready
    const timer = setTimeout(seekToProgress, 2000);
    return () => clearTimeout(timer);
  }, [activeServerKey, initialProgress, historyEntry]);

  const handlePlayerLoadError = () => {
    iframeLoadedRef.current = false;
    setLoadFailed(true);
    setIsIframeLoading(false);
    // Open the picker straight away so recovery is a single tap. We no longer
    // auto-fallback to another server: on iOS Safari the iframe error event can
    // fire spuriously mid-buffer, and silently swapping the source made videos
    // restart from the beginning instead of resuming.
    setIsServerMenuOpen(true);
  };

  const retryActiveServer = () => {
    triggerHaptic("light");
    iframeLoadedRef.current = false;
    setLoadFailed(false);
    setIsIframeLoading(true);
    setPlayerNonce((nonce) => nonce + 1);
  };

  const handleNextEpisode = () => {
    triggerHaptic("medium");
    const nextEp = currentEpisode + 1;
    setCurrentEpisode(nextEp);
    onSelectEpisode?.(nextEp);
    setIsIframeLoading(true);
  };

  const handleShare = async () => {
    triggerHaptic("light");
    if (navigator.share) {
      try {
        await navigator.share({
          title,
          text: `Streaming ${title} on STREAM+`,
          url: window.location.href,
        });
      } catch {
        // Ignored
      }
    }
  };

  return (
    <div
      className="force-dark fixed inset-0 z-[70] bg-black"
      role="dialog"
      aria-modal="true"
      aria-label={`${title} player`}
    >
      {/* Player Container — always a full-bleed theatre */}
      <div
        ref={playerRef}
        className="stream-player-shell absolute inset-0 flex flex-col overflow-hidden bg-black"
        onDoubleClick={() => {
          setIsServerButtonHidden((hidden) => {
            setIsServerMenuOpen(false);
            return !hidden;
          });
        }}
      >
        {!isServerButtonHidden ? (
          <div className="absolute right-[max(0.75rem,var(--safe-right))] top-1/2 z-40 -translate-y-1/2">
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                setIsServerMenuOpen((open) => !open);
              }}
              className={`flex size-11 items-center justify-center rounded-full border border-white/15 shadow-xl backdrop-blur-xl transition hover:bg-white/20 active:scale-95 ${
                isServerMenuOpen ? "bg-primary text-white" : "bg-black/65 text-white"
              }`}
              title="Choose a streaming server"
              aria-label="Choose a streaming server"
              aria-expanded={isServerMenuOpen}
              aria-controls="floating-player-server-menu"
            >
              <Server className="size-4" />
            </button>

            {isServerMenuOpen && (
              <div
                id="floating-player-server-menu"
                className="absolute right-14 top-1/2 max-h-[min(70vh,28rem)] w-56 -translate-y-1/2 overflow-y-auto overscroll-contain rounded-xl border border-foreground/15 bg-surface/98 p-1.5 shadow-2xl backdrop-blur-xl [scrollbar-width:thin]"
              >
                <div className="flex items-center justify-between px-2 py-1.5">
                  <p className="text-[9px] font-black uppercase tracking-wider text-muted-foreground">
                    Choose a server
                  </p>
                  <a
                    href={COMMUNITY_SERVER_REGISTRY_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[9px] font-bold text-primary hover:text-primary/80"
                  >
                    Registry
                  </a>
                </div>
                {servers.map((server) => {
                  const isSelected = server.key === activeServerKey;
                  return (
                    <button
                      key={server.key}
                      type="button"
                      onClick={() => {
                        triggerHaptic("selection");
                        setLoadFailed(false);
                        setActiveServerKey(server.key);
                        setPlayerNonce((nonce) => nonce + 1);
                        setIsIframeLoading(true);
                        setIsServerMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-bold transition ${
                        isSelected
                          ? "bg-primary text-white"
                          : "text-foreground/80 hover:bg-foreground/10 hover:text-foreground"
                      }`}
                    >
                      <span>{server.name}</span>
                      <span
                        className={`text-[9px] ${isSelected ? "text-foreground/80" : "text-foreground/45"}`}
                      >
                        {server.tag}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div
            className="absolute right-0 top-1/2 z-40 size-16 -translate-y-1/2"
            title="Double-click to show server controls"
            aria-label="Double-click to show server controls"
          />
        )}

        {/* Top Control Bar — floating chrome that auto-hides over the video */}
        <header
          className={`hidden stream-player-chrome pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 bg-gradient-to-b from-black/90 via-black/45 to-transparent px-3 pb-7 pt-[max(0.55rem,var(--safe-top))] pl-[max(0.75rem,var(--safe-left))] pr-[max(0.75rem,var(--safe-right))] transition-opacity duration-300 ease-out ${
            chromeVisible ? "opacity-100" : "opacity-0"
          }`}
          style={{ display: "none" }}
        >
          {/* Back / Minimize */}
          {/* This row is flex-1, so keeping it interactive would make it swallow
              every tap across the top bar and block the embed's own UI. The row
              stays transparent to input and only the close button opts back in. */}
          <div className="pointer-events-none flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                close();
              }}
              className={`${chromeInteractive} pointer-events-auto flex size-9 items-center justify-center rounded-full bg-foreground/[0.08] text-foreground transition hover:bg-foreground/15 active:scale-90`}
              aria-label="Close player"
            >
              <ChevronDown className="size-5" />
            </button>

            <div className="min-w-0 flex-1 pr-1">
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1 rounded-md bg-primary/20 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-primary">
                  <Server className="size-2.5" />
                  {activeServer.name} {activeServer.tag}
                </span>
              </div>
              <h2 className="font-display truncate text-xs font-bold text-foreground sm:text-sm">
                {title}
                {mediaType === "tv" && (
                  <span className="ml-1.5 text-muted-foreground font-normal">
                    (S{season}:E{currentEpisode})
                  </span>
                )}
              </h2>
            </div>
          </div>

          {/* Right action icons */}
          <div className={`${chromeInteractive} flex shrink-0 items-center gap-1`}>
            {/* Watchlist toggle */}
            {onToggleWatchlist && (
              <button
                type="button"
                onClick={onToggleWatchlist}
                className="flex size-8 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground hover:bg-foreground/10 active:scale-90"
                title={isSaved ? "Saved in My List" : "Add to My List"}
              >
                {isSaved ? (
                  <Check className="size-3.5 text-primary" />
                ) : (
                  <WatchlistIcon className="size-3.5" />
                )}
              </button>
            )}

            {/* Share */}
            <button
              type="button"
              onClick={handleShare}
              className="flex size-8 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground hover:bg-foreground/10 active:scale-90"
              title="Share"
            >
              <Share2 className="size-3.5" />
            </button>

            {/* Server menu */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                setIsServerMenuOpen((open) => !open);
              }}
              className={`flex size-8 items-center justify-center rounded-full transition hover:bg-white/10 active:scale-90 ${
                isServerMenuOpen ? "bg-primary text-white" : "bg-foreground/[0.06] text-foreground"
              }`}
              title="Choose a streaming server"
              aria-expanded={isServerMenuOpen}
              aria-controls="player-server-menu"
            >
              <Server className="size-3.5" />
            </button>

            {/* External opener */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                void openExternal(activeServer.url);
              }}
              className="flex size-8 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground hover:bg-foreground/10 active:scale-90"
              title="Open in Browser"
            >
              <ExternalLink className="size-3.5" />
            </button>

            {/* Close */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                close();
              }}
              className="flex size-8 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground hover:bg-foreground/10 active:scale-90"
              aria-label="Close"
            >
              <X className="size-4" />
            </button>
          </div>
          {/* Rendered inside the header so it inherits the header's stacking
              context and can never be occluded by the full-bleed iframe. */}
          {isServerMenuOpen && (
            <div
              id="player-server-menu"
              className="stream-player-chrome pointer-events-auto absolute right-[max(0.75rem,var(--safe-right))] top-[calc(var(--safe-top)+3.5rem)] z-40 w-56 overflow-hidden rounded-xl border border-foreground/15 bg-surface/98 p-1.5 shadow-2xl backdrop-blur-xl"
            >
              <div className="flex items-center justify-between px-2 py-1.5">
                <p className="text-[9px] font-black uppercase tracking-wider text-muted-foreground">
                  Choose a server
                </p>
                <a
                  href={COMMUNITY_SERVER_REGISTRY_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[9px] font-bold text-primary hover:text-primary/80"
                >
                  Registry
                </a>
              </div>
              {servers.map((server) => {
                const isSelected = server.key === activeServerKey;
                return (
                  <button
                    key={server.key}
                    type="button"
                    onClick={() => {
                      triggerHaptic("selection");
                      setLoadFailed(false);
                      setActiveServerKey(server.key);
                      setPlayerNonce((nonce) => nonce + 1);
                      setIsIframeLoading(true);
                      setIsServerMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-bold transition ${
                      isSelected
                        ? "bg-primary text-white"
                        : "text-foreground/80 hover:bg-foreground/10 hover:text-foreground"
                    }`}
                  >
                    <span>{server.name}</span>
                    <span
                      className={`text-[9px] ${isSelected ? "text-foreground/80" : "text-foreground/45"}`}
                    >
                      {server.tag}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </header>

        {/* Video Stage — fills the whole theatre. Tap toggles the chrome. */}
        <div
          className="stream-player-stage absolute inset-0 bg-black"
          onPointerMove={revealControls}
          onPointerDown={() => {
            if (isServerMenuOpen) setIsServerMenuOpen(false);
            toggleControls();
          }}
        >
          <div className="stream-player-video relative size-full">
            {/* Buffering, or a server that never came up — in both cases the recovery
                control stays pinned above this. */}
            {(isIframeLoading || loadFailed) && (
              <div
                className="hidden pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black"
                style={{ display: "none" }}
              >
                {!loadFailed && (
                  <div className="size-10 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                )}
                <p className="text-[11px] font-medium tracking-wide text-foreground/70">
                  {loadFailed
                    ? `${activeServer.name} isn't responding`
                    : `Loading ${activeServer.name}…`}
                </p>
                <p className="text-[10px] text-foreground/40">
                  {loadFailed
                    ? "Pick another server from the menu"
                    : "If nothing loads, choose another server from the menu"}
                </p>
                {loadFailed && (
                  <div className="pointer-events-auto flex items-center gap-2">
                    <button
                      type="button"
                      onClick={retryActiveServer}
                      className="rounded-lg bg-foreground/10 px-3 py-2 text-[10px] font-bold text-foreground hover:bg-foreground/15"
                    >
                      Retry server
                    </button>
                    <button
                      type="button"
                      onClick={() => void openExternal(activeServer.url)}
                      className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-2 text-[10px] font-bold text-white hover:bg-primary/90"
                    >
                      <ExternalLink className="size-3" />
                      Open externally
                    </button>
                  </div>
                )}
              </div>
            )}

            <EmbeddedPlayerFrame
              ref={iframeRef}
              key={`${activeServer.key}-${currentEpisode}-${playerNonce}`}
              src={activeServer.url}
              title={`${title} — ${activeServer.name}`}
              width="100%"
              height="100%"
              onLoad={() => {
                iframeLoadedRef.current = true;
                setIsIframeLoading(false);
              }}
              onError={handlePlayerLoadError}
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              referrerPolicy={activeServer.referrerPolicy}
              className="absolute inset-0 size-full border-0"
              style={{ colorScheme: "normal" }}
            />
          </div>
        </div>

        {/* Bottom controls — floating chrome that auto-hides */}
        <div
          className={`hidden stream-player-chrome pointer-events-none absolute inset-x-0 bottom-0 z-30 flex flex-col gap-2.5 bg-gradient-to-t from-black/90 via-black/45 to-transparent px-3.5 pb-[max(0.75rem,var(--safe-bottom))] pt-7 transition-opacity duration-300 ease-out ${
            chromeVisible ? "opacity-100" : "opacity-0"
          }`}
          style={{ display: "none" }}
        >
          <div className={`${chromeInteractive} flex items-center justify-between gap-2`}>
            <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              <Layers className="size-3 text-primary" /> Playback controls
            </span>

            {/* Quick next episode for TV */}
            {mediaType === "tv" && (
              <div className={`${chromeInteractive} flex items-center gap-1.5`}>
                {episodesList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowEpisodesDrawer(!showEpisodesDrawer)}
                    className="flex items-center gap-1 rounded-lg border border-foreground/10 bg-foreground/[0.06] px-2.5 py-1 text-[10px] font-bold text-foreground transition active:scale-95 hover:bg-foreground/10"
                  >
                    <ListVideo className="size-3 text-primary" />
                    <span>Episodes ({episodesList.length})</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleNextEpisode}
                  className="flex items-center gap-1 rounded-lg bg-primary/20 border border-primary/40 px-2.5 py-1 text-[10px] font-bold text-primary transition active:scale-95 hover:bg-primary/30"
                >
                  <span>Next Ep</span>
                  <SkipForward className="size-3 fill-current" />
                </button>
              </div>
            )}
          </div>

          {/* Helpful stream advice */}
          <p className={`${chromeInteractive} text-[10px] text-muted-foreground`}>
            💡 If playback stalls, open the server menu and choose another available source.
          </p>
        </div>

        {/* Drawer for TV Episodes inside the player */}
        {showEpisodesDrawer && mediaType === "tv" && episodesList.length > 0 && (
          <div
            className="hidden absolute inset-x-0 bottom-0 z-30 max-h-[60%] flex flex-col rounded-t-2xl border-t border-foreground/15 bg-[#0d0f17]/95 p-3.5 backdrop-blur-2xl shadow-2xl animate-in slide-in-from-bottom duration-200"
            style={{ display: "none" }}
          >
            <div className="flex items-center justify-between border-b border-foreground/10 pb-2">
              <h3 className="font-display text-xs font-bold text-foreground">
                Season {season} Episodes
              </h3>
              <button
                type="button"
                onClick={() => setShowEpisodesDrawer(false)}
                className="text-xs font-bold text-primary"
              >
                Close
              </button>
            </div>

            <div className="no-scrollbar mt-2 flex-1 overflow-y-auto space-y-2 [scrollbar-width:none]">
              {episodesList.map((ep) => (
                <div
                  key={ep.episode_number}
                  onClick={() => {
                    triggerHaptic("medium");
                    setCurrentEpisode(ep.episode_number);
                    onSelectEpisode?.(ep.episode_number);
                    setIsIframeLoading(true);
                    setShowEpisodesDrawer(false);
                  }}
                  className={`flex items-center justify-between rounded-xl border p-2 text-left cursor-pointer transition active:scale-98 ${
                    currentEpisode === ep.episode_number
                      ? "border-primary bg-primary/15 text-foreground"
                      : "border-foreground/10 bg-foreground/[0.04] text-foreground/70 hover:bg-foreground/10"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 pr-2">
                    <span className="rounded bg-black/50 px-1.5 py-0.5 text-[9px] font-black text-primary">
                      EP {ep.episode_number}
                    </span>
                    <span className="truncate text-xs font-bold">{ep.name}</span>
                  </div>
                  <Play className="size-3.5 shrink-0 fill-current opacity-70" />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Portrait guard — covers the case where the platform refused the
            orientation lock (desktop web, locked-down webviews). */}
        {!isLandscape && (
          <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-black px-8 text-center">
            <RotateCcw className="size-12 animate-[spin_3s_linear_infinite] text-primary" />
            <div>
              <p className="font-display text-lg font-black text-foreground">Rotate your phone</p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                {title} plays in full-screen landscape.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                close();
              }}
              className="rounded-xl bg-foreground/10 px-5 py-2.5 text-xs font-bold text-foreground transition hover:bg-foreground/20 active:scale-95"
            >
              Go back
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
