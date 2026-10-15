import { Link, createFileRoute } from "@tanstack/react-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Check, Film, Loader2, Pause, Plus, Send, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MobileHeader } from "../components/MobileHeader";
import {
  CLIP_CATEGORIES,
  fetchClipsPage,
  formatClipTime,
  type Clip,
  type ClipCategory,
} from "../lib/clips";
import { triggerHaptic } from "../lib/haptics";
import { useTranslation } from "../lib/i18n";
import { addToWatchlist, removeFromWatchlist, useWatchlist } from "../lib/library-supabase";
import { useAllowMature } from "../lib/mature";
import { useProfiles } from "../lib/profiles-supabase";
import { isTitleAllowedForProfile, useProfileSettings } from "../lib/settings-supabase";

export const Route = createFileRoute("/clips")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Clips • STREAM+" },
      { name: "description", content: "Trailers for trending movies, TV shows and anime." },
    ],
  }),
  component: ClipsPage,
});

/* ---------- YouTube IFrame player (loaded once, shared with the music player) ---------- */

type YtPlayer = {
  playVideo(): void;
  pauseVideo(): void;
  mute(): void;
  unMute(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  destroy(): void;
};

type YtApi = {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string;
      playerVars: Record<string, string | number>;
      events: {
        onReady?: (event: { target: YtPlayer }) => void;
        onStateChange?: (event: { data: number; target: YtPlayer }) => void;
        onError?: () => void;
      };
    },
  ) => YtPlayer;
};

type YtWindow = Window & { YT?: YtApi; onYouTubeIframeAPIReady?: () => void };

const YT_ENDED = 0;
const YT_PLAYING = 1;
const YT_PAUSED = 2;

let youtubeApi: Promise<YtApi> | null = null;

function loadYouTubeApi(): Promise<YtApi> {
  const ytWindow = window as unknown as YtWindow;
  if (ytWindow.YT?.Player) return Promise.resolve(ytWindow.YT);
  if (youtubeApi) return youtubeApi;
  youtubeApi = new Promise<YtApi>((resolve, reject) => {
    const previous = ytWindow.onYouTubeIframeAPIReady;
    ytWindow.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (ytWindow.YT?.Player) resolve(ytWindow.YT);
      else reject(new Error("The YouTube player could not be loaded."));
    };
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => reject(new Error("The YouTube player could not be loaded."));
      document.head.appendChild(script);
    }
  });
  youtubeApi.catch(() => {
    youtubeApi = null;
  });
  return youtubeApi;
}

/* ---------------------------------- Clip card ---------------------------------- */

