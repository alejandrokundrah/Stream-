import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight, CirclePlay, Play, Star, X } from "lucide-react";
import { WatchlistIcon as WatchlistIconComp } from "@/components/WatchlistIcon";

import { Button } from "@/components/ui/button";
import { tmdbFetch } from "../lib/tmdb-client";
import {
  addToWatchlist,
  loadHistory,
  loadWatchlist,
  removeFromHistory,
  removeFromWatchlist,
  type LibraryEntry,
} from "../lib/library-supabase";
import { triggerHaptic } from "../lib/haptics";
import { useNativePlayerEnabled } from "../lib/native-player";
import { MobileHeader } from "../components/MobileHeader";
import { DesktopHero } from "../components/desktop/DesktopHero";
import { StreamPlayerModal } from "../components/StreamPlayerModal";
import { useProfiles } from "../lib/profiles-supabase";
import { isTitleAllowedForProfile, useProfileSettings } from "../lib/settings-supabase";
import { useTranslation } from "../lib/i18n";
import { CinemaHome } from "../components/cinema/CinemaHome";
import { CinemaDesktopHome } from "../components/cinema/CinemaDesktopHome";
import { useCinemaDesktop, useCinemaSkin } from "../lib/skin";
import {
  ADULT_NETWORK_RAILS,
  fetchKidsNetwork,
  KIDS_NETWORK_RAILS,
  type KidsNetworkRail,
} from "../lib/kids-home";
import { applyBrowseFilters } from "../lib/tmdb-browse";

/** How long the router may wait for the first batch of titles before showing Home without them. */
const HOME_LOADER_TIMEOUT_MS = 3500;

/**
 * Home can render without this data (it fetches the titles itself and shows a skeleton), so a slow
 * or failed request must never hold up navigation. The router keeps the previous screen up until a
 * loader finishes; right after the app starts the network can be slow to wake, and the profile
 * screen used to sit there blank until the page was reloaded.
 */
