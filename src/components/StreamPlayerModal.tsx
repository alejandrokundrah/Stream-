import { useFrembedDomain } from "../lib/frembed-domain";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { requireSignIn } from "../lib/auth-gate";
import {
  Check,
  ChevronDown,
  ExternalLink,
  Layers,
  ListVideo,
  Play,
  RotateCcw,
  Share2,
  SkipForward,
  X,
} from "lucide-react";
import { WatchlistIcon } from "./WatchlistIcon";
import { useTranslation, type InterfaceLanguage } from "../lib/i18n";
import { triggerHaptic } from "../lib/haptics";
import { useCinemaSkinAnywhere as useCinemaSkin } from "../lib/skin";
import { openExternal } from "../lib/external-link";
import { setImmersiveMode } from "../lib/immersive";
import { registerOverlayClose } from "../lib/overlay";
import { recordWatch } from "../lib/library-supabase";
import { EmbeddedPlayerFrame } from "./EmbeddedPlayerFrame";
import { buildCommunityEmbedUrl, communityEmbedServers } from "../lib/community-servers";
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

function ActivityIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2" />
    </svg>
  );
}

export type StreamServer = {
  key: string;
  name: string;
  tag: string;
  url: string;
  referrerPolicy?: ReferrerPolicy;
  description?: string;
  speed?: string;
};

const PRIMARY_SERVER_KEY = "vidfast-vc";

/** Spanish, Portuguese and French viewers get a server with audio in their language first. */
const PRIMARY_SERVER_BY_LANGUAGE: Partial<Record<InterfaceLanguage, string>> = {
  French: "frembed",
  Spanish: "vimeus",
  Portuguese: "myembed",
};

/**
 * Which servers each interface language may see, in display order. The language's own primary
 * server (see PRIMARY_SERVER_BY_LANGUAGE) is moved to the top afterwards.
 */
const SERVER_KEYS_BY_LANGUAGE: Record<InterfaceLanguage, string[]> = {
  English: [
    "vidfast-vc",
    "bingr",
    "cinesrc",
    "vidcine",
    "autoembed",
    "vidsrc",
    "fmov",
    "vidrift",
    "viduki-api-3", // shown as "Multi-Server"
    "mapple",
    "scape",
    "zxcstream",
    "vidbolt",
    "filmu",
    "vidstuck",
    "vidout",
    "multiembed",
    "vidcore",
    "primesrc",
    "viduki-api-1",
  ],
  Spanish: ["vimeus", "videoapi", "bingr", "zxcstream", "vidbolt", "filmu", "vidstuck", "vidrift"],
  French: ["frembed", "bingr", "zxcstream", "vidbolt", "filmu", "vidstuck", "vidrift"],
  Portuguese: ["myembed", "bingr", "zxcstream", "vidbolt", "filmu", "vidstuck", "vidrift"],
};

const VIMEUS_VIEW_KEY = "H1VQYVjeGACaQh3P-NccKYLi0h1QNb2gWjgzWrc-tl0";

function buildVidFastEmbedUrl({
  id,
  mediaType,
  season,
  episode,
  startAt,
}: {
  id: string | number;
  mediaType: "movie" | "tv";
  season: number;
  episode: number;
  startAt: number;
}): string {
  const mediaId = encodeURIComponent(String(id));
  const path = mediaType === "tv" ? `/tv/${mediaId}/${season}/${episode}` : `/movie/${mediaId}`;
  const url = new URL(path, "https://vidfast.vc");
  url.searchParams.set("autoPlay", "true");
  url.searchParams.set("theme", "E50914");
  url.searchParams.set("fullscreenButton", "true");
  url.searchParams.set("chromecastControls", "true");
  if (mediaType === "tv") {
    url.searchParams.set("nextButton", "true");
    url.searchParams.set("autoNext", "true");
  }
  if (startAt > 10) url.searchParams.set("startAt", String(Math.floor(startAt)));
  return url.toString();
}

/**
 * Mapple writes the episode into the path as `{id}-{season}-{episode}`; movies are `{id}` alone.
 * `nextButton` and `autoNext` only exist for series, and `autoNext` needs `autoPlay`.
 */