function ClipCard({
  clip,
  active,
  muted,
  saved,
  onToggleMute,
  onToggleSaved,
}: {
  clip: Clip;
  active: boolean;
  muted: boolean;
  saved: boolean;
  onToggleMute: () => void;
  onToggleSaved: () => void;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YtPlayer | null>(null);
  const mutedRef = useRef(muted);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [progress, setProgress] = useState({ current: 0, duration: 0 });

  mutedRef.current = muted;

  // Only the clip on screen owns a player; scrolling away tears it down.
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let player: YtPlayer | null = null;

    void loadYouTubeApi()
      .then((api) => {
        const host = mountRef.current;
        if (cancelled || !host) return;
        const target = document.createElement("div");
        host.replaceChildren(target);
        player = new api.Player(target, {
          videoId: clip.videoKey,
          playerVars: {
            autoplay: 1,
            controls: 0,
            disablekb: 1,
            fs: 0,
            rel: 0,
            playsinline: 1,
            modestbranding: 1,
            iv_load_policy: 3,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              if (mutedRef.current) event.target.mute();
              else event.target.unMute();
              event.target.playVideo();
              setReady(true);
            },
            onStateChange: (event) => {
              if (event.data === YT_ENDED) {
                event.target.seekTo(0, true);
                event.target.playVideo();
              }
              setPlaying(event.data === YT_PLAYING);
              if (event.data === YT_PAUSED) setPlaying(false);
            },
            onError: () => setFailed(true),
          },
        });
        playerRef.current = player;
      })
      .catch(() => setFailed(true));

    return () => {
      cancelled = true;
      playerRef.current = null;
      try {
        player?.destroy();
      } catch {
        /* the iframe may already be gone */
      }
      setReady(false);
      setPlaying(false);
      setProgress({ current: 0, duration: 0 });
    };
  }, [active, clip.videoKey]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !ready) return;
    if (muted) player.mute();
    else player.unMute();
  }, [muted, ready]);

  useEffect(() => {
    if (!active || !ready) return;
    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (!player) return;
      setProgress({ current: player.getCurrentTime() || 0, duration: player.getDuration() || 0 });
    }, 250);
    return () => window.clearInterval(timer);
  }, [active, ready]);

  const togglePlayback = () => {
    const player = playerRef.current;
    if (!player || !ready) return;
    triggerHaptic("selection");
    if (playing) player.pauseVideo();
    else player.playVideo();
  };

  const seek = (event: React.PointerEvent<HTMLDivElement>) => {
    const player = playerRef.current;
    if (!player || progress.duration <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    player.seekTo(ratio * progress.duration, true);
    setProgress((previous) => ({ ...previous, current: ratio * previous.duration }));
  };

  const share = async () => {
    triggerHaptic("light");
    const url = `${window.location.origin}/title/${clip.id}/${clip.type}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: clip.name,
          text: `Watch the trailer for ${clip.name} on STREAM+`,
          url,
        });
      } catch {
        // Cancelled by the user.
      }
    } else {
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        /* clipboard unavailable */
      }
    }
  };

  const ratio = progress.duration > 0 ? Math.min(1, progress.current / progress.duration) : 0;
  const remaining = Math.max(0, progress.duration - progress.current);
  const artwork = clip.backdrop ?? clip.poster;

  return (
    <section data-clip-id={clip.id} className="relative h-full w-full overflow-hidden bg-black">
      {/* Artwork shows until the trailer is actually playing */}
      {artwork && (
        <img
          src={artwork}
          alt=""
          draggable={false}
          className={`absolute inset-0 size-full object-cover transition-opacity duration-500 ${
            ready && playing ? "opacity-0" : "opacity-100"
          }`}
        />
      )}

      {/* The trailer is 16:9: fill the height and crop the sides, like a vertical video */}
      {active && !failed && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <div
            ref={mountRef}
            className="absolute left-1/2 top-1/2 aspect-video h-full -translate-x-1/2 -translate-y-1/2 [&_iframe]:size-full"
          />
        </div>
      )}

      {/* Tap anywhere on the picture to pause or resume */}
      <button
        type="button"
        onClick={togglePlayback}
        aria-label={playing ? `Pause ${clip.name}` : `Play ${clip.name}`}
        className="absolute inset-0 size-full cursor-pointer"
      />

      {active && ready && !playing && !failed && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <span className="grid size-20 place-items-center rounded-full bg-black/45 text-white backdrop-blur-sm">
            <Pause className="size-9" fill="currentColor" />
          </span>
        </div>
      )}

      {active && !ready && !failed && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <Loader2 className="size-9 animate-spin text-white/80" />
        </div>
      )}

      {failed && (
        <div className="pointer-events-none absolute inset-x-0 top-1/3 px-8 text-center text-sm font-medium text-white/80">
          This trailer couldn&apos;t be played.
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/60 to-transparent" />

      {/* Side actions */}
      <div className="absolute bottom-32 right-4 z-10 flex flex-col gap-4">
        <RoundButton
          label={muted ? "Turn sound on" : "Turn sound off"}
          onClick={() => {
            triggerHaptic("selection");
            onToggleMute();
          }}
        >
          {muted ? <VolumeX className="size-7" /> : <Volume2 className="size-7" />}
        </RoundButton>
        <RoundButton
          label={saved ? "Remove from My List" : "Add to My List"}
          pressed={saved}
          onClick={() => {
            triggerHaptic("light");
            onToggleSaved();
          }}
        >
          {saved ? <Check className="size-7" strokeWidth={2.4} /> : <Plus className="size-7" />}
        </RoundButton>
        <RoundButton label="Share" onClick={() => void share()}>
          <Send className="size-6" />
        </RoundButton>
      </div>

      {/* Title block */}
      <div className="absolute inset-x-0 bottom-0 z-10 px-4 pb-4 text-white">
        <div className="pr-28">
          <Link
            to="/title/$id/$type"
            params={{ id: String(clip.id), type: clip.type }}
            className="block font-display text-2xl font-bold leading-tight tracking-tight"
          >
            {clip.name}
          </Link>
          <p className="mt-3 text-[15px] font-semibold">
            {(clip.genres.length > 0
              ? clip.genres
              : [clip.year, clip.type === "tv" ? "Series" : "Movie"].filter(Boolean)
            ).join(" • ")}
          </p>
          {clip.overview && (
            <p className={`mt-2 text-base leading-snug ${expanded ? "" : "line-clamp-1"}`}>
              {clip.overview}
              {expanded && (
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  className="ml-1.5 font-bold"
                >
                  less
                </button>
              )}
            </p>
          )}
          {clip.overview && !expanded && (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="mt-0.5 text-base font-bold"
            >
              … more
            </button>
          )}
        </div>

        {/* Poster badge links to the full title page */}
        <Link
          to="/title/$id/$type"
          params={{ id: String(clip.id), type: clip.type }}
          aria-label={`Open ${clip.name}`}
          className="absolute bottom-3 right-3 size-[84px] overflow-hidden rounded-full border-2 border-white/80 bg-neutral-800 shadow-lg transition active:scale-95"
        >
          {clip.poster ? (
            <img src={clip.poster} alt="" className="size-full object-cover object-top" />
          ) : (
            <Film className="m-auto size-full p-6 text-white/70" />
          )}
        </Link>

        {/* Progress */}
        <div className="mt-3 flex items-center gap-3 pr-28">
          <div
            role="slider"
            aria-label="Trailer progress"
            aria-valuemin={0}
            aria-valuemax={Math.round(progress.duration)}
            aria-valuenow={Math.round(progress.current)}
            onPointerDown={seek}
            className="relative flex h-6 flex-1 cursor-pointer items-center"
          >
            <div className="h-[3px] w-full rounded-full bg-white/30">
              <div className="h-full rounded-full bg-white" style={{ width: `${ratio * 100}%` }} />
            </div>
            <span
              className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow"
              style={{ left: `${ratio * 100}%` }}
            />
          </div>
          <span className="w-10 text-right text-sm tabular-nums text-white/70">
            {formatClipTime(remaining)}
          </span>
        </div>
      </div>
    </section>
  );
}

function RoundButton({
  label,
  onClick,
  pressed,
  children,
}: {
  label: string;
  onClick: () => void;
  pressed?: boolean | undefined;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      className="grid size-[62px] place-items-center rounded-full bg-neutral-800/80 text-white backdrop-blur-md transition active:scale-90"
    >
      {children}
    </button>
  );
}

/* ------------------------------------ Page ------------------------------------ */

function ClipsPage() {
  const { t } = useTranslation();
  const [category, setCategory] = useState<ClipCategory>("trending");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [muted, setMuted] = useState(true);
  const feedRef = useRef<HTMLDivElement>(null);

  const allowMature = useAllowMature();
  const { activeProfile } = useProfiles();
  const { settings: profileSettings } = useProfileSettings(activeProfile?.id);
  const kidsOnly = activeProfile?.isKids === true;
  const { items: savedItems, refresh: refreshWatchlist } = useWatchlist();

  const { data, isLoading, isError, isFetchingNextPage, hasNextPage, fetchNextPage, refetch } =
    useInfiniteQuery({
      queryKey: ["clips", category, kidsOnly, allowMature],
      queryFn: ({ pageParam }) => fetchClipsPage(category, pageParam, { kidsOnly, allowMature }),
      initialPageParam: 1,
      getNextPageParam: (lastPage) =>
        lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined,
      staleTime: 1000 * 60 * 30,
    });

  const clips = useMemo(() => {
    const seen = new Set<string>();
    const all: Clip[] = [];
    for (const page of data?.pages ?? []) {
      for (const clip of page.clips) {
        const key = `${clip.type}:${clip.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (
          profileSettings &&
          !isTitleAllowedForProfile(profileSettings, {
            id: clip.id,
            mediaType: clip.type,
            kidFriendly: clip.genreIds.some((id) => [16, 10751, 10762].includes(id)),
            ...(clip.rating ? { rating: clip.rating } : {}),
          })
        ) {
          continue;
        }
        all.push(clip);
      }
    }
    return all;
  }, [data, profileSettings]);

  const clipKey = (clip: Clip) => `${clip.type}:${clip.id}`;
  const currentKey =
    clips.find((clip) => clipKey(clip) === activeId) !== undefined
      ? activeId
      : clips[0]
        ? clipKey(clips[0])
        : null;

  // Track which clip fills the screen.
  useEffect(() => {
    const feed = feedRef.current;
    if (!feed) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const key = (entry.target as HTMLElement).dataset["clipKey"];
            if (key) setActiveId(key);
          }
        }
      },
      { root: feed, threshold: [0.6] },
    );
    feed.querySelectorAll<HTMLElement>("[data-clip-key]").forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [clips]);

  // Fetch the next page when the viewer nears the end.
  const currentIndex = clips.findIndex((clip) => clipKey(clip) === currentKey);
  useEffect(() => {
    if (currentIndex < 0 || !hasNextPage || isFetchingNextPage) return;
    if (currentIndex >= clips.length - 3) void fetchNextPage();
  }, [currentIndex, clips.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

  // A page of results can be all untrailered titles; keep going until something plays.
  useEffect(() => {
    if (!isLoading && !isFetchingNextPage && clips.length === 0 && hasNextPage) {
      void fetchNextPage();
    }
  }, [isLoading, isFetchingNextPage, clips.length, hasNextPage, fetchNextPage]);

  const changeCategory = (next: ClipCategory) => {
    if (next === category) return;
    triggerHaptic("selection");
    setCategory(next);
    setActiveId(null);
    feedRef.current?.scrollTo({ top: 0 });
  };

  const toggleSaved = useCallback(
    async (clip: Clip) => {
      const entry = {
        mediaId: String(clip.id),
        mediaType: clip.type,
        title: clip.name,
        posterPath: clip.poster,
      };
      const isSaved = savedItems.some(
        (item) => item.mediaId === entry.mediaId && item.mediaType === entry.mediaType,
      );
      if (isSaved) await removeFromWatchlist(entry);
      else await addToWatchlist(entry);
      void refreshWatchlist();
    },
    [savedItems, refreshWatchlist],
  );

  const empty = !isLoading && !isError && clips.length === 0 && !hasNextPage;

  return (
    <div className="app-canvas min-h-screen text-foreground">
      <div className="hidden desk:block">
        <MobileHeader />
      </div>

      <div className="fixed inset-x-0 top-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] bg-black desk:static desk:mx-auto desk:my-3 desk:h-[calc(100dvh-6.5rem)] desk:max-w-[28rem] desk:overflow-hidden desk:rounded-3xl">
        {/* Category tabs float over the video */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 pt-[max(0.75rem,env(safe-area-inset-top))] desk:pt-3">
          <div className="no-scrollbar pointer-events-auto flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
            {CLIP_CATEGORIES.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={category === option.id}
                onClick={() => changeCategory(option.id)}
                className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold backdrop-blur-md transition active:scale-95 ${
                  category === option.id ? "bg-white text-black" : "bg-black/40 text-white"
                }`}
              >
                {t(option.label)}
              </button>
            ))}
          </div>
        </div>

        <div
          ref={feedRef}
          className="no-scrollbar flex size-full snap-y snap-mandatory flex-col overflow-y-scroll overscroll-contain [scrollbar-width:none]"
        >
          {clips.map((clip) => (
            <div
              key={clipKey(clip)}
              data-clip-key={clipKey(clip)}
              className="h-full w-full shrink-0 snap-start snap-always"
            >
              <ClipCard
                clip={clip}
                active={clipKey(clip) === currentKey}
                muted={muted}
                saved={savedItems.some(
                  (item) => item.mediaId === String(clip.id) && item.mediaType === clip.type,
                )}
                onToggleMute={() => setMuted((value) => !value)}
                onToggleSaved={() => void toggleSaved(clip)}
              />
            </div>
          ))}

          {isFetchingNextPage && clips.length > 0 && (
            <div className="grid h-24 shrink-0 place-items-center">
              <Loader2 className="size-6 animate-spin text-white/70" />
            </div>
          )}
        </div>

        {(isLoading || (clips.length === 0 && hasNextPage)) && (
          <div className="absolute inset-0 grid place-items-center text-white/80">
            <div className="flex flex-col items-center gap-3">
              <Loader2 className="size-9 animate-spin" />
              <p className="text-sm font-medium">Loading trailers…</p>
            </div>
          </div>
        )}

        {isError && (
          <div className="absolute inset-0 grid place-items-center px-8 text-center text-white">
            <div>
              <p className="font-display text-xl font-bold">Clips are temporarily unavailable.</p>
              <p className="mt-1 text-sm text-white/70">Please try again in a moment.</p>
              <button
                type="button"
                onClick={() => void refetch()}
                className="mt-5 h-11 rounded-full bg-white px-6 text-sm font-semibold text-black active:scale-95"
              >
                Try again
              </button>
            </div>
          </div>
        )}

        {empty && (
          <div className="absolute inset-0 grid place-items-center px-8 text-center text-white">
            <div>
              <Film className="mx-auto size-10 text-white/60" strokeWidth={1.5} />
              <p className="mt-3 font-display text-xl font-bold">No trailers to show here yet.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