async function loadHomeTitles(): Promise<Title[] | null> {
  // On the server the page must not wait for TMDB: that held the whole HTML back for up to
  // HOME_LOADER_TIMEOUT_MS on every launch, even when the person is sent to "Who's watching?".
  if (typeof window === "undefined") return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fetchTmdbTitles(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), HOME_LOADER_TIMEOUT_MS);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const Route = createFileRoute("/")({
  loader: loadHomeTitles,
  head: ({ loaderData }) => ({
    meta: [
      { title: "STREAM+ — Mobile Streaming" },
      {
        name: "description",
        content: "Discover cinematic movies, series, live TV, sports, and STREAM+ originals.",
      },
      { property: "og:title", content: "STREAM+ — Mobile Streaming" },
      {
        property: "og:description",
        content: "Discover cinematic movies, series, live TV, sports, and STREAM+ originals.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: loaderData?.[0]
      ? [
          {
            rel: "preload",
            as: "image",
            href: loaderData[0].backdrop ?? loaderData[0].image,
          },
        ]
      : [],
  }),
  component: HomeRoute,
});

/** The Cinema skin has its own phone Home; everything else (and desktop/TV) uses the classic one. */
function HomeRoute() {
  return useCinemaSkin() ? <CinemaHome /> : <StreamApp />;
}

type Title = {
  id: number;
  name: string;
  image: string;
  backdrop: string | null;
  type: string;
  detail: string;
  genres: string[];
  year: string;
  rating: string | null;
  mediaType: "movie" | "tv";
  maturity_rating?: string;
  kid_friendly?: boolean;
};

type TmdbResult = {
  id: number;
  title?: string;
  name?: string;
  media_type: "movie" | "tv";
  poster_path: string | null;
  backdrop_path: string | null;
  overview: string;
  genre_ids?: number[];
  first_air_date?: string;
  release_date?: string;
  vote_average?: number;
  adult?: boolean;
};

const tmdbGenres: Record<number, string> = {
  28: "Action",
  12: "Adventure",
  18: "Drama",
  27: "Horror",
  35: "Comedy",
  53: "Thriller",
  878: "Sci-Fi",
  14: "Fantasy",
  80: "Crime",
  9648: "Mystery",
  16: "Anime",
  10751: "Family",
  10762: "Kids",
};

export function isKidsTitle(title: Title) {
  return (
    title.kid_friendly === true ||
    title.genres.some((genre) => ["Animation", "Family", "Kids"].includes(genre))
  );
}

function mapTmdbTitles(items: TmdbResult[]): Title[] {
  return items
    .filter(
      (item) =>
        item.poster_path &&
        (item.media_type === "movie" || item.media_type === "tv" || !item.media_type),
    )
    .slice(0, 30)
    .map((item) => {
      const isTv = item.media_type === "tv";
      const kidFriendly =
        (item.genre_ids ?? []).some((id) => [16, 10751, 10762].includes(id)) && item.adult !== true;
      return {
        id: item.id,
        name: item.title ?? item.name ?? "Untitled",
        image: `https://image.tmdb.org/t/p/w780${item.poster_path}`,
        backdrop: item.backdrop_path
          ? `https://image.tmdb.org/t/p/w1280${item.backdrop_path}`
          : null,
        type: isTv ? "SERIES" : "FILM",
        detail: item.overview || "Now streaming on STREAM+",
        genres: (item.genre_ids ?? [])
          .map((id) => tmdbGenres[id])
          .filter((genre): genre is string => Boolean(genre))
          .slice(0, 3),
        year: (item.release_date ?? item.first_air_date ?? "").slice(0, 4) || "2026",
        rating: item.vote_average && item.vote_average > 0 ? item.vote_average.toFixed(1) : "8.4",
        mediaType: isTv ? "tv" : "movie",
        maturity_rating: kidFriendly ? "PG" : "NR",
        kid_friendly: kidFriendly,
      };
    });
}

async function fetchTmdbTitles(kidsOnly = false): Promise<Title[]> {
  if (kidsOnly) {
    const kidsParams = "with_genres=16|10751|10762";
    const [movies, series] = await Promise.all([
      discoverTmdbTitles(kidsParams, "movie"),
      discoverTmdbTitles(kidsParams, "tv"),
    ]);
    return [...movies, ...series]
      .filter(isKidsTitle)
      .sort((a, b) => Number(b.rating ?? 0) - Number(a.rating ?? 0));
  }
  const pages = await Promise.all(
    [1, 2].map((page) => tmdbFetch<{ results: TmdbResult[] }>("trending/all/week", { page })),
  );
  const uniqueResults = Array.from(
    new Map(
      pages
        .flatMap((page) => page.results)
        .filter(
          (item) => item.media_type === "movie" || item.media_type === "tv" || !item.media_type,
        )
        .map((item) => [`${item.media_type ?? "movie"}-${item.id}`, item]),
    ).values(),
  );
  return mapTmdbTitles(uniqueResults);
}

async function discoverTmdbTitles(
  params: string,
  mediaType: "movie" | "tv" = "movie",
): Promise<Title[]> {
  const data = await tmdbFetch<{ results: Omit<TmdbResult, "media_type">[] }>(
    `discover/${mediaType}`,
    {
      ...Object.fromEntries(new URLSearchParams(params)),
      sort_by: "popularity.desc",
      "vote_count.gte": 80,
    },
  );
  return mapTmdbTitles(data.results.map((item) => ({ ...item, media_type: mediaType })));
}

function StreamApp() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { activeProfile } = useProfiles();
  const { settings: activeProfileSettings } = useProfileSettings(activeProfile?.id);
  const kidsOnly = activeProfile?.isKids === true;
  const cinemaDesktop = useCinemaDesktop();
  const initialTitles = Route.useLoaderData();

  const {
    data: liveTitles = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["tmdb-trending", kidsOnly],
    queryFn: () => fetchTmdbTitles(kidsOnly),
    // `null` means the loader gave up; the query then fetches the titles itself.
    initialData: kidsOnly ? undefined : (initialTitles ?? undefined),
    staleTime: 1000 * 60 * 30,
  });

  const canShow = useCallback(
    (title: Title) => {
      if (!activeProfileSettings) return true;
      return isTitleAllowedForProfile(activeProfileSettings, {
        id: title.id,
        mediaType: title.mediaType,
        kidFriendly: title.kid_friendly === true || isKidsTitle(title),
        ...(title.rating ? { rating: title.rating } : {}),
      });
    },
    [activeProfileSettings],
  );
  const catalog = liveTitles.filter((title) => (!kidsOnly || isKidsTitle(title)) && canShow(title));

  const { data: anime = [] } = useQuery({
    queryKey: ["tmdb-category", "anime"],
    queryFn: () => discoverTmdbTitles("with_genres=16&with_original_language=ja", "tv"),
    staleTime: 1000 * 60 * 30,
  });
  const { data: action = [] } = useQuery({
    queryKey: ["tmdb-category", "action"],
    queryFn: () => discoverTmdbTitles("with_genres=28"),
    staleTime: 1000 * 60 * 30,
  });
  const { data: horror = [] } = useQuery({
    queryKey: ["tmdb-category", "horror"],
    queryFn: () => discoverTmdbTitles("with_genres=27"),
    staleTime: 1000 * 60 * 30,
  });
  const { data: sciFi = [] } = useQuery({
    queryKey: ["tmdb-category", "sci-fi"],
    queryFn: () => discoverTmdbTitles("with_genres=878"),
    staleTime: 1000 * 60 * 30,
  });
  const { data: ninetyMinute = [] } = useQuery({
    queryKey: ["tmdb-category", "90-minute"],
    queryFn: () => discoverTmdbTitles("with_runtime.gte=80&with_runtime.lte=100"),
    staleTime: 1000 * 60 * 30,
  });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        void navigate({ to: "/search" });
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [navigate]);

  // Continue Watching: whatever this profile opened last, newest first. Read from the same
  // account history the player and title page write to.
  const [recentlyWatched, setRecentlyWatched] = useState<LibraryEntry[]>([]);
  useEffect(() => {
    const refreshHistory = () =>
      void loadHistory().then((items) => {
        const hidden = activeProfileSettings?.hidden_continue_watching ?? [];
        setRecentlyWatched(
          items
            .filter((item) => !hidden.includes(`${item.mediaType}:${item.mediaId}`))
            .slice(0, 12),
        );
      });
    refreshHistory();
    window.addEventListener("streamplus:library-changed", refreshHistory);
    return () => window.removeEventListener("streamplus:library-changed", refreshHistory);
  }, [activeProfileSettings]);

  const handleRemoveHistory = (e: React.MouseEvent, item: LibraryEntry) => {
    e.stopPropagation();
    triggerHaptic("light");
    removeFromHistory(item.mediaId, item.mediaType);
    setRecentlyWatched((prev) =>
      prev.filter((i) => !(i.mediaId === item.mediaId && i.mediaType === item.mediaType)),
    );
  };

  const [activeTitle, setActiveTitle] = useState<Title | null>(null);
  const addonsOn = useNativePlayerEnabled();
  const goTo = useNavigate();
  // With "Use my own add-ons" on, Watch opens the title page's add-on source picker instead of
  // the regular server player.
  const openPlayer = (title: Title) => {
    if (addonsOn) {
      void goTo({
        to: "/title/$id/$type",
        params: { id: String(title.id), type: title.mediaType },
        search: { play: true },
      });
      return;
    }
    setActiveTitle(title);
  };
  const [heroIndex, setHeroIndex] = useState(0);
  const [savedTitles, setSavedTitles] = useState<Set<string>>(new Set());

  const visibleAnime = anime.filter((title) => (!kidsOnly || isKidsTitle(title)) && canShow(title));
  const visibleAction = action.filter(
    (title) => (!kidsOnly || isKidsTitle(title)) && canShow(title),
  );
  const visibleHorror = horror.filter(
    (title) => (!kidsOnly || isKidsTitle(title)) && canShow(title),
  );
  const visibleSciFi = sciFi.filter((title) => (!kidsOnly || isKidsTitle(title)) && canShow(title));
  const visibleNinetyMinute = ninetyMinute.filter(
    (title) => (!kidsOnly || isKidsTitle(title)) && canShow(title),
  );

  // Watchlist sync
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void loadWatchlist()
        .then((result) => {
          if (active) {
            setSavedTitles(
              new Set(
                result.status === "ready"
                  ? result.items.map((i) => `${i.mediaType}-${i.mediaId}`)
                  : [],
              ),
            );
          }
        })
        .catch((error: unknown) => console.error("Could not load watchlist:", error));
    };
    refresh();
    window.addEventListener("streamplus:library-changed", refresh);
    return () => {
      active = false;
      window.removeEventListener("streamplus:library-changed", refresh);
    };
  }, []);

  const toggleWatchlist = async (title: Title) => {
    triggerHaptic("light");
    const key = `${title.mediaType}-${title.id}`;
    const entry: LibraryEntry = {
      mediaId: String(title.id),
      mediaType: title.mediaType,
      title: title.name,
      posterPath: title.image.replace("https://image.tmdb.org/t/p/w780", ""),
    };

    const wasSaved = savedTitles.has(key);
    setSavedTitles((current) => {
      const next = new Set(current);
      if (wasSaved) next.delete(key);
      else next.add(key);
      return next;
    });
    try {
      const succeeded = wasSaved ? await removeFromWatchlist(entry) : await addToWatchlist(entry);
      if (!succeeded) throw new Error("No active profile is available.");
    } catch (error) {
      console.error("Could not update watchlist:", error);
      setSavedTitles((current) => {
        const next = new Set(current);
        if (wasSaved) next.add(key);
        else next.delete(key);
        return next;
      });
    }
  };

  const heroList = useMemo(() => catalog.slice(0, 5), [catalog]);
  const hero = heroList[heroIndex] ?? catalog[0];

  useEffect(() => {
    if (heroList.length < 2) return;
    const interval = window.setInterval(() => {
      setHeroIndex((current) => (current + 1) % heroList.length);
    }, 8000);
    return () => window.clearInterval(interval);
  }, [heroList.length]);

  if (!hero && isLoading) {
    return (
      <div className="app-canvas min-h-screen pb-28 text-foreground fade-up">
        <MobileHeader />
        <div className="px-5">
          <div className="skeleton h-[188px] w-full rounded-[28px]" />
          <div className="mt-4 flex justify-center gap-1.5">
            <div className="skeleton h-1.5 w-6 rounded-full" />
            <div className="skeleton size-1.5 rounded-full" />
            <div className="skeleton size-1.5 rounded-full" />
          </div>
        </div>
        <div className="mt-6 space-y-3 px-5">
          <div className="skeleton h-6 w-48 rounded-lg" />
          <div className="flex gap-3 overflow-hidden">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="skeleton aspect-[2/3] w-[34vw] min-w-[120px] max-w-[160px] shrink-0 rounded-2xl"
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!hero) {
    return (
      <div className="app-canvas min-h-screen pb-28 pt-[max(4rem,env(safe-area-inset-top))] text-center text-muted-foreground fade-up">
        {/* Continue Watching comes from the account, not TMDB, so it stays available. */}
        {!kidsOnly && recentlyWatched.length > 0 && (
          <div className="text-left">
            <ContinueWatchingRail
              title={t("Continue Watching")}
              items={recentlyWatched}
              onPlay={(item) => {
                triggerHaptic("medium");
                void navigate({
                  to: "/title/$id/$type",
                  params: { id: item.mediaId, type: item.mediaType === "tv" ? "tv" : "movie" },
                  search: { play: true },
                });
              }}
              onRemove={handleRemoveHistory}
            />
          </div>
        )}
        <div className="grid place-items-center px-6 py-16">
          <div>
            <p className="text-sm">
              {isError ? t("TMDB is temporarily unavailable.") : t("No titles found right now.")}
            </p>
            <Button variant="outline" className="mt-4" onClick={() => window.location.reload()}>
              {t("Retry")}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const recommended = catalog.slice(5, 19);
  const topSearchCandidates = catalog.slice(19, 24);
  const topSearches = topSearchCandidates.length >= 3 ? topSearchCandidates : catalog.slice(0, 5);

  if (cinemaDesktop) {
    return (
      <>
        <CinemaDesktopHome
          titles={heroList}
          index={heroIndex}
          onSelect={setHeroIndex}
          onWatch={(title) => {
            triggerHaptic("medium");
            openPlayer(title);
          }}
          isSaved={(title) => savedTitles.has(`${title.mediaType}-${title.id}`)}
          onToggleWatchlist={toggleWatchlist}
        />
        {activeTitle && (
          <StreamPlayerModal
            id={activeTitle.id}
            title={activeTitle.name}
            mediaType={activeTitle.mediaType}
            backdrop={activeTitle.backdrop ?? activeTitle.image}
            close={() => setActiveTitle(null)}
            isSaved={savedTitles.has(`${activeTitle.mediaType}-${activeTitle.id}`)}
            onToggleWatchlist={() => toggleWatchlist(activeTitle)}
          />
        )}
      </>
    );
  }

  return (
    <div className="app-canvas min-h-screen pb-32 text-foreground desk:pb-12 fade-up">
      <MobileHeader variant="home" />

      <main id="top" className="mx-auto max-w-7xl desk:max-w-none desk:px-3">
        <DesktopHero
          titles={heroList}
          index={heroIndex}
          onSelect={setHeroIndex}
          onWatch={(title) => {
            triggerHaptic("medium");
            openPlayer(title);
          }}
          isSaved={(title) => savedTitles.has(`${title.mediaType}-${title.id}`)}
          onToggleWatchlist={toggleWatchlist}
        />
        <HeroBanner
          titles={heroList}
          index={heroIndex}
          onSelect={setHeroIndex}
          // Phones: "Watch Now" opens the title's detail page (episodes, details, then Play).
          onWatch={(title) => {
            triggerHaptic("medium");
            void navigate({
              to: "/title/$id/$type",
              params: { id: String(title.id), type: title.mediaType === "tv" ? "tv" : "movie" },
            });
          }}
        />

        {/* Continue Watching Rail */}
        {!kidsOnly && recentlyWatched.length > 0 && (
          <ContinueWatchingRail
            title={t("Continue Watching")}
            items={recentlyWatched}
            onPlay={(item) => {
              triggerHaptic("medium");
              void navigate({
                to: "/title/$id/$type",
                params: { id: item.mediaId, type: item.mediaType === "tv" ? "tv" : "movie" },
                search: { play: true },
              });
            }}
            onRemove={handleRemoveHistory}
          />
        )}

        <div className="mt-7 space-y-8 sm:space-y-12">
          <TitleRail
            title={t("Recommended for you")}
            items={recommended}
            seeMoreHref="/explore"
            savedTitles={savedTitles}
            onToggleWatchlist={toggleWatchlist}
          />

          <TopSearches
            items={topSearches}
            onPlay={(title) => {
              triggerHaptic("medium");
              openPlayer(title);
            }}
          />

          {/* Trending Now */}
          <div id="trending-section">
            <TitleRail
              title={t("Trending Now")}
              items={catalog.slice(0, 14)}
              seeMoreHref="/explore"
              savedTitles={savedTitles}
              onToggleWatchlist={toggleWatchlist}
            />
          </div>

          {/* Top 10 on STREAM+ */}
          <div id="top10-section">
            <TopTen items={catalog} savedTitles={savedTitles} onToggleWatchlist={toggleWatchlist} />
          </div>

          {/* Kids: Disney, Nickelodeon, Cartoon Network…  Everyone else: Netflix, Prime, Hulu, Marvel… */}
          {(kidsOnly ? KIDS_NETWORK_RAILS : ADULT_NETWORK_RAILS).map((rail) => (
            <KidsNetworkTitleRail
              key={rail.key}
              rail={rail}
              kidsOnly={kidsOnly}
              canShow={canShow}
              savedTitles={savedTitles}
              onToggleWatchlist={toggleWatchlist}
            />
          ))}

          {/* Action Movies */}
          <div id="action-section">
            <TitleRail
              title={t("Action & Adventure")}
              items={visibleAction}
              seeMoreHref="/movies"
              savedTitles={savedTitles}
              onToggleWatchlist={toggleWatchlist}
            />
          </div>

          {/* Spotlight Features — wide backdrop rail */}
          <section>
            <SectionHeading title={t("Spotlight Features")} />
            <div className="touch-rail no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-2 [scrollbar-width:none]">
              {catalog.slice(12, 20).map((item) => {
                const mediaKind = item.mediaType === "tv" ? "tv" : "movie";
                return (
                  <Link
                    key={item.id}
                    to="/title/$id/$type"
                    params={{ id: String(item.id), type: mediaKind }}
                    onClick={() => triggerHaptic("light")}
                    className="group relative block aspect-video w-[78vw] max-w-[340px] shrink-0 snap-start overflow-hidden rounded-3xl bg-surface shadow-[var(--shadow-card)] transition-all active:scale-[0.98]"
                  >
                    <img
                      src={item.backdrop ?? item.image}
                      alt={item.name}
                      loading="lazy"
                      className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                    <div className="absolute bottom-3 left-4 right-4">
                      <span className="rounded-full bg-primary px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-primary-foreground">
                        {t("Exclusive")}
                      </span>
                      <h3 className="mt-1.5 truncate font-display text-base font-bold text-white">
                        {item.name}
                      </h3>
                      <p className="truncate text-[11px] text-white/70">
                        {item.year} • {item.genres.map((genre) => t(genre)).join(" • ")}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>

          {/* Sci-Fi */}
          <div id="scifi-section">
            <TitleRail
              title={t("Sci-Fi & Cyberpunk")}
              items={visibleSciFi}
              seeMoreHref="/explore"
              savedTitles={savedTitles}
              onToggleWatchlist={toggleWatchlist}
            />
          </div>

          {/* Anime & Animation */}
          <div id="anime-section">
            <TitleRail
              title={t("Top Anime Series")}
              items={visibleAnime}
              seeMoreHref="/series"
              savedTitles={savedTitles}
              onToggleWatchlist={toggleWatchlist}
            />
          </div>

          {/* Horror */}
          <div id="horror-section">
            <TitleRail
              title={t("Horror & Thrillers")}
              items={visibleHorror}
              seeMoreHref="/explore"
              savedTitles={savedTitles}
              onToggleWatchlist={toggleWatchlist}
            />
          </div>

          {/* 90-Minute Movies */}
          <TitleRail
            title={t("90-Minute Crazy Movies")}
            items={visibleNinetyMinute}
            seeMoreHref="/movies"
            savedTitles={savedTitles}
            onToggleWatchlist={toggleWatchlist}
          />
        </div>
      </main>

      {/* Stream Player Modal */}
      {activeTitle && (
        <StreamPlayerModal
          id={activeTitle.id}
          title={activeTitle.name}
          mediaType={activeTitle.mediaType}
          backdrop={activeTitle.backdrop ?? activeTitle.image}
          close={() => setActiveTitle(null)}
          isSaved={savedTitles.has(`${activeTitle.mediaType}-${activeTitle.id}`)}
          onToggleWatchlist={() => toggleWatchlist(activeTitle)}
        />
      )}
    </div>
  );
}

/* ── Hero banner: violet card with the featured title, dots below ─────────── */
function HeroBanner({
  titles,
  index,
  onSelect,
  onWatch,
}: {
  titles: Title[];
  index: number;
  onSelect: (index: number) => void;
  onWatch: (title: Title) => void;
}) {
  const { t } = useTranslation();
  const track = useRef<HTMLDivElement>(null);
  const settling = useRef(false);

  // Dots and swipes stay in step: choosing a dot scrolls the track, and scrolling picks the dot.
  useEffect(() => {
    const element = track.current;
    const slide = element?.children[index] as HTMLElement | undefined;
    if (!element || !slide) return;
    const target = slide.offsetLeft - (element.clientWidth - slide.clientWidth) / 2;
    if (Math.abs(element.scrollLeft - target) > 4) {
      settling.current = true;
      element.scrollTo({ left: target, behavior: "smooth" });
      window.setTimeout(() => (settling.current = false), 450);
    }
  }, [index, titles.length]);

  if (titles.length === 0) return null;

  const onScroll = () => {
    const element = track.current;
    if (!element || settling.current) return;
    const center = element.scrollLeft + element.clientWidth / 2;
    let best = 0;
    let distance = Infinity;
    Array.from(element.children).forEach((child, idx) => {
      const slide = child as HTMLElement;
      const gap = Math.abs(slide.offsetLeft + slide.clientWidth / 2 - center);
      if (gap < distance) {
        distance = gap;
        best = idx;
      }
    });
    if (best !== index) onSelect(best);
  };

  return (
    <section aria-label={t("Featured titles")} className="desk:hidden">
      <div
        ref={track}
        onScroll={onScroll}
        className="touch-rail no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto px-[7vw] [scrollbar-width:none]"
      >
        {titles.map((hero, idx) => (
          <div
            key={hero.id}
            className={`relative aspect-[16/10] w-[86vw] max-w-[620px] shrink-0 snap-center overflow-hidden rounded-[28px] bg-surface shadow-[var(--shadow-card)] ring-1 ring-foreground/10 transition-opacity duration-300 ${
              idx === index ? "opacity-100" : "opacity-60"
            }`}
          >
            <img
              src={hero.backdrop ?? hero.image}
              alt=""
              loading={idx === index ? "eager" : "lazy"}
              className="size-full object-cover"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent"
            />
            <Link
              to="/title/$id/$type"
              params={{ id: String(hero.id), type: hero.mediaType === "tv" ? "tv" : "movie" }}
              onClick={() => triggerHaptic("light")}
              aria-label={t("View details for {name}", { name: hero.name })}
              className="absolute inset-0 z-10"
            />
            <div className="force-dark pointer-events-none absolute inset-x-4 bottom-4 z-20 flex items-end justify-between gap-3">
              <div className="min-w-0">
                <h1 className="line-clamp-1 font-display text-xl font-bold leading-tight text-white">
                  {hero.name}
                </h1>
                <p className="mt-0.5 truncate text-xs text-white/70">
                  {[hero.year, hero.genres[0] ? t(hero.genres[0]) : null].filter(Boolean).join("  •  ")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onWatch(hero)}
                aria-label={t("Watch Now")}
                className="pointer-events-auto flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-black shadow-sm transition active:scale-90"
              >
                <Play className="size-4 fill-current" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div
        className="mt-3 flex items-center justify-center"
        role="tablist"
        aria-label={t("Choose a featured title")}
      >
        {titles.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={idx === index}
            aria-label={t("Show {name}", { name: item.name })}
            onClick={() => {
              triggerHaptic("selection");
              onSelect(idx);
            }}
            className="flex items-center justify-center px-1"
          >
            <span
              className={`block size-1.5 rounded-full transition-all duration-300 ${
                idx === index ? "scale-125 bg-foreground" : "bg-foreground/25"
              }`}
            />
          </button>
        ))}
      </div>
    </section>
  );
}

/* ── Section heading: bold title with a violet "See All" ──────────────────── */
function SectionHeading({
  title,
  seeMoreHref,
  seeMoreRail,
  children,
}: {
  title: string;
  seeMoreHref?: string | undefined;
  /** Opens that Home rail's own list on the Explore route. */
  seeMoreRail?: string | undefined;
  children?: React.ReactNode | undefined;
}) {
  const { t } = useTranslation();
  return (
    <div className="mb-3 flex items-center justify-between gap-3 px-5">
      <h2 className="min-w-0 truncate font-display text-xl font-bold tracking-tight text-foreground desk:text-3xl">
        {t(title)}
      </h2>
      <div className="flex shrink-0 items-center gap-3">
        {children}
        {(seeMoreHref || seeMoreRail) && (
          <Link
            {...(seeMoreRail
              ? { to: "/explore", search: { rail: seeMoreRail } }
              : { to: seeMoreHref ?? "/" })}
            className="text-sm font-medium text-muted-foreground transition hover:opacity-80 desk:rounded-full desk:bg-foreground/[0.08] desk:px-5 desk:py-2.5 desk:text-foreground desk:hover:bg-foreground/[0.14] desk:hover:opacity-100"
          >
            {t("See All")}
          </Link>
        )}
      </div>
    </div>
  );
}

/* ── Title rail: horizontally scrolling poster cards ──────────────────────── */
function TitleRail({
  title,
  items,
  seeMoreHref,
  seeMoreRail,
  savedTitles,
  onToggleWatchlist,
}: {
  title: string;
  items: Title[];
  seeMoreHref?: string;
  seeMoreRail?: string;
  savedTitles?: Set<string>;
  onToggleWatchlist?: (title: Title) => void;
}) {
  const { t } = useTranslation();
  const railRef = useRef<HTMLDivElement>(null);
  const scroll = (direction: number) => {
    railRef.current?.scrollBy({
      left: railRef.current.clientWidth * 0.75 * direction,
      behavior: "smooth",
    });
  };

  if (items.length === 0) return null;

  return (
    <section>
      <SectionHeading title={title} seeMoreHref={seeMoreHref} seeMoreRail={seeMoreRail}>
        <div className="hidden gap-1 sm:flex">
          <Button
            variant="ghost"
            size="icon"
            className="size-8 rounded-full bg-foreground/5 hover:bg-foreground/10"
            aria-label={t("Scroll left")}
            onClick={() => scroll(-1)}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-8 rounded-full bg-foreground/5 hover:bg-foreground/10"
            aria-label={t("Scroll right")}
            onClick={() => scroll(1)}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </SectionHeading>

      <div
        ref={railRef}
        className="touch-rail no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-3 pt-1 [scrollbar-width:none]"
      >
        {items.map((item) => (
          <TitleCard
            key={item.id}
            title={item}
            isSaved={savedTitles?.has(`${item.mediaType}-${item.id}`)}
            onToggleWatchlist={onToggleWatchlist}
          />
        ))}
      </div>
    </section>
  );
}

/* ── Title card: rounded poster with name and genres underneath ───────────── */
function TitleCard({
  title,
  isSaved,
  onToggleWatchlist,
}: {
  title: Title;
  isSaved?: boolean | undefined;
  onToggleWatchlist?: ((title: Title) => void) | undefined;
}) {
  const { t } = useTranslation();
  const mediaKind = title.mediaType === "tv" ? "tv" : "movie";
  const kindLabel = title.mediaType === "tv" ? t("Series") : t("Movie");

  return (
    <div className="stream-title-card group relative w-[44vw] min-w-[150px] max-w-[200px] shrink-0 snap-start text-left sm:w-[190px] sm:max-w-none desk:w-[15rem]! desk:max-w-none">
      <div className="poster-card relative aspect-[5/6] w-full overflow-hidden rounded-[26px] bg-surface ring-1 ring-foreground/10 desk:aspect-[3/4] desk:rounded-[1.75rem]">
        <Link
          to="/title/$id/$type"
          params={{ id: String(title.id), type: mediaKind }}
          onClick={() => triggerHaptic("light")}
          className="block size-full"
        >
          <img
            src={title.image}
            alt={title.name}
            loading="lazy"
            className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
          {/* Phones: rating pill on the poster */}
          {title.rating && (
            <span className="force-dark absolute right-2.5 top-2.5 flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-xs font-bold text-white backdrop-blur-md desk:hidden">
              <Star className="size-3.5 fill-yellow-400 text-yellow-400" />
              {Number(title.rating).toFixed(2)}
            </span>
          )}
          {/* Desktop and TV: details sit on the artwork, like the featured card */}
          <div
            aria-hidden="true"
            className="force-dark absolute inset-0 hidden bg-gradient-to-t from-black/90 via-black/25 to-black/35 desk:block"
          />
          <span className="force-dark absolute left-3.5 top-3.5 hidden rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white backdrop-blur-md desk:block">
            {title.genres[0] ? t(title.genres[0]) : kindLabel}
          </span>
          <div className="force-dark absolute inset-x-4 bottom-4 hidden items-end justify-between gap-3 desk:flex">
            <div className="min-w-0">
              <p className="line-clamp-2 break-words font-display text-base font-bold leading-tight text-white">
                {title.name}
              </p>
              <p className="mt-1 truncate text-xs text-white/70">
                {[title.year, title.rating ? `★ ${title.rating}` : null]
                  .filter(Boolean)
                  .join("  •  ")}
              </p>
            </div>
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-black">
              <Play className="size-4 fill-current" />
            </span>
          </div>
        </Link>

        {/* Quick add on hover */}
        {onToggleWatchlist && (
          <div className="absolute bottom-2 right-2 z-10 flex items-center gap-1.5 opacity-0 transition-all duration-200 focus-within:opacity-100 group-hover:opacity-100 desk:bottom-auto desk:right-3 desk:top-3">
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                triggerHaptic("selection");
                onToggleWatchlist(title);
              }}
              title={isSaved ? t("Remove from Watchlist") : t("Add to Watchlist")}
              className={`flex size-8 items-center justify-center rounded-full transition-all active:scale-90 ${
                isSaved
                  ? "bg-primary text-primary-foreground"
                  : "bg-black/70 text-white hover:bg-black/90"
              }`}
            >
              {isSaved ? (
                <Check className="size-3.5" />
              ) : (
                <WatchlistIconComp className="size-3.5" />
              )}
            </button>
          </div>
        )}
      </div>

      <div className="mt-3 flex items-start justify-between gap-2 desk:hidden">
        <div className="min-w-0">
          <Link
            to="/title/$id/$type"
            params={{ id: String(title.id), type: mediaKind }}
            onClick={() => triggerHaptic("light")}
            className="block truncate text-base font-bold text-foreground transition hover:text-primary"
          >
            {title.name}
          </Link>
          <p className="mt-0.5 truncate text-sm text-muted-foreground">{title.year || kindLabel}</p>
        </div>
        <Link
          to="/title/$id/$type"
          params={{ id: String(title.id), type: mediaKind }}
          onClick={() => triggerHaptic("light")}
          aria-label={t("View details for {name}", { name: title.name })}
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground/[0.1] text-foreground transition active:scale-90"
        >
          <Play className="size-3.5 fill-current" />
        </Link>
      </div>
    </div>
  );
}

/* ── Top searches: thumbnail rows with a play button ──────────────────────── */
function TopSearches({ items, onPlay }: { items: Title[]; onPlay: (title: Title) => void }) {
  const { t } = useTranslation();
  if (items.length === 0) return null;

  return (
    <section>
      <SectionHeading title={t("Top Searches")} seeMoreHref="/top-searches" />
      <ul className="space-y-3 px-5">
        {items.map((title) => (
          <li key={title.id} className="flex items-center gap-4">
            <Link
              to="/title/$id/$type"
              params={{ id: String(title.id), type: title.mediaType === "tv" ? "tv" : "movie" }}
              onClick={() => triggerHaptic("light")}
              className="flex min-w-0 flex-1 items-center gap-4"
            >
              <div className="aspect-[16/10] w-[38%] max-w-[190px] shrink-0 overflow-hidden rounded-2xl bg-surface shadow-[var(--shadow-card)]">
                <img
                  src={title.backdrop ?? title.image}
                  alt=""
                  loading="lazy"
                  className="size-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <p className="truncate text-[17px] font-bold text-foreground">{title.name}</p>
                <p className="mt-0.5 truncate text-sm text-muted-foreground">
                  {title.genres
                    .slice(0, 2)
                    .map((genre) => t(genre))
                    .join(", ") ||
                    `${title.year} • ${title.mediaType === "tv" ? t("Series") : t("Movie")}`}
                </p>
              </div>
            </Link>
            <button
              type="button"
              aria-label={t("Play {name}", { name: title.name })}
              onClick={() => onPlay(title)}
              className="flex size-11 shrink-0 items-center justify-center rounded-full text-foreground transition hover:text-primary active:scale-90"
            >
              <CirclePlay className="size-9" strokeWidth={1.6} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ── Kids: one rail per studio or channel ─────────────────────────────────── */
function KidsNetworkTitleRail({
  rail,
  kidsOnly,
  canShow,
  savedTitles,
  onToggleWatchlist,
}: {
  rail: KidsNetworkRail;
  kidsOnly: boolean;
  canShow: (title: Title) => boolean;
  savedTitles: Set<string>;
  onToggleWatchlist: (title: Title) => void;
}) {
  const { t } = useTranslation();
  const { data = [] } = useQuery({
    queryKey: ["kids-home", "network", rail.key],
    queryFn: () => fetchKidsNetwork(rail),
    staleTime: 1000 * 60 * 30,
  });
  const items: Title[] = applyBrowseFilters(data, { allowMature: true, kidsOnly })
    .map((item) => ({
      id: item.id,
      name: item.name,
      image: item.poster ?? "",
      backdrop: item.backdrop,
      type: item.type,
      detail: "",
      genres: item.genres,
      year: item.year,
      rating: item.rating ?? null,
      mediaType: item.type,
    }))
    .filter(canShow)
    .slice(0, 14);
  return (
    <TitleRail
      title={t(rail.label)}
      items={items}
      seeMoreRail={rail.key}
      savedTitles={savedTitles}
      onToggleWatchlist={onToggleWatchlist}
    />
  );
}

/* ── Top 10 (bold ranking numerals beside each poster) ────────────────────── */
function TopTen({
  items,
  savedTitles,
  onToggleWatchlist,
}: {
  items: Title[];
  savedTitles?: Set<string>;
  onToggleWatchlist?: (title: Title) => void;
}) {
  const { t } = useTranslation();
  return (
    <section>
      <SectionHeading title={t("Top 10 Today")} />
      <div className="touch-rail no-scrollbar flex snap-x snap-mandatory gap-1 overflow-x-auto px-5 pb-3 pt-2 [scrollbar-width:none]">
        {items.slice(0, 10).map((title, index) => {
          const mediaKind = title.mediaType === "tv" ? "tv" : "movie";
          const isSaved = savedTitles?.has(`${title.mediaType}-${title.id}`);
          return (
            <div
              key={title.id}
              className="group relative flex h-44 w-[48vw] min-w-[180px] max-w-[220px] shrink-0 snap-start items-end transition-transform"
            >
              <span className="top10-number -mr-5 shrink-0 translate-y-2">{index + 1}</span>

              <div className="poster-card relative z-10 aspect-[2/3] h-40 w-28 shrink-0 overflow-hidden bg-surface">
                <Link
                  to="/title/$id/$type"
                  params={{ id: String(title.id), type: mediaKind }}
                  onClick={() => triggerHaptic("light")}
                  className="block size-full"
                >
                  <img
                    src={title.image}
                    alt={title.name}
                    loading="lazy"
                    className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </Link>

                {onToggleWatchlist && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      triggerHaptic("selection");
                      onToggleWatchlist(title);
                    }}
                    title={isSaved ? t("In Watchlist") : t("Add to Watchlist")}
                    className={`absolute bottom-2 right-2 flex size-7 items-center justify-center rounded-full opacity-0 transition-all duration-200 group-hover:opacity-100 ${
                      isSaved
                        ? "bg-primary text-primary-foreground"
                        : "bg-black/70 text-white hover:bg-black"
                    }`}
                  >
                    {isSaved ? (
                      <Check className="size-3" />
                    ) : (
                      <WatchlistIconComp className="size-3" />
                    )}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ── Continue Watching rail (landscape cards with progress) ───────────────── */
function ContinueWatchingRail({
  items,
  onPlay,
  onRemove,
  title = "Continue Watching",
}: {
  items: LibraryEntry[];
  onPlay: (item: LibraryEntry) => void;
  onRemove: (e: React.MouseEvent, item: LibraryEntry) => void;
  title?: string;
}) {
  const { t } = useTranslation();
  return (
    <section className="fade-up mt-7">
      <SectionHeading title={title} />
      <div className="touch-rail no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-3 pt-1 [scrollbar-width:none]">
        {items.map((item) => {
          const posterUrl = item.posterPath
            ? item.posterPath.startsWith("http")
              ? item.posterPath
              : `https://image.tmdb.org/t/p/w500${item.posterPath}`
            : null;

          return (
            <div
              key={`${item.mediaType}-${item.mediaId}`}
              onClick={() => onPlay(item)}
              className="continue-card group relative w-[64vw] min-w-[230px] max-w-[290px] shrink-0 cursor-pointer snap-start"
            >
              <div className="relative aspect-video w-full overflow-hidden bg-muted">
                {posterUrl ? (
                  <img
                    src={posterUrl}
                    alt={item.title}
                    loading="lazy"
                    className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex size-full items-center justify-center p-3 text-center text-xs text-muted-foreground">
                    {item.title}
                  </div>
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />

                <button
                  type="button"
                  onClick={(e) => onRemove(e, item)}
                  aria-label={t("Remove from continue watching")}
                  className="absolute left-2 top-2 z-10 flex size-7 items-center justify-center rounded-full bg-black/50 text-white/70 backdrop-blur-sm transition hover:bg-black/80 hover:text-white"
                >
                  <X className="size-3.5" />
                </button>

                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="flex size-12 items-center justify-center rounded-full bg-white/90 text-primary shadow-lg transition-transform active:scale-90 group-hover:scale-110">
                    <Play className="size-5 translate-x-0.5 fill-current" />
                  </div>
                </div>
              </div>

              <div className="p-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="truncate text-sm font-bold text-foreground">{item.title}</h3>
                  <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {item.mediaType === "tv" ? t("Series") : t("Movie")}
                  </span>
                </div>
                {item.mediaType === "tv" && item.season && item.episode && (
                  <p className="mt-1 text-xs font-semibold text-primary">
                    {t("Resume S{season} E{episode}", {
                      season: item.season,
                      episode: item.episode,
                    })}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