function buildMappleEmbedUrl({
  id,
  mediaType,
  season,
  episode,
  startAt,
}: {
  id: string | number;
  mediaType: "movie" | "tv";
  season: number;
  episode: number;
  startAt: number;
}): string {
  const mediaId = encodeURIComponent(String(id));
  const path =
    mediaType === "tv" ? `/watch/tv/${mediaId}-${season}-${episode}` : `/watch/movie/${mediaId}`;
  const url = new URL(path, "https://mapple.fun");
  url.searchParams.set("autoPlay", "true");
  url.searchParams.set("theme", "e50914");
  if (mediaType === "tv") {
    url.searchParams.set("nextButton", "true");
    url.searchParams.set("autoNext", "true");
  }
  if (startAt > 10) url.searchParams.set("startAt", String(Math.floor(startAt)));
  return url.toString();
}

/**
 * MyEmbed (Portuguese audio). Portuguese path names: `/filme/{id}` for movies and
 * `/serie/{id}/{season}/{episode}` for episodes. The id is the TMDB id. It takes no query options.
 */
function buildMyEmbedUrl({
  id,
  mediaType,
  season,
  episode,
}: {
  id: string | number;
  mediaType: "movie" | "tv";
  season: number;
  episode: number;
}): string {
  const mediaId = encodeURIComponent(String(id));
  const path = mediaType === "tv" ? `/serie/${mediaId}/${season}/${episode}` : `/filme/${mediaId}`;
  return new URL(path, "https://myembed.biz").toString();
}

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

