import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Flame,
  Info,
  Orbit,
  Play,
  Search,
  Skull,
  Sparkles,
  Star,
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
      <div className="min-h-screen bg-[#090a0f] text-foreground">
        <MobileHeader />
        {/* Hero skeleton */}
        <div className="relative h-[72vh] min-h-[520px] max-h-[720px] w-full">
          <div className="skeleton absolute inset-0 rounded-none" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#090a0f] via-[#090a0f]/70 via-40% to-transparent" />
          <div className="absolute bottom-6 left-4 right-4 space-y-3">
            <div className="skeleton h-3 w-24 rounded-full" />
            <div className="skeleton h-8 w-3/4 rounded-lg" />
            <div className="skeleton h-3 w-1/2 rounded-full" />
            <div className="flex gap-2.5 pt-2">
              <div className="skeleton h-11 w-28 rounded-xl" />
              <div className="skeleton h-11 w-11 rounded-xl" />
            </div>
          </div>
        </div>
        {/* Filter chips skeleton */}
        <div className="flex gap-2 px-4 py-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="skeleton h-8 w-20 shrink-0 rounded-full" />
          ))}
        </div>
        {/* Rail skeleton */}
        <div className="mt-4 space-y-3 px-4">
          <div className="skeleton h-5 w-36 rounded-lg" />
          <div className="flex gap-2.5 overflow-hidden">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="skeleton aspect-[2/3] w-[31vw] min-w-[110px] max-w-[145px] shrink-0"
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!hero) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#090a0f] px-6 text-center text-muted-foreground">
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

  const isHeroSaved = savedTitles.has(`${hero.mediaType}-${hero.id}`);

  return (
    <div className="min-h-screen bg-[#090a0f] text-foreground">
      {/* Top Mobile Header */}
      <MobileHeader onOpenSearch={() => setSearchOpen(true)} />

      <main id="top" className="pb-8">
        {/* Hero Section */}
        <section className="stream-hero cinema-grain relative flex h-[72vh] min-h-[520px] max-h-[720px] w-full flex-col justify-end overflow-hidden pb-6">
          {/* Background backdrop with multi-layer cinematic vignette */}
          <div className="absolute inset-0">
            <img
              key={hero.id}
              src={hero.backdrop ?? hero.image}
              alt={hero.name}
              className="size-full object-cover object-center transition-all duration-700 brightness-90 animate-in fade-in"
            />
            {/* Top gradient shadow for top bar readability */}
            <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#090a0f]/90 via-[#090a0f]/40 to-transparent" />
            {/* Bottom seamless fade to black feed */}
            <div className="absolute inset-0 bg-gradient-to-t from-[#090a0f] via-[#090a0f]/70 via-40% to-transparent" />
            <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#090a0f] via-[#090a0f]/90 to-transparent" />
          </div>

          {/* Hero Content */}
          <div className="stream-hero-content relative z-10 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
            {/* Badges row */}
            <div className="mb-2.5 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-md bg-primary/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-primary border border-primary/30">
                <Flame className="size-3 fill-current" /> #1 FEATURED
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-bold text-emerald-400 backdrop-blur-md">
                <Star className="size-3 fill-current" /> {hero.rating} Match
              </span>
              <span className="rounded-md border border-white/20 bg-black/40 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-white/80">
                4K UHD
              </span>
              <span className="rounded-md border border-white/20 bg-black/40 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-white/80">
                HDR
              </span>
            </div>

            {/* Title */}
            <h1
              className="font-display text-3xl font-black tracking-tight text-white drop-shadow-md sm:text-5xl md:text-6xl line-clamp-2"
              style={{ textShadow: "0 0 60px rgba(0,0,0,0.8), 0 2px 4px rgba(0,0,0,0.9)" }}
            >
              {hero.name}
            </h1>

            {/* Genres & Year */}
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-medium text-white/80">
              <span className="font-semibold text-white">{hero.year}</span>
              <span className="text-white/40">•</span>
              <span>{hero.type === "SERIES" ? "Series" : "Movie"}</span>
              <span className="text-white/40">•</span>
              <span className="text-white/90">{hero.genres.join(" · ")}</span>
            </div>

            {/* Summary preview on desktop / tablet */}
            <p className="mt-2 line-clamp-2 max-w-2xl text-xs text-white/70 sm:text-sm sm:line-clamp-3">
              {hero.detail}
            </p>

            {/* Hero Action Buttons */}
            <div className="mt-4 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("medium");
                  setActiveTitle(hero);
                }}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-white py-3 px-5 text-sm font-black text-black shadow-lg shadow-white/20 transition-all active:scale-95 sm:flex-initial sm:px-8"
              >
                <Play className="size-4 fill-current" /> Play
              </button>

              <button
                type="button"
                onClick={() => toggleWatchlist(hero)}
                className={`flex items-center justify-center gap-2 rounded-xl border py-3 px-4 text-xs font-bold transition-all active:scale-95 ${
                  isHeroSaved
                    ? "border-primary bg-primary/20 text-white"
                    : "border-white/20 bg-white/10 text-white backdrop-blur-md hover:bg-white/20"
                }`}
              >
                {isHeroSaved ? (
                  <Check className="size-4 text-primary" />
                ) : (
                  <Bookmark className="size-4" />
                )}
                <span className="hidden sm:inline">
                  {isHeroSaved ? "In Watchlist" : "Watchlist"}
                </span>
              </button>

              <Link
                to="/title/$id/$type"
                params={{ id: String(hero.id), type: hero.mediaType === "tv" ? "tv" : "movie" }}
                onClick={() => triggerHaptic("light")}
                className="flex size-11 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white backdrop-blur-md transition-all active:scale-90 hover:bg-white/20"
                aria-label="More details"
              >
                <Info className="size-4" />
              </Link>
            </div>

            {/* Carousel dots indicator */}
            <div className="mt-4 flex items-center gap-1.5">
              {heroList.map((item, idx) => (
                <button
                  key={item.id}
                  onClick={() => {
                    triggerHaptic("selection");
                    setHeroIndex(idx);
                  }}
                  aria-label={`Slide ${idx + 1}`}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    heroIndex === idx ? "w-6 bg-primary" : "w-1.5 bg-white/30 hover:bg-white/50"
                  }`}
                />
              ))}
            </div>
          </div>
        </section>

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

        {/* Quick Filter Pill Chips */}
        <div className="stream-filter-rail no-scrollbar sticky top-[52px] z-20 -mt-2 flex items-center gap-2 overflow-x-auto bg-[#090a0f]/90 px-4 py-2.5 backdrop-blur-md [scrollbar-width:none] md:top-[66px]">
          {quickFilters.map((filter) => {
            const Icon = filter.icon;
            return (
              <button
                key={filter.label}
                type="button"
                onClick={() => scrollToSection(filter.targetId)}
                className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3.5 py-1.5 text-xs font-semibold text-white/80 transition-all active:scale-95 hover:border-white/20 hover:bg-white/10 hover:text-white"
              >
                <Icon className={`size-3.5 ${filter.color}`} />
                {filter.label}
              </button>
            );
          })}
        </div>

        {/* Content Rails */}
        <div className="stream-content mt-4 space-y-12 sm:space-y-16">
          {/* Trending Now */}
          <div id="trending-section">
            <TitleRail
              eyebrow="HOTTEST THIS WEEK"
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
              eyebrow="HIGH OCTANE & ADRENALINE"
              title="Action & Adventure"
              items={visibleAction}
              seeMoreHref="/movies"
              savedTitles={savedTitles}
              onToggleWatchlist={toggleWatchlist}
            />
          </div>

          {/* Featured Wide Backdrop Rail */}
          <section className="px-4 sm:px-6">
            <SectionHeading eyebrow="ORIGINALS & EXCLUSIVES" title="Spotlight Features" />
            <div className="touch-rail no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
              {catalog.slice(12, 20).map((item) => {
                const mediaKind = item.mediaType === "tv" ? "tv" : "movie";
                return (
                  <Link
                    key={item.id}
                    to="/title/$id/$type"
                    params={{ id: String(item.id), type: mediaKind }}
                    onClick={() => triggerHaptic("light")}
                    className="group relative aspect-video w-[75vw] max-w-[320px] shrink-0 snap-start overflow-hidden rounded-xl border border-white/10 bg-surface shadow-md block active:scale-98 transition-all"
                  >
                    <img
                      src={item.backdrop ?? item.image}
                      alt={item.name}
                      loading="lazy"
                      className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
                    <div className="absolute bottom-2.5 left-3 right-3">
                      <span className="rounded bg-primary px-1.5 py-0.5 text-[8px] font-black text-white">
                        EXCLUSIVE
                      </span>
                      <h3 className="mt-1 truncate font-display text-sm font-bold text-white">
                        {item.name}
                      </h3>
                      <p className="truncate text-[10px] text-white/70">
                        {item.year} • {item.genres.join(" · ")}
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
              eyebrow="WORLDS BEYOND OURS"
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
              eyebrow="ANIMATION & FANTASY"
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
              eyebrow="DARK STORIES FOR BRAVE VIEWERS"
              title="Horror & Thrillers"
              items={visibleHorror}
              seeMoreHref="/explore"
              savedTitles={savedTitles}
              onToggleWatchlist={toggleWatchlist}
            />
          </div>

          {/* 90-Minute Movies */}
          <TitleRail
            eyebrow="QUICK ENTERTAINMENT"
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
          onPlay={(title) => {
            setSearchOpen(false);
            setActiveTitle(title);
          }}
        />
      )}

      {/* Redesigned Stream Player Modal */}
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

function SectionHeading({
  eyebrow,
  title,
  seeMoreHref,
  children,
}: {
  eyebrow: string;
  title: string;
  seeMoreHref?: string | undefined;
  children?: React.ReactNode | undefined;
}) {
  return (
    <div className="section-heading mb-3 flex items-end justify-between px-4 sm:px-6">
      <div className="min-w-0">
        <p className="eyebrow truncate text-primary/90">{eyebrow}</p>
        <h2 className="font-display mt-0.5 truncate text-lg font-extrabold tracking-tight text-white sm:text-2xl">
          {title}
        </h2>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {seeMoreHref && (
          <Link
            to={seeMoreHref}
            className="flex items-center gap-0.5 text-xs font-bold text-muted-foreground transition hover:text-white"
          >
            See all <ChevronRight className="size-3.5" />
          </Link>
        )}
        {children}
      </div>
    </div>
  );
}

function TitleRail({
  eyebrow,
  title,
  items,
  seeMoreHref,
  savedTitles,
  onToggleWatchlist,
}: {
  eyebrow: string;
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

  return (
    <section>
      <SectionHeading eyebrow={eyebrow} title={title} seeMoreHref={seeMoreHref}>
        <div className="hidden gap-1 sm:flex">
          <Button
            variant="ghost"
            size="icon"
            className="size-7 rounded-full bg-white/5 hover:bg-white/10"
            aria-label="Scroll left"
            onClick={() => scroll(-1)}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7 rounded-full bg-white/5 hover:bg-white/10"
            aria-label="Scroll right"
            onClick={() => scroll(1)}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </SectionHeading>

      <div
        ref={railRef}
        className="touch-rail no-scrollbar flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-4 pb-2 pt-1 sm:px-6 [scrollbar-width:none]"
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
    <div className="stream-title-card group relative w-[31vw] min-w-[115px] max-w-[150px] shrink-0 snap-start text-left sm:w-[160px] sm:max-w-none">
      <div className="poster-card relative aspect-[2/3] w-full overflow-hidden bg-surface/80">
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

          {/* Cinematic hover gradient scrim */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
        </Link>

        {/* Top Badges */}
        <div className="pointer-events-none absolute inset-x-1.5 top-1.5 flex items-center justify-between gap-1">
          <span className="rounded bg-black/70 px-1.5 py-0.5 text-[8px] font-extrabold tracking-wider text-white/90 backdrop-blur-md border border-white/10">
            {title.mediaType === "tv" ? "SERIES" : "4K"}
          </span>

          {title.rating && (
            <span className="flex items-center gap-0.5 rounded bg-black/75 px-1.5 py-0.5 text-[9px] font-bold text-amber-400 backdrop-blur-md border border-white/10">
              <Star className="size-2.5 fill-current text-amber-400" /> {title.rating}
            </span>
          )}
        </div>

        {/* Quick actions overlay on hover */}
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
              className={`flex size-8 items-center justify-center rounded-full backdrop-blur-md transition-all active:scale-90 ${
                isSaved
                  ? "bg-primary text-white shadow-md shadow-primary/40"
                  : "border border-white/20 bg-black/60 text-white hover:bg-black/90 hover:border-white/40"
              }`}
            >
              {isSaved ? (
                <Check className="size-3.5 text-white" />
              ) : (
                <Bookmark className="size-3.5" />
              )}
            </button>
          </div>
        )}
      </div>

      <div className="mt-2">
        <Link
          to="/title/$id/$type"
          params={{ id: String(title.id), type: mediaKind }}
          onClick={() => triggerHaptic("light")}
          className="block truncate text-xs font-bold text-white transition hover:text-primary"
        >
          {title.name}
        </Link>
        <p className="mt-0.5 flex items-center gap-1.5 text-[10px] text-white/50">
          <span className="font-medium text-white/70">{title.year}</span>
          <span className="text-white/30">•</span>
          <span className="truncate">
            {title.genres[0] ?? (title.mediaType === "tv" ? "Series" : "Movie")}
          </span>
        </p>
      </div>
    </div>
  );
}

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
      <SectionHeading eyebrow="COMMUNITY CHARTS" title="Top 10 Today" />
      <div className="touch-rail no-scrollbar flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 pb-3 pt-2 sm:px-6 [scrollbar-width:none]">
        {items.slice(0, 10).map((title, index) => {
          const mediaKind = title.mediaType === "tv" ? "tv" : "movie";
          const isSaved = savedTitles?.has(`${title.mediaType}-${title.id}`);
          return (
            <div
              key={title.id}
              className="group relative flex h-48 w-[50vw] min-w-[185px] max-w-[225px] shrink-0 snap-start items-end transition-transform"
            >
              {/* Massive 3D ranking number */}
              <span className="top10-number -mr-6 translate-y-3 shrink-0">{index + 1}</span>

              {/* Poster Card */}
              <div className="poster-card relative z-10 aspect-[2/3] h-44 w-32 shrink-0 overflow-hidden bg-surface/90">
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
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
                </Link>

                {/* Rating badge */}
                {title.rating && (
                  <span className="pointer-events-none absolute right-1.5 top-1.5 flex items-center gap-0.5 rounded bg-black/75 px-1 py-0.5 text-[8px] font-bold text-amber-400 backdrop-blur-md border border-white/10">
                    <Star className="size-2 fill-current" /> {title.rating}
                  </span>
                )}

                {/* Quick Add button */}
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
                        ? "bg-primary text-white shadow-md shadow-primary/40"
                        : "border border-white/20 bg-black/70 text-white hover:bg-black"
                    }`}
                  >
                    {isSaved ? (
                      <Check className="size-3 text-white" />
                    ) : (
                      <Bookmark className="size-3" />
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

function SearchOverlay({
  query,
  setQuery,
  results,
  isSearching,
  close,
  onPlay,
}: {
  query: string;
  setQuery: (value: string) => void;
  results: Title[];
  isSearching: boolean;
  close: () => void;
  onPlay: (title: Title) => void;
}) {
  const navigate = useNavigate();
  const suggestions = ["Marvel", "Anime", "Action", "Batman", "Sci-Fi", "Comedy", "Horror"];

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#090a0f]/98 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-2xl">
      {/* Search Bar */}
      <div className="flex items-center gap-2 border-b border-white/10 pb-3">
        <div className="flex flex-1 items-center gap-2.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search movies, series, anime…"
            className="w-full bg-transparent text-sm text-white outline-none placeholder:text-muted-foreground"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="rounded-full p-1 text-muted-foreground hover:text-white"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={close}
          className="px-2 text-xs font-bold text-primary hover:text-primary/80"
        >
          Cancel
        </button>
      </div>

      {/* Suggested quick tags */}
      {!query && (
        <div className="py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Popular Searches
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {suggestions.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setQuery(tag)}
                className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-white/80 hover:bg-white/10"
              >
                {tag}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Search Results */}
      <div className="flex-1 overflow-y-auto pt-2 [scrollbar-width:none]">
        {isSearching ? (
          <div className="flex h-48 items-center justify-center text-xs text-muted-foreground">
            Searching STREAM+…
          </div>
        ) : results.length > 0 ? (
          <div className="grid grid-cols-3 gap-2.5 pb-20 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
            {results.map((title) => (
              <Link
                key={title.id}
                to="/title/$id/$type"
                params={{ id: String(title.id), type: title.mediaType === "tv" ? "tv" : "movie" }}
                onClick={() => {
                  triggerHaptic("light");
                  close();
                }}
                className="group cursor-pointer block"
              >
                <div className="poster-card aspect-[2/3] overflow-hidden bg-surface">
                  <img
                    src={title.image}
                    alt={title.name}
                    loading="lazy"
                    className="size-full object-cover transition group-hover:scale-105"
                  />
                </div>
                <p className="mt-1 truncate text-xs font-bold text-white">{title.name}</p>
                <p className="text-[10px] text-muted-foreground">{title.year}</p>
              </Link>
            ))}
          </div>
        ) : (
          <div className="flex h-48 flex-col items-center justify-center text-center">
            <p className="font-display text-base font-bold text-white">No results found</p>
            <p className="mt-1 text-xs text-muted-foreground">Try another keyword or genre</p>
          </div>
        )}
      </div>
    </div>
  );
}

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
    <section className="mt-4 fade-up">
      <div className="mb-3 flex items-end justify-between px-4 sm:px-6">
        <div>
          <p className="eyebrow text-primary/90">PICK UP WHERE YOU LEFT OFF</p>
          <h2 className="font-display mt-0.5 text-lg font-extrabold tracking-tight text-white sm:text-2xl">
            Continue Watching
          </h2>
        </div>
      </div>
      <div className="touch-rail no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 pt-1 sm:px-6 [scrollbar-width:none]">
        {items.map((item, idx) => {
          const posterUrl = item.posterPath
            ? item.posterPath.startsWith("http")
              ? item.posterPath
              : `https://image.tmdb.org/t/p/w500${item.posterPath}`
            : null;

          // Stable progress percentage based on mediaId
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
              className="continue-card group relative w-[62vw] min-w-[220px] max-w-[280px] shrink-0 snap-start cursor-pointer"
              style={{ animationDelay: `${idx * 60}ms` }}
            >
              {/* Backdrop image */}
              <div className="aspect-video w-full overflow-hidden bg-surface relative">
                {posterUrl ? (
                  <img
                    src={posterUrl}
                    alt={item.title}
                    loading="lazy"
                    className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex size-full items-center justify-center bg-white/5 text-xs text-muted-foreground p-3 text-center">
                    {item.title}
                  </div>
                )}

                {/* Dark overlay with gradient */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

                {/* Remove button */}
                <button
                  type="button"
                  onClick={(e) => onRemove(e, item)}
                  aria-label="Remove from continue watching"
                  className="absolute top-2 left-2 z-10 flex size-6 items-center justify-center rounded-full bg-black/60 text-white/70 backdrop-blur-md opacity-80 transition-opacity hover:bg-black/90 hover:text-white group-hover:opacity-100"
                >
                  <X className="size-3" />
                </button>

                {/* Play button overlay */}
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="flex size-10 items-center justify-center rounded-full bg-primary text-white shadow-lg shadow-primary/40 transition-transform active:scale-90 group-hover:scale-110">
                    <Play className="size-4 fill-current translate-x-0.5" />
                  </div>
                </div>

                {/* Media type badge */}
                <span className="absolute right-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-white/90 backdrop-blur-md">
                  {item.mediaType === "tv" ? "Series" : "Movie"}
                </span>
              </div>

              {/* Bottom info section */}
              <div className="p-2.5">
                <h3 className="truncate text-xs font-bold text-white">{item.title}</h3>
                {/* Seeded deterministic progress bar */}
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
