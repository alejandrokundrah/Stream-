import { Link, createFileRoute } from "@tanstack/react-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Check, Film, Loader2, Play, Plus, Send, Volume2, VolumeX } from "lucide-react";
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
import { matchesDeskLayout, shareClip, useClipPlayer } from "../lib/clip-player";
import { DesktopClipsView } from "../components/desktop/DesktopClipsView";
import { useTranslation } from "../lib/i18n";
import { useCinemaSkin, useCinemaSkinAnywhere } from "../lib/skin";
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

/* ---------------------------------- Clip card ---------------------------------- */

function ClipCard({
  clip,
  active,
  muted,
  saved,
  cinema,
  onToggleMute,
  onToggleSaved,
}: {
  cinema: boolean;
  clip: Clip;
  active: boolean;
  muted: boolean;
  saved: boolean;
  onToggleMute: () => void;
  onToggleSaved: () => void;
}) {
  const { t } = useTranslation();
  const { mountRef, ready, playing, failed, progress, togglePlayback, seek } = useClipPlayer({
    videoKey: clip.videoKey,
    active,
    muted,
  });
  const [expanded, setExpanded] = useState(false);

  const share = () => shareClip(clip);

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
          <span
            className={`grid size-20 place-items-center rounded-full backdrop-blur-sm ${
              cinema ? "bg-white text-black" : "bg-black/45 text-white"
            }`}
          >
            <Play className="size-9 translate-x-0.5" fill="currentColor" />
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
          cinema={cinema}
          label={muted ? "Turn sound on" : "Turn sound off"}
          onClick={() => {
            triggerHaptic("selection");
            onToggleMute();
          }}
        >
          {muted ? <VolumeX className="size-7" /> : <Volume2 className="size-7" />}
        </RoundButton>
        <RoundButton
          cinema={cinema}
          label={saved ? "Remove from My List" : "Add to My List"}
          pressed={saved}
          onClick={() => {
            triggerHaptic("light");
            onToggleSaved();
          }}
        >
          {saved ? <Check className="size-7" strokeWidth={2.4} /> : <Plus className="size-7" />}
        </RoundButton>
        <RoundButton cinema={cinema} label={t("Share")} onClick={() => void share()}>
          <Send className="size-6" />
        </RoundButton>
      </div>

      {/* Title block */}
      <div className="absolute inset-x-0 bottom-0 z-10 px-4 pb-4 text-white">
        <div className="pr-28">
          <Link
            to="/title/$id/$type"
            params={{ id: String(clip.id), type: clip.type }}
            className={`block font-display font-bold leading-tight tracking-tight ${
              cinema ? "text-[30px]" : "text-2xl"
            }`}
          >
            {clip.name}
          </Link>
          {cinema ? (
            <p className="mt-3 flex flex-wrap gap-2">
              {(clip.genres.length > 0
                ? clip.genres
                : [clip.year, clip.type === "tv" ? "Series" : "Movie"].filter(Boolean)
              ).map((label) => (
                <span
                  key={label}
                  className="rounded-full bg-white/[0.14] px-3.5 py-1 text-[14px] font-semibold backdrop-blur-md"
                >
                  {label}
                </span>
              ))}
            </p>
          ) : (
            <p className="mt-3 text-[15px] font-semibold">
              {(clip.genres.length > 0
                ? clip.genres
                : [clip.year, clip.type === "tv" ? "Series" : "Movie"].filter(Boolean)
              ).join(" • ")}
            </p>
          )}
          {clip.overview && (
            <p className={`mt-2 text-base leading-snug ${expanded ? "" : "line-clamp-1"}`}>
              {clip.overview}
              {expanded && (
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  className="ml-1.5 font-bold"
                >
                  {t("less")}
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
          className={`absolute bottom-3 right-3 overflow-hidden bg-neutral-800 shadow-lg transition active:scale-95 ${
            cinema
              ? "h-[112px] w-[78px] rounded-[22px] border border-white/20"
              : "size-[84px] rounded-full border-2 border-white/80"
          }`}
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
            aria-label={t("Trailer progress")}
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
  cinema,
  children,
}: {
  cinema?: boolean;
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
      className={`grid size-[62px] place-items-center rounded-full backdrop-blur-md transition active:scale-90 ${
        cinema
          ? pressed
            ? "bg-white text-black"
            : "bg-white/[0.14] text-white"
          : "bg-neutral-800/80 text-white"
      }`}
    >
      {children}
    </button>
  );
}

/* ------------------------------------ Page ------------------------------------ */

function ClipsPage() {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  const cinemaAnywhere = useCinemaSkinAnywhere();
  const [category, setCategory] = useState<ClipCategory>("trending");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [muted, setMuted] = useState(true);
  const feedRef = useRef<HTMLDivElement>(null);
  // Desktop and TV get their own layout; the phone feed (and its players) is not mounted there.
  const [desk, setDesk] = useState(matchesDeskLayout);
  useEffect(() => {
    const query = window.matchMedia(
      "(min-width: 1600px), ((min-width: 768px) and (hover: hover) and (pointer: fine))",
    );
    const update = () => setDesk(matchesDeskLayout());
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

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
    if (desk || !feed) return;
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
  }, [clips, desk]);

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
    <div
      className={`min-h-screen ${
        cinemaAnywhere && desk ? "cinema-settings bg-black text-white" : "app-canvas text-foreground"
      }`}
    >
      <div className="hidden desk:block">
        <MobileHeader />
      </div>

      {desk && (
        <DesktopClipsView
          clips={clips}
          clipKey={clipKey}
          currentKey={currentKey}
          onSelect={setActiveId}
          categories={CLIP_CATEGORIES.map((option) => ({ id: option.id, label: t(option.label) }))}
          category={category}
          onCategory={(id) => changeCategory(id as ClipCategory)}
          muted={muted}
          onToggleMute={() => setMuted((value) => !value)}
          isSaved={(clip) =>
            savedItems.some(
              (item) => item.mediaId === String(clip.id) && item.mediaType === clip.type,
            )
          }
          onToggleSaved={(clip) => void toggleSaved(clip)}
          loading={isLoading}
          fetchingMore={isFetchingNextPage}
          error={isError}
          empty={empty}
          onRetry={() => void refetch()}
          cinema={cinemaAnywhere}
        />
      )}

      {!desk && (
        <div
          className={`fixed inset-x-0 top-0 bg-black ${
            cinema
              ? "bottom-[calc(6.5rem+env(safe-area-inset-bottom))] overflow-hidden rounded-b-[34px]"
              : "bottom-[calc(4.25rem+env(safe-area-inset-bottom))]"
          }`}
        >
          {/* Category tabs float over the video */}
          <div className="pointer-events-none absolute inset-x-0 top-0 z-20 pt-[max(0.75rem,env(safe-area-inset-top))] desk:pt-3">
            <div className="no-scrollbar pointer-events-auto flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
              {CLIP_CATEGORIES.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={category === option.id}
                  onClick={() => changeCategory(option.id)}
                  className={`shrink-0 rounded-full font-semibold backdrop-blur-md transition active:scale-95 ${
                    cinema ? "px-5 py-2.5 text-[17px]" : "px-4 py-2 text-sm"
                  } ${
                    category === option.id
                      ? "bg-white text-black"
                      : cinema
                        ? "bg-white/[0.14] text-white"
                        : "bg-black/40 text-white"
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
                  cinema={cinema}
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
                <p className="text-sm font-medium">{t("Loading trailers…")}</p>
              </div>
            </div>
          )}

          {isError && (
            <div className="absolute inset-0 grid place-items-center px-8 text-center text-white">
              <div>
                <p className="font-display text-xl font-bold">
                  {t("Clips are temporarily unavailable.")}
                </p>
                <p className="mt-1 text-sm text-white/70">{t("Please try again in a moment.")}</p>
                <button
                  type="button"
                  onClick={() => void refetch()}
                  className={`mt-5 rounded-full bg-white font-semibold text-black active:scale-95 ${
                    cinema ? "h-[52px] px-8 text-[17px]" : "h-11 px-6 text-sm"
                  }`}
                >
                  {t("Try again")}
                </button>
              </div>
            </div>
          )}

          {empty && (
            <div className="absolute inset-0 grid place-items-center px-8 text-center text-white">
              <div>
                <Film className="mx-auto size-10 text-white/60" strokeWidth={1.5} />
                <p className="mt-3 font-display text-xl font-bold">
                  {t("No trailers to show here yet.")}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