function StreamPlayerModalInner({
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
  const { t, language } = useTranslation();
  const cinema = useCinemaSkin();
  const primaryServerKey = PRIMARY_SERVER_BY_LANGUAGE[language] ?? PRIMARY_SERVER_KEY;
  const frembedDomain = useFrembedDomain();
  const [currentEpisode, setCurrentEpisode] = useState(episode);
  const [activeServerKey, setActiveServerKey] = useState(primaryServerKey);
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
      ...(mediaType === "tv" ? { season, episode: currentEpisode } : {}),
    }),
    [backdrop, id, mediaType, title, season, currentEpisode],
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

  const buildBingrUrl = (ep = currentEpisode) =>
    mediaType === "tv"
      ? `https://bingr.one/watch/tv/${id}/${season}/${ep}`
      : `https://bingr.one/watch/movie/${id}`;

  const buildCineSrcUrl = (ep = currentEpisode) => {
    const base =
      mediaType === "tv"
        ? `https://cinesrc.st/embed/tv/${id}?s=${season}&e=${ep}`
        : `https://cinesrc.st/embed/movie/${id}`;
    const params = new URLSearchParams({
      autoplay: "true",
      autonext: "true",
      back: "close",
      color: "#e50914",
    });
    if (initialProgress > 10) {
      params.set("t", String(Math.floor(initialProgress)));
      params.set("continueprompt", "false");
    }
    return `${base}${base.includes("?") ? "&" : "?"}${params.toString()}`;
  };

  const buildMultiEmbedUrl = (ep = currentEpisode) => {
    if (mediaType === "tv")
      return `https://multiembed.mov/?video_id=${id}&tmdb=1&s=${season}&e=${ep}`;
    return `https://multiembed.mov/?video_id=${id}&tmdb=1`;
  };

  const buildFrembedUrl = (ep = currentEpisode) =>
    mediaType === "tv"
      ? `https://${frembedDomain}/embed/serie/${id}?sa=${season}&epi=${ep}`
      : `https://${frembedDomain}/embed/movie/${id}`;

  const buildVidRiftUrl = (ep = currentEpisode) => {
    const look = new URLSearchParams({ title, brand: "STREAM+", brandColor: "e50914" });
    return mediaType === "tv"
      ? `https://embed.vidrift.net/embed/tv/${id}/${season}/${ep}?${look}`
      : `https://embed.vidrift.net/embed/movie/${id}?${look}`;
  };

  const buildVidCineUrl = (ep = currentEpisode) =>
    mediaType === "tv"
      ? `https://player.vidcine.net/embed/tv/${id}/${season}/${ep}?color=e50914`
      : `https://player.vidcine.net/embed/movie/${id}?color=e50914`;

  // AutoEmbed: the movie page `autoembed.me/movie/tmdb/{id}` wraps `player.autoembed.me/embed/movie/{id}`.
  // The TV pattern (`/embed/tv/{id}/{season}/{episode}`) follows the usual embed convention and is
  // not confirmed by AutoEmbed's own docs.
  const buildAutoEmbedUrl = (ep = currentEpisode) =>
    mediaType === "tv"
      ? `https://player.autoembed.me/embed/tv/${id}/${season}/${ep}`
      : `https://player.autoembed.me/embed/movie/${id}`;

  // VidSrc: `/embed/movie/{tmdb}` and `/embed/tv/{tmdb}/{season}/{episode}` (IMDB ids also work).
  // Direct no-click autoplay only works on VidSrc custom domains; here it just autoplays after the
  // viewer's first click.
  const buildVidSrcUrl = (ep = currentEpisode) => {
    const params = new URLSearchParams({ autoplay: "1" });
    if (mediaType === "tv") params.set("autonext", "1");
    if (initialProgress > 10) params.set("startAt", String(Math.floor(initialProgress)));
    return mediaType === "tv"
      ? `https://vidsrc.sh/embed/tv/${id}/${season}/${ep}?${params}`
      : `https://vidsrc.sh/embed/movie/${id}?${params}`;
  };

  // FMOV: `/embed/movie/{tmdb}` and `/embed/series/{tmdb}/{season}/{episode}`. It fails over between
  // its own servers automatically.
  const buildFmovUrl = (ep = currentEpisode) => {
    const params = new URLSearchParams({ color: "e50914", autoplay: "1" });
    return mediaType === "tv"
      ? `https://fmov.my/embed/series/${id}/${season}/${ep}?${params}`
      : `https://fmov.my/embed/movie/${id}?${params}`;
  };

  const buildVideoApiUrl = (ep = currentEpisode) => {
    const look = "skin=disney&primary_color=e50914";
    return mediaType === "tv"
      ? `https://videoapi.la/e/tv/${id}/${season}/${ep}?${look}`
      : `https://videoapi.la/e/movie/${id}?${look}`;
  };

  const buildVimeusUrl = (ep = currentEpisode) => {
    const base =
      mediaType === "tv"
        ? `https://vimeus.net/e/serie?tmdb=${id}&se=${season}&ep=${ep}`
        : `https://vimeus.net/e/movie?tmdb=${id}`;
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

  const buildVidukiUrl = (ep = currentEpisode) =>
    mediaType === "tv"
      ? `https://viduki.net/1/tv/${id}/${season}/${ep}?color=e50914`
      : `https://viduki.net/1/movie/${id}?color=e50914`;

  const buildVidukiApi3Url = (ep = currentEpisode) =>
    mediaType === "tv"
      ? `https://viduki.net/3/tv/${id}/${season}/${ep}?color=e50914`
      : `https://viduki.net/3/movie/${id}?color=e50914`;

  // PrimeSrc: `/embed/movie?tmdb={id}`. The TV pattern (`/embed/tv` with season and episode) follows
  // the usual embed convention and is not confirmed by PrimeSrc's own docs.
  const buildPrimeSrcUrl = (ep = currentEpisode) =>
    mediaType === "tv"
      ? `https://primesrc.me/embed/tv?tmdb=${id}&season=${season}&episode=${ep}`
      : `https://primesrc.me/embed/movie?tmdb=${id}`;

  // VidCore: `/movie/{tmdb}` and `/tv/{tmdb}/{season}/{episode}`.
  const buildVidCoreUrl = (ep = currentEpisode) =>
    mediaType === "tv"
      ? `https://vidcore.io/tv/${id}/${season}/${ep}?autoPlay=true`
      : `https://vidcore.io/movie/${id}?autoPlay=true`;

  const allServers: [StreamServer, ...StreamServer[]] = [
    {
      key: PRIMARY_SERVER_KEY,
      name: "VidFast",
      tag: "HD",
      url: buildVidFastEmbedUrl({
        id,
        mediaType,
        season,
        episode: currentEpisode,
        startAt: initialProgress,
      }),
      description:
        primaryServerKey === PRIMARY_SERVER_KEY ? "VidFast player • Primary" : "VidFast player",
      speed: "Fastest",
    },
    {
      key: "bingr",
      name: "Bingr",
      tag: "HD",
      url: buildBingrUrl(),
      description: "Fast multi-source CDN",
      speed: "Fastest",
    },
    {
      key: "cinesrc",
      name: "CineSrc",
      tag: "HD",
      url: buildCineSrcUrl(),
      description: "Live progress sync & auto-next",
      speed: "Fastest",
    },
    {
      key: "vidcine",
      name: "VidCine",
      tag: "CLASSICS",
      url: buildVidCineUrl(),
      description: "Classic films & TV (public domain)",
      speed: "Fast",
    },
    {
      key: "autoembed",
      name: "AutoEmbed",
      tag: "HD",
      url: buildAutoEmbedUrl(),
      description: "AutoEmbed player",
      speed: "Fast",
    },
    {
      key: "vidsrc",
      name: "VidSrc",
      tag: "HD",
      url: buildVidSrcUrl(),
      description: "Subtitles, auto-next & resume",
      speed: "Fast",
    },
    {
      key: "fmov",
      name: "FMOV",
      tag: "HD",
      url: buildFmovUrl(),
      description: "Multi-server failover & subtitles",
      speed: "Fast",
    },
    {
      key: "vidrift",
      name: "VidRift",
      tag: "HD",
      url: buildVidRiftUrl(),
      description: "Episode list, auto-next & subtitles",
      speed: "Fast",
    },
    {
      key: "viduki-api-3",
      name: "Multi-Server",
      tag: "HD",
      url: buildVidukiApi3Url(),
      description: "Direct high-bitrate stream",
      speed: "Fast",
    },
    {
      key: "mapple",
      name: "Mapple",
      tag: "HD",
      url: buildMappleEmbedUrl({
        id,
        mediaType,
        season,
        episode: currentEpisode,
        startAt: initialProgress,
      }),
      description: "Mapple player • Next episode & resume",
      speed: "Fast",
    },
    ...communityEmbedServers.map((server) => ({
      key: server.key,
      name: server.name,
      tag: server.tag,
      url: buildCommunityEmbedUrl(server, mediaType, id, season, currentEpisode),
      referrerPolicy: "origin" as const,
      description: "Community stream mirror",
      speed: "Direct",
    })),
    {
      key: "multiembed",
      name: "Multi Embed",
      tag: "HD",
      url: buildMultiEmbedUrl(),
      description: "Multi-player fallback engine",
      speed: "Stable",
    },
    {
      key: "vidcore",
      name: "VidCore",
      tag: "HD",
      url: buildVidCoreUrl(),
      description: "VidCore player",
      speed: "Stable",
    },
    {
      key: "primesrc",
      name: "PrimeSrc",
      tag: "HD",
      url: buildPrimeSrcUrl(),
      description: "PrimeSrc player",
      speed: "Stable",
    },
    {
      key: "viduki-api-1",
      name: "Viduki API 1",
      tag: "HD",
      url: buildVidukiUrl(),
      description: "Standard Viduki cluster",
      speed: "Stable",
    },
    {
      key: "vimeus",
      name: "Vimeus",
      tag: "SPANISH",
      url: buildVimeusUrl(),
      referrerPolicy: "origin",
      description:
        primaryServerKey === "vimeus"
          ? "Spanish audio & subtitles • Primary"
          : "Spanish audio & subtitles",
      speed: "Regional",
    },
    {
      key: "videoapi",
      name: "VideoAPI",
      tag: "SPANISH",
      url: buildVideoApiUrl(),
      referrerPolicy: "origin",
      description: "Spanish audio & subtitles",
      speed: "Regional",
    },
    {
      key: "frembed",
      name: "Frembed",
      tag: "FRENCH",
      url: buildFrembedUrl(),
      description:
        primaryServerKey === "frembed"
          ? "French audio (VF/VOSTFR) • Primary"
          : "French audio (VF/VOSTFR)",
      speed: "Regional",
    },
    {
      key: "myembed",
      name: "MyEmbed",
      tag: "PORTUGUESE",
      url: buildMyEmbedUrl({ id, mediaType, season, episode: currentEpisode }),
      referrerPolicy: "origin",
      description:
        primaryServerKey === "myembed" ? "Portuguese audio • Primary" : "Portuguese audio",
      speed: "Regional",
    },
  ];

  // The language's preferred server goes first; the rest keep their order.
  // Only the servers allowed for the chosen language, in that language's order.
  const languageServers = SERVER_KEYS_BY_LANGUAGE[language].flatMap((key) =>
    allServers.filter((s) => s.key === key),
  );
  const servers = [
    ...languageServers.filter((s) => s.key === primaryServerKey),
    ...languageServers.filter((s) => s.key !== primaryServerKey),
  ] as [StreamServer, ...StreamServer[]];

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

  // Sync CineSrc player events (progress updates, episode advancement, close button)
  useEffect(() => {
    const handleCineSrcMessage = (event: MessageEvent) => {
      if (event.origin !== "https://cinesrc.st") return;
      const data = event.data;
      if (!data || typeof data !== "object") return;

      switch (data.type) {
        case "cinesrc:timeupdate": {
          const currentTime = data.currentTime;
          if (typeof currentTime === "number" && Number.isFinite(currentTime)) {
            progressRef.current = currentTime;
            void recordWatch(historyEntry, currentTime);
          }
          break;
        }
        case "cinesrc:nextepisode": {
          if (data.episode) {
            const ep = Number(data.episode);
            if (Number.isFinite(ep) && ep !== currentEpisode) {
              setCurrentEpisode(ep);
              onSelectEpisode?.(ep);
            }
          }
          break;
        }
        case "cinesrc:close": {
          void recordWatch(historyEntry, progressRef.current);
          close();
          break;
        }
        case "cinesrc:error": {
          if (activeServerKey === "cinesrc") {
            handlePlayerLoadError();
          }
          break;
        }
      }
    };

    window.addEventListener("message", handleCineSrcMessage);
    return () => window.removeEventListener("message", handleCineSrcMessage);
  }, [activeServerKey, close, currentEpisode, historyEntry, onSelectEpisode]);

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
          text: t("Streaming {title} on STREAM+", { title }),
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
      aria-label={t("{title} player", { title })}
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
              className={`group relative flex items-center justify-center border transition-all duration-300 active:scale-95 ${
                cinema ? "size-12 rounded-full desk:size-16" : "size-11 rounded-2xl"
              } ${
                isServerMenuOpen
                  ? cinema
                    ? "border-white bg-white text-black"
                    : "border-primary/60 bg-primary text-white shadow-[0_0_24px_rgba(229,9,20,0.6)]"
                  : cinema
                    ? "border-transparent bg-white/[0.16] text-white backdrop-blur-xl"
                    : "border-white/15 bg-black/60 text-white shadow-2xl backdrop-blur-xl hover:border-white/30 hover:bg-black/80"
              }`}
              title={t("Streaming Servers & Sources")}
              aria-label={t("Choose a streaming server")}
              aria-expanded={isServerMenuOpen}
              aria-controls="floating-player-server-menu"
            >
              <ActivityIcon
                className={`size-5 transition-transform duration-300 group-hover:scale-110 ${cinema ? "desk:size-7" : ""}`}
              />
              {/* Subtle pulsing live indicator dot */}
              <span className="absolute -top-1 -right-1 flex size-3">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex size-3 rounded-full border border-black/80 bg-emerald-500" />
              </span>
            </button>

            {isServerMenuOpen && (
              <>
                {/* Backdrop to capture taps and dismiss */}
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setIsServerMenuOpen(false)}
                  aria-hidden="true"
                />

                <div
                  id="floating-player-server-menu"
                  className={`animate-in fade-in zoom-in-95 duration-200 absolute top-1/2 z-50 flex max-h-[min(84vh,32rem)] -translate-y-1/2 flex-col overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.9)] backdrop-blur-2xl ${
                    cinema
                      ? "right-16 w-80 rounded-[32px] border-0 bg-[#121212]/97 p-4 sm:w-96 desk:right-24 desk:max-h-[min(86vh,46rem)] desk:w-[28rem] desk:p-6"
                      : "right-14 w-72 rounded-3xl border border-white/15 bg-[#0e0f17]/95 p-3.5 sm:w-80"
                  }`}
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Header */}
                  <div
                    className={`flex items-center justify-between px-1 pb-3 ${cinema ? "" : "border-b border-white/10"}`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`flex size-9 items-center justify-center ${
                          cinema
                            ? "rounded-full bg-white/10 text-white desk:size-12"
                            : "rounded-xl border border-primary/25 bg-primary/20 text-primary shadow-inner"
                        }`}
                      >
                        <ActivityIcon className="size-4" />
                      </div>
                      <div>
                        <h3
                          className={`font-display font-extrabold text-white ${
                            cinema
                              ? "text-[17px] tracking-tight desk:text-[22px]"
                              : "text-xs uppercase tracking-wider"
                          }`}
                        >
                          {t("Streaming Servers")}
                        </h3>
                        <p
                          className={`font-medium text-muted-foreground ${cinema ? "text-[12px] desk:text-[15px]" : "text-[10px]"}`}
                        >
                          {t("Switch if video buffers or stops")}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsServerMenuOpen(false)}
                      className={`flex items-center justify-center rounded-full text-muted-foreground transition hover:bg-white/15 hover:text-white active:scale-95 ${
                        cinema ? "size-9 bg-white/[0.12] text-white desk:size-12" : "size-7 bg-white/5"
                      }`}
                      aria-label={t("Close server menu")}
                    >
                      <X className={`size-3.5 ${cinema ? "desk:size-5" : ""}`} />
                    </button>
                  </div>

                  {/* Server Items */}
                  <div
                    className={`flex flex-col gap-1.5 overflow-y-auto overscroll-contain py-2.5 pr-0.5 [scrollbar-width:thin] ${cinema ? "desk:gap-2.5 desk:py-4" : ""}`}
                  >
                    {servers.map((server) => {
                      const isSelected = server.key === activeServerKey;
                      return (
                        <button
                          key={server.key}
                          type="button"
                          autoFocus={isSelected}
                          onClick={() => {
                            triggerHaptic("selection");
                            setLoadFailed(false);
                            setActiveServerKey(server.key);
                            setPlayerNonce((nonce) => nonce + 1);
                            setIsIframeLoading(true);
                            setIsServerMenuOpen(false);
                          }}
                          className={`tv-lift group relative flex items-center justify-between gap-3 border text-left transition-all duration-200 active:scale-[0.98] ${
                            cinema ? "rounded-[22px] p-3 desk:rounded-[26px] desk:p-4" : "rounded-2xl p-2.5"
                          } ${
                            cinema
                              ? isSelected
                                ? "border-transparent bg-white text-black"
                                : "border-transparent bg-white/[0.07] text-white"
                              : isSelected
                                ? "border-primary/50 bg-gradient-to-r from-primary/25 via-primary/10 to-transparent shadow-lg text-white"
                                : "border-white/5 bg-white/[0.03] text-foreground/80 hover:border-white/15 hover:bg-white/[0.08] hover:text-white"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <div
                              className={`flex size-8 shrink-0 items-center justify-center rounded-xl transition ${cinema ? "desk:size-11" : ""} ${
                                cinema
                                  ? isSelected
                                    ? "bg-black text-white"
                                    : "bg-white/10 text-white/80"
                                  : isSelected
                                    ? "bg-primary text-white shadow-md shadow-primary/30"
                                    : "bg-white/5 text-muted-foreground group-hover:bg-white/10 group-hover:text-white"
                              }`}
                            >
                              <ActivityIcon className={`size-3.5 ${cinema ? "desk:size-5" : ""}`} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`font-display truncate font-bold ${
                                    cinema
                                      ? `text-[15px] desk:text-[19px] ${isSelected ? "text-black" : "text-white"}`
                                      : "text-xs text-white"
                                  }`}
                                >
                                  {server.name}
                                </span>
                                {isSelected && (
                                  <span className="flex size-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                                )}
                              </div>
                              {server.description && (
                                <p
                                  className={`truncate font-medium ${
                                    cinema
                                      ? `text-[12px] desk:text-[14px] ${isSelected ? "text-black/60" : "text-white/50"}`
                                      : "text-[10px] text-muted-foreground"
                                  }`}
                                >
                                  {t(server.description)}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[9px] font-black tracking-wider uppercase border ${cinema ? "desk:px-3 desk:py-1 desk:text-[11px]" : ""} ${
                                cinema
                                  ? isSelected
                                    ? "border-black/15 bg-black/10 text-black"
                                    : "border-transparent bg-white/10 text-white/80"
                                  : server.tag === "HD"
                                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                                    : server.tag === "COMMUNITY"
                                      ? "border-purple-500/30 bg-purple-500/10 text-purple-400"
                                      : "border-amber-500/30 bg-amber-500/10 text-amber-400"
                              }`}
                            >
                              {t(server.tag)}
                            </span>
                            {isSelected && (
                              <Check
                                className={`size-3.5 ${cinema ? "text-black desk:size-5" : "text-primary"}`}
                                strokeWidth={3}
                              />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        ) : (
          <div
            className="absolute right-0 top-1/2 z-40 size-16 -translate-y-1/2"
            title={t("Double-click to show server controls")}
            aria-label={t("Double-click to show server controls")}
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
              aria-label={t("Close player")}
            >
              <ChevronDown className="size-5" />
            </button>

            <div className="min-w-0 flex-1 pr-1">
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1 rounded-md bg-primary/20 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-primary">
                  <ActivityIcon className="size-2.5" />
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
                title={isSaved ? t("Saved in My List") : t("Add to My List")}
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
              title={t("Share")}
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
              title={t("Choose a streaming server")}
              aria-expanded={isServerMenuOpen}
              aria-controls="player-server-menu"
            >
              <ActivityIcon className={`size-3.5 ${cinema ? "desk:size-5" : ""}`} />
            </button>

            {/* External opener */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                void openExternal(activeServer.url);
              }}
              className="flex size-8 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground hover:bg-foreground/10 active:scale-90"
              title={t("Open in Browser")}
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
              aria-label={t("Close")}
            >
              <X className="size-4" />
            </button>
          </div>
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
                    ? t("{name} isn't responding", { name: activeServer.name })
                    : t("Loading {name}…", { name: activeServer.name })}
                </p>
                <p className="text-[10px] text-foreground/40">
                  {loadFailed
                    ? t("Pick another server from the menu")
                    : t("If nothing loads, choose another server from the menu")}
                </p>
                {loadFailed && (
                  <div className="pointer-events-auto flex items-center gap-2">
                    <button
                      type="button"
                      onClick={retryActiveServer}
                      className="rounded-lg bg-foreground/10 px-3 py-2 text-[10px] font-bold text-foreground hover:bg-foreground/15"
                    >
                      {t("Retry server")}
                    </button>
                    <button
                      type="button"
                      onClick={() => void openExternal(activeServer.url)}
                      className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-2 text-[10px] font-bold text-white hover:bg-primary/90"
                    >
                      <ExternalLink className="size-3" />
                      {t("Open externally")}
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
              <Layers className="size-3 text-primary" /> {t("Playback controls")}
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
                    <span>{t("Episodes ({count})", { count: episodesList.length })}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleNextEpisode}
                  className="flex items-center gap-1 rounded-lg bg-primary/20 border border-primary/40 px-2.5 py-1 text-[10px] font-bold text-primary transition active:scale-95 hover:bg-primary/30"
                >
                  <span>{t("Next Ep")}</span>
                  <SkipForward className="size-3 fill-current" />
                </button>
              </div>
            )}
          </div>

          {/* Helpful stream advice */}
          <p className={`${chromeInteractive} text-[10px] text-muted-foreground`}>
            {t("💡 If playback stalls, open the server menu and choose another available source.")}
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
                {t("Season {season} Episodes", { season })}
              </h3>
              <button
                type="button"
                onClick={() => setShowEpisodesDrawer(false)}
                className="text-xs font-bold text-primary"
              >
                {t("Close")}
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
                      {t("EP {number}", { number: ep.episode_number })}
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
            {cinema ? (
              <span className="flex size-24 items-center justify-center rounded-full bg-white/10">
                <RotateCcw
                  className="size-11 animate-[spin_3s_linear_infinite] text-white"
                  strokeWidth={1.8}
                />
              </span>
            ) : (
              <RotateCcw className="size-12 animate-[spin_3s_linear_infinite] text-primary" />
            )}
            <div>
              <p
                className={`font-display font-black text-foreground ${
                  cinema ? "text-[28px] tracking-tight" : "text-lg"
                }`}
              >
                {t("Rotate your phone")}
              </p>
              <p
                className={`leading-relaxed text-muted-foreground ${
                  cinema ? "mt-2 text-[15px]" : "mt-1.5 text-xs"
                }`}
              >
                {t("{title} plays in full-screen landscape.", { title })}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                close();
              }}
              className={`font-bold transition active:scale-95 ${
                cinema
                  ? "rounded-full bg-white px-8 py-3.5 text-[17px] text-black"
                  : "rounded-xl bg-foreground/10 px-5 py-2.5 text-xs text-foreground hover:bg-foreground/20"
              }`}
            >
              {t("Go back")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Needs an account: signed-out visitors see the sign-in prompt instead. */
export const StreamPlayerModal = requireSignIn(StreamPlayerModalInner);
