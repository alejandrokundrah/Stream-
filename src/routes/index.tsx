import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  CirclePlay,
  Flame,
  Orbit,
  Play,
  Search,
  Skull,
  Sparkles,
  Trophy,
  X,
  Zap,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { tmdbFetch } from "../lib/tmdb-client";
import {
  addToWatchlist,
  loadHistory,
  loadWatchlist,
  removeFromHistory,
  removeFromWatchlist,
  usesDeviceLibrary,
  type LibraryEntry,
} from "../lib/library";
import { triggerHaptic } from "../lib/haptics";
import { MobileHeader } from "../components/MobileHeader";
import { StreamPlayerModal } from "../components/StreamPlayerModal";
import { useProfiles } from "../lib/profiles";
import { isTitleAllowedForProfile, useProfileSettings } from "../lib/settings";

export const Route = createFileRoute("/")({
  loader: () => fetchTmdbTitles(),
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
  component: StreamApp,
});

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

async function searchTmdbTitles(query: string): Promise<Title[]> {
  const data = await tmdbFetch<{ results: TmdbResult[] }>("search/multi", { query });
  return mapTmdbTitles(
    data.results.filter((item) => item.media_type === "movie" || item.media_type === "tv"),
  );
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
  const navigate = useNavigate();
  const onDevice = usesDeviceLibrary();
  const { activeProfile } = useProfiles();
  const { settings: activeProfileSettings } = useProfileSettings(activeProfile?.id);
  const kidsOnly = activeProfile?.isKids === true;
  const initialTitles = Route.useLoaderData();

  const {
    data: liveTitles = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["tmdb-trending", kidsOnly],
    queryFn: () => fetchTmdbTitles(kidsOnly),
    initialData: kidsOnly ? undefined : initialTitles,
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

  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Continue Watching (recently played titles)
  const [recentlyWatched, setRecentlyWatched] = useState<LibraryEntry[]>([]);
  useEffect(() => {
    const refreshHistory = () =>
      void loadHistory().then((items) => {
        const hidden = activeProfileSettings?.hiddenContinueWatching ?? [];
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

  const { data: searchTitles = [], isFetching: isSearching } = useQuery({
    queryKey: ["tmdb-search", normalizedQuery],
    queryFn: () => searchTmdbTitles(normalizedQuery),
    enabled: normalizedQuery.length >= 2,
    staleTime: 1000 * 60 * 10,
  });

  const [activeTitle, setActiveTitle] = useState<Title | null>(null);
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
    void loadWatchlist().then((result) => {
      if (result.status === "ready") {
        setSavedTitles(new Set(result.items.map((i) => `${i.mediaType}-${i.mediaId}`)));
      }
    });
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

    setSavedTitles((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
        void removeFromWatchlist(entry);
      } else {
        next.add(key);
        void addToWatchlist(entry);
      }
      return next;
    });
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

  const results = useMemo(() => {
    if (normalizedQuery.length >= 2)
      return searchTitles.filter((title) => (!kidsOnly || isKidsTitle(title)) && canShow(title));
    if (!normalizedQuery) return catalog;
    const normalized = normalizedQuery.toLowerCase();
    return catalog.filter((title) =>
      [title.name, title.type, title.year, ...title.genres]
        .join(" ")
        .toLowerCase()
        .includes(normalized),
    );
  }, [catalog, canShow, kidsOnly, normalizedQuery, searchTitles]);

  const quickFilters = [
    { label: "Trending", icon: Flame, color: "text-amber-500", targetId: "trending-section" },
    { label: "Top 10", icon: Trophy, color: "text-yellow-400", targetId: "top10-section" },
    { label: "Action", icon: Zap, color: "text-rose-500", targetId: "action-section" },
    { label: "Sci-Fi", icon: Orbit, color: "text-cyan-400", targetId: "scifi-section" },
    { label: "Anime", icon: Sparkles, color: "text-purple-400", targetId: "anime-section" },
    { label: "Horror", icon: Skull, color: "text-red-400", targetId: "horror-section" },
  ];

  const scrollToSection = (id: string) => {
    triggerHaptic("selection");
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  if (!hero && isLoading) {
    return (
      <div className="app-canvas min-h-screen pb-28 text-foreground">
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
      <div className="app-canvas grid min-h-screen place-items-center px-6 text-center text-muted-foreground">
        <div>
          <p className="text-sm">
            {isError ? "TMDB is temporarily unavailable." : "No titles found right now."}
          </p>
          <Button variant="outline" className="mt-4" onClick={() => window.location.reload()}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  const recommended = catalog.slice(5, 19);
  const topSearchCandidates = catalog.slice(19, 24);
  const topSearches = topSearchCandidates.length >= 3 ? topSearchCandidates : catalog.slice(0, 5);

  return (
    <div className="app-canvas min-h-screen pb-28 text-foreground md:pb-12">
      <MobileHeader onOpenSearch={() => setSearchOpen(true)} />

      <main id="top" className="mx-auto max-w-7xl">
        <HeroBanner
          titles={heroList}
          index={heroIndex}
          onSelect={setHeroIndex}
          onWatch={(title) => {
            triggerHaptic("medium");
            setActiveTitle(title);
          }}
        />

        {/* Continue Watching Rail */}
        {!kidsOnly && recentlyWatched.length > 0 && (
          <ContinueWatchingRail
            items={recentlyWatched}
            onPlay={(item) => {
              triggerHaptic("medium");
              navigate({
                to: "/title/$id/$type",
                params: { id: item.mediaId, type: item.mediaType === "tv" ? "tv" : "movie" },
              });
            }}
            onRemove={handleRemoveHistory}
          />
        )}

        <div className="mt-7 space-y-8 sm:space-y-12">
          <TitleRail
            title="Recommended for you"
            items={recommended}
            seeMoreHref="/explore"
            savedTitles={savedTitles}
            onToggleWatchlist={toggleWatchlist}
          />

          <TopSearches
            items={topSearches}
            onPlay={(title) => {
              triggerHaptic("medium");
              setActiveTitle(title);
            }}
          />

          {/* Jump chips for the genre rails below */}
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-5 [scrollbar-width:none]">
            {quickFilters.map((filter) => {
              const Icon = filter.icon;
              return (
                <button
                  key={filter.label}
                  type="button"
                  onClick={() => scrollToSection(filter.targetId)}
                  className="flex shrink-0 items-center gap-1.5 rounded-full bg-surface px-4 py-2 text-sm font-medium text-foreground/70 shadow-[0_0_0_1px_var(--border)] transition-all hover:text-foreground active:scale-95"
                >
                  <Icon className={`size-4 ${filter.color}`} />
                  {filter.label}
                </button>
              );
            })}
          </div>

          {/* Trending Now */}
          <div id="trending-section">
            <TitleRail
              title="Trending Now"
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

          {/* Action Movies */}
          <div id="action-section">
            <TitleRail
              title="Action & Adventure"
              items={visibleAction}
              seeMoreHref="/movies"
              savedTitles={savedTitles}
              onToggleWatchlist={toggleWatchlist}
            />
          </div>

          {/* Spotlight Features — wide backdrop rail */}
          <section>
            <SectionHeading title="Spotlight Features" />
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
                        Exclusive
                      </span>
                      <h3 className="mt-1.5 truncate font-display text-base font-bold text-white">
                        {item.name}
                      </h3>
                      <p className="truncate text-[11px] text-white/70">
                        {item.year} • {item.genres.join(" • ")}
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
              title="Sci-Fi & Cyberpunk"
              items={visibleSciFi}
              seeMoreHref="/explore"
              savedTitles={savedTitles}
              onToggleWatchlist={toggleWatchlist}
            />
          </div>

          {/* Anime & Animation */}
          <div id="anime-section">
            <TitleRail
              title="Top Anime Series"
              items={visibleAnime}
              seeMoreHref="/series"
              savedTitles={savedTitles}
              onToggleWatchlist={toggleWatchlist}
            />
          </div>

          {/* Horror */}
          <div id="horror-section">
            <TitleRail
              title="Horror & Thrillers"
              items={visibleHorror}
              seeMoreHref="/explore"
              savedTitles={savedTitles}
              onToggleWatchlist={toggleWatchlist}
            />
          </div>

          {/* 90-Minute Movies */}
          <TitleRail
            title="90-Minute Crazy Movies"
            items={visibleNinetyMinute}
            seeMoreHref="/movies"
            savedTitles={savedTitles}
            onToggleWatchlist={toggleWatchlist}
          />
        </div>
      </main>

      {/* Search Overlay */}
      {searchOpen && (
        <SearchOverlay
          query={query}
          setQuery={setQuery}
          results={results}
          isSearching={isSearching}
          close={() => {
            setSearchOpen(false);
            setQuery("");
          }}
        />
      )}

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
  const touchStartX = useRef<number | null>(null);
  const hero = titles[index] ?? titles[0];
  if (!hero) return null;

  const kind = hero.mediaType === "tv" ? "series" : "movies";
  const go = (delta: number) => {
    if (titles.length < 2) return;
    triggerHaptic("selection");
    onSelect((index + delta + titles.length) % titles.length);
  };

  return (
    <section aria-label="Featured titles" className="px-5">
      <div
        className="relative isolate h-[188px] overflow-hidden rounded-[28px] bg-primary text-primary-foreground shadow-[0_18px_40px_-20px_var(--primary)] sm:h-[260px] md:h-[340px]"
        onTouchStart={(event) => {
          touchStartX.current = event.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(event) => {
          const start = touchStartX.current;
          touchStartX.current = null;
          const end = event.changedTouches[0]?.clientX;
          if (start === null || end === undefined) return;
          if (Math.abs(end - start) > 40) go(end < start ? 1 : -1);
        }}
      >
        <img
          key={hero.id}
          src={hero.backdrop ?? hero.image}
          alt=""
          className="absolute inset-y-0 right-0 h-full w-[64%] animate-in fade-in object-cover object-center duration-500 [mask-image:linear-gradient(to_right,transparent,black_48%)]"
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-24 right-[16%] size-48 rounded-full border-2 border-white/80 sm:size-64"
        />

        <Link
          to="/title/$id/$type"
          params={{ id: String(hero.id), type: hero.mediaType === "tv" ? "tv" : "movie" }}
          onClick={() => triggerHaptic("light")}
          aria-label={`View details for ${hero.name}`}
          className="absolute inset-0 z-10"
        />

        <div className="pointer-events-none relative z-20 flex h-full max-w-[62%] flex-col justify-center gap-2.5 p-5 sm:gap-4 sm:p-8 md:p-12">
          <h1 className="font-display text-[22px] font-bold leading-tight sm:text-4xl md:text-5xl">
            Watch popular {kind}
            <span className="mt-0.5 line-clamp-2 block">{hero.name}</span>
          </h1>
          <p className="line-clamp-2 text-xs text-primary-foreground/75 sm:text-base">
            {hero.detail}
          </p>
          <button
            type="button"
            onClick={() => onWatch(hero)}
            className="pointer-events-auto mt-1 w-fit rounded-full bg-white px-5 py-2 text-sm font-semibold text-primary shadow-sm transition active:scale-95 sm:px-8 sm:py-3 sm:text-base"
          >
            Watch Now
          </button>
        </div>
      </div>

      <div
        className="flex items-center justify-center"
        role="tablist"
        aria-label="Choose a featured title"
      >
        {titles.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={idx === index}
            aria-label={`Show ${item.name}`}
            onClick={() => {
              triggerHaptic("selection");
              onSelect(idx);
            }}
            className="flex items-center justify-center px-1"
          >
            <span
              className={`block h-1.5 rounded-full transition-all duration-300 ${
                idx === index ? "w-6 bg-primary" : "w-1.5 bg-foreground/20"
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
  children,
}: {
  title: string;
  seeMoreHref?: string | undefined;
  children?: React.ReactNode | undefined;
}) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3 px-5">
      <h2 className="min-w-0 truncate font-display text-xl font-bold tracking-tight text-foreground">
        {title}
      </h2>
      <div className="flex shrink-0 items-center gap-3">
        {children}
        {seeMoreHref && (
          <Link
            to={seeMoreHref}
            className="text-sm font-medium text-primary transition hover:opacity-80"
          >
            See All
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
  savedTitles,
  onToggleWatchlist,
}: {
  title: string;
  items: Title[];
  seeMoreHref?: string;
  savedTitles?: Set<string>;
  onToggleWatchlist?: (title: Title) => void;
}) {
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
      <SectionHeading title={title} seeMoreHref={seeMoreHref}>
        <div className="hidden gap-1 sm:flex">
          <Button
            variant="ghost"
            size="icon"
            className="size-8 rounded-full bg-foreground/5 hover:bg-foreground/10"
            aria-label="Scroll left"
            onClick={() => scroll(-1)}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-8 rounded-full bg-foreground/5 hover:bg-foreground/10"
            aria-label="Scroll right"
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
  const mediaKind = title.mediaType === "tv" ? "tv" : "movie";

  return (
    <div className="stream-title-card group relative w-[34vw] min-w-[120px] max-w-[160px] shrink-0 snap-start text-left sm:w-[170px] sm:max-w-none">
      <div className="poster-card relative aspect-[2/3] w-full overflow-hidden bg-surface">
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

        {/* Quick add on hover */}
        {onToggleWatchlist && (
          <div className="absolute bottom-2 right-2 flex items-center gap-1.5 opacity-0 transition-all duration-200 group-hover:opacity-100">
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                triggerHaptic("selection");
                onToggleWatchlist(title);
              }}
              title={isSaved ? "Remove from Watchlist" : "Add to Watchlist"}
              className={`flex size-8 items-center justify-center rounded-full transition-all active:scale-90 ${
                isSaved
                  ? "bg-primary text-primary-foreground"
                  : "bg-black/70 text-white hover:bg-black/90"
              }`}
            >
              {isSaved ? <Check className="size-3.5" /> : <Bookmark className="size-3.5" />}
            </button>
          </div>
        )}
      </div>

      <div className="mt-2.5">
        <Link
          to="/title/$id/$type"
          params={{ id: String(title.id), type: mediaKind }}
          onClick={() => triggerHaptic("light")}
          className="block truncate text-[15px] font-bold text-foreground transition hover:text-primary"
        >
          {title.name}
        </Link>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          {title.genres.slice(0, 2).join(", ") ||
            `${title.year} • ${title.mediaType === "tv" ? "Series" : "Movie"}`}
        </p>
      </div>
    </div>
  );
}

/* ── Top searches: thumbnail rows with a play button ──────────────────────── */
function TopSearches({ items, onPlay }: { items: Title[]; onPlay: (title: Title) => void }) {
  if (items.length === 0) return null;

  return (
    <section>
      <SectionHeading title="Top Searches" seeMoreHref="/top-searches" />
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
                  {title.genres.slice(0, 2).join(", ") ||
                    `${title.year} • ${title.mediaType === "tv" ? "Series" : "Movie"}`}
                </p>
              </div>
            </Link>
            <button
              type="button"
              aria-label={`Play ${title.name}`}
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
  return (
    <section>
      <SectionHeading title="Top 10 Today" />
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
                    title={isSaved ? "In Watchlist" : "Add to Watchlist"}
                    className={`absolute bottom-2 right-2 flex size-7 items-center justify-center rounded-full opacity-0 transition-all duration-200 group-hover:opacity-100 ${
                      isSaved
                        ? "bg-primary text-primary-foreground"
                        : "bg-black/70 text-white hover:bg-black"
                    }`}
                  >
                    {isSaved ? <Check className="size-3" /> : <Bookmark className="size-3" />}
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

/* ── Search overlay (full-screen) ─────────────────────────────────────────── */
function SearchOverlay({
  query,
  setQuery,
  results,
  isSearching,
  close,
}: {
  query: string;
  setQuery: (value: string) => void;
  results: Title[];
  isSearching: boolean;
  close: () => void;
}) {
  const suggestions = ["Marvel", "Anime", "Action", "Batman", "Sci-Fi", "Comedy", "Horror"];

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background/98 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-2xl">
      <div className="flex items-center gap-3 border-b border-border pb-4">
        <div className="flex flex-1 items-center gap-3 rounded-2xl bg-foreground/[0.06] px-4 py-3">
          <Search className="size-5 shrink-0 text-foreground/40" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search movies, series, anime…"
            className="w-full bg-transparent text-base text-foreground outline-none placeholder:text-foreground/35"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="rounded-full p-1 text-foreground/40 hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={close}
          className="px-2 text-sm font-semibold text-primary hover:opacity-80"
        >
          Cancel
        </button>
      </div>

      {!query && (
        <div className="py-4">
          <p className="text-[11px] font-bold uppercase tracking-widest text-foreground/40">
            Popular Searches
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {suggestions.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setQuery(tag)}
                className="rounded-full bg-foreground/[0.06] px-4 py-2 text-sm text-foreground/70 hover:bg-foreground/[0.12] hover:text-foreground"
              >
                {tag}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto pt-2 [scrollbar-width:none]">
        {isSearching ? (
          <div className="flex h-48 items-center justify-center text-sm text-foreground/40">
            Searching…
          </div>
        ) : results.length > 0 ? (
          <div className="grid grid-cols-3 gap-3 pb-20 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
            {results.map((title) => (
              <Link
                key={title.id}
                to="/title/$id/$type"
                params={{ id: String(title.id), type: title.mediaType === "tv" ? "tv" : "movie" }}
                onClick={() => {
                  triggerHaptic("light");
                  close();
                }}
                className="group block cursor-pointer"
              >
                <div className="poster-card aspect-[2/3] overflow-hidden bg-surface">
                  <img
                    src={title.image}
                    alt={title.name}
                    loading="lazy"
                    className="size-full object-cover transition group-hover:scale-105"
                  />
                </div>
                <p className="mt-1.5 truncate text-xs font-semibold text-foreground">
                  {title.name}
                </p>
                <p className="text-[10px] text-muted-foreground">{title.year}</p>
              </Link>
            ))}
          </div>
        ) : (
          <div className="flex h-48 flex-col items-center justify-center text-center">
            <p className="font-display text-lg font-bold text-foreground">No results found</p>
            <p className="mt-1 text-sm text-muted-foreground">Try another keyword or genre</p>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Continue Watching rail (landscape cards with progress) ───────────────── */
function ContinueWatchingRail({
  items,
  onPlay,
  onRemove,
}: {
  items: LibraryEntry[];
  onPlay: (item: LibraryEntry) => void;
  onRemove: (e: React.MouseEvent, item: LibraryEntry) => void;
}) {
  return (
    <section className="fade-up mt-7">
      <SectionHeading title="Continue Watching" />
      <div className="touch-rail no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-3 pt-1 [scrollbar-width:none]">
        {items.map((item) => {
          const posterUrl = item.posterPath
            ? item.posterPath.startsWith("http")
              ? item.posterPath
              : `https://image.tmdb.org/t/p/w500${item.posterPath}`
            : null;

          const stableProgress =
            25 +
            (String(item.mediaId)
              .split("")
              .reduce((acc, c) => acc + c.charCodeAt(0), 0) %
              65);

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
                  aria-label="Remove from continue watching"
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
                    {item.mediaType === "tv" ? "Series" : "Movie"}
                  </span>
                </div>
                <div className="progress-bar mt-2">
                  <div className="progress-bar-fill" style={{ width: `${stableProgress}%` }} />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
