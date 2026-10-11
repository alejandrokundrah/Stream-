import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Play, Search, Star, X } from "lucide-react";
import { tmdbFetch } from "../lib/tmdb-client";
import { triggerHaptic } from "../lib/haptics";
import { MobileHeader } from "../components/MobileHeader";
import { filterMatureContent } from "../lib/library";
import { useAllowMature } from "../lib/mature";
import { useProfiles } from "../lib/profiles";

export const Route = createFileRoute("/series")({ ssr: false, component: SeriesPage });

type Series = {
  id: number;
  name: string;
  poster: string;
  overview: string;
  year: string;
  rating?: string | undefined;
  genres: string[];
};

type TmdbSeries = {
  id: number;
  name: string;
  poster_path: string | null;
  overview: string;
  first_air_date?: string;
  vote_average?: number;
  genre_ids?: number[];
};

const genres: Record<number, string> = {
  10759: "Action & Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  10762: "Kids",
  9648: "Mystery",
  10765: "Sci-Fi & Fantasy",
};

async function fetchSeries(
  page: number,
  genreFilter?: string,
): Promise<{ series: Series[]; page: number; totalPages: number }> {
  const data = await tmdbFetch<{ results: TmdbSeries[]; page: number; total_pages: number }>(
    "discover/tv",
    { page, sort_by: "popularity.desc", ...(genreFilter ? { with_genres: genreFilter } : {}) },
  );
  return {
    page: data.page,
    totalPages: Math.min(data.total_pages, 500),
    series: data.results
      .filter((show) => show.poster_path)
      .map((show) => ({
        id: show.id,
        name: show.name,
        poster: `https://image.tmdb.org/t/p/w500${show.poster_path}`,
        overview: show.overview,
        year: show.first_air_date?.slice(0, 4) || "—",
        rating:
          show.vote_average && show.vote_average > 0 ? show.vote_average.toFixed(1) : undefined,
        genres: (show.genre_ids ?? [])
          .map((id) => genres[id])
          .filter((g): g is string => Boolean(g)),
      })),
  };
}

function SeriesPage() {
  const [selectedGenre, setSelectedGenre] = useState("All");
  const [query, setQuery] = useState("");
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const allowMature = useAllowMature();
  const { activeProfile } = useProfiles();
  const kidsOnly = activeProfile?.isKids === true;

  useEffect(() => setSelectedGenre("All"), [kidsOnly]);

  const { data, isLoading, isError, isFetchingNextPage, hasNextPage, fetchNextPage } =
    useInfiniteQuery({
      queryKey: ["tmdb-series", kidsOnly],
      queryFn: ({ pageParam }) => fetchSeries(pageParam, kidsOnly ? "16|10751|10762" : undefined),
      initialPageParam: 1,
      getNextPageParam: (lastPage) =>
        lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined,
      staleTime: 1000 * 60 * 30,
    });

  const series = useMemo(() => data?.pages.flatMap((page) => page.series) ?? [], [data]);
  const visibleSeries = useMemo(
    () =>
      kidsOnly
        ? series.filter((show) =>
            show.genres.some((genre) => ["Animation", "Family", "Kids"].includes(genre)),
          )
        : series,
    [kidsOnly, series],
  );

  const genreOptions = useMemo(
    () => ["All", ...Array.from(new Set(visibleSeries.flatMap((s) => s.genres)))],
    [visibleSeries],
  );

  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || !hasNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isFetchingNextPage) fetchNextPage();
      },
      { rootMargin: "600px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  const filteredSeries = useMemo(() => {
    const byGenre = visibleSeries.filter((s) => {
      const matchesGenre = selectedGenre === "All" || s.genres.includes(selectedGenre);
      const matchesQuery =
        !query.trim() || s.name.toLowerCase().includes(query.trim().toLowerCase());
      return matchesGenre && matchesQuery;
    });
    return filterMatureContent(
      byGenre,
      (s) => ({
        name: s.name,
        overview: s.overview,
        genres: s.genres,
        rating: s.rating,
      }),
      allowMature,
    );
  }, [visibleSeries, query, selectedGenre, allowMature]);

  return (
    <div className="min-h-screen bg-background pb-24 text-foreground">
      <MobileHeader />

      <main className="px-4 pt-4 sm:px-6 lg:px-10 max-w-screen-2xl mx-auto">
        {/* Page Header */}
        <div className="section-heading mb-6 mt-2 fade-up">
          <div className="flex items-center justify-between">
            <div>
              <p className="mb-1 text-[10px] font-black uppercase tracking-[0.18em] text-primary/80">
                LIBRARY
              </p>
              <h1 className="font-display text-2xl font-black tracking-tight text-foreground sm:text-3xl">
                TV Series
              </h1>
            </div>
            {filteredSeries.length > 0 && !isLoading && (
              <span className="rounded-full border border-foreground/10 bg-foreground/[0.05] px-3 py-1 text-xs font-bold text-foreground/60">
                {filteredSeries.length}+ titles
              </span>
            )}
          </div>
        </div>

        {/* Search Input Bar */}
        <div className="relative mb-4 flex items-center gap-2 rounded-2xl border border-foreground/10 bg-foreground/[0.04] px-4 py-3 text-foreground shadow-lg backdrop-blur-md transition-all focus-within:border-primary/40 focus-within:bg-foreground/[0.07] fade-up fade-up-delay-1">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search TV series & shows…"
            className="w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="rounded-full bg-foreground/10 p-0.5 text-muted-foreground transition hover:bg-foreground/20 hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>

        {/* Scrollable Genre Chips */}
        <div className="no-scrollbar mb-5 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] fade-up fade-up-delay-2">
          {genreOptions.map((genre) => (
            <button
              key={genre}
              onClick={() => {
                triggerHaptic("selection");
                setSelectedGenre(genre);
              }}
              className={`shrink-0 rounded-full border px-4 py-1.5 text-xs font-bold transition-all duration-200 active:scale-95 ${
                selectedGenre === genre
                  ? "border-primary/60 bg-primary text-white shadow-lg shadow-primary/25"
                  : "border-foreground/10 bg-foreground/[0.05] text-foreground/70 hover:border-foreground/20 hover:bg-foreground/10 hover:text-foreground"
              }`}
            >
              {genre}
            </button>
          ))}
        </div>

        {/* Loading Skeleton */}
        {isLoading && (
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-4 md:grid-cols-6 lg:grid-cols-7 xl:grid-cols-8">
            {Array.from({ length: 16 }).map((_, i) => (
              <div key={i} className="flex flex-col gap-2">
                <div className="skeleton aspect-[2/3] w-full rounded-xl" />
                <div className="skeleton h-3 w-4/5 rounded" />
                <div className="skeleton h-2.5 w-1/2 rounded" />
              </div>
            ))}
          </div>
        )}

        {isError && (
          <div className="flex flex-col items-center gap-3 py-20 text-center">
            <div className="rounded-2xl border border-red-500/20 bg-red-500/5 px-8 py-6">
              <p className="text-sm font-semibold text-red-400">
                Series are temporarily unavailable.
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Please try again in a moment.</p>
            </div>
          </div>
        )}

        {!isLoading && !isError && filteredSeries.length === 0 && (
          <div className="flex flex-col items-center gap-3 py-20 text-center">
            <div className="rounded-full border border-foreground/10 bg-foreground/5 p-6">
              <Search className="size-8 text-muted-foreground" />
            </div>
            <p className="text-sm font-semibold text-foreground/60">
              No TV series match that search.
            </p>
          </div>
        )}

        {/* Series Grid */}
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8">
          {filteredSeries.map((s) => (
            <Link
              key={s.id}
              to="/title/$id/$type"
              params={{ id: String(s.id), type: "tv" }}
              onClick={() => triggerHaptic("light")}
              className="group min-w-0 text-left"
            >
              <div className="poster-card aspect-[2/3] overflow-hidden bg-surface transition-transform duration-300 group-hover:scale-[1.03]">
                <img
                  src={s.poster}
                  alt={s.name}
                  loading="lazy"
                  className="size-full object-cover transition duration-300 group-hover:brightness-110"
                />

                {/* Hover overlay */}
                <div className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-all duration-300 group-hover:bg-black/30 group-hover:opacity-100">
                  <div className="flex size-10 items-center justify-center rounded-full bg-white/90 shadow-xl">
                    <Play className="size-4 fill-black text-black" />
                  </div>
                </div>

                {s.rating && (
                  <span className="absolute right-1.5 top-1.5 flex items-center gap-0.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[8px] font-bold text-emerald-400 backdrop-blur-md">
                    <Star className="size-2 fill-current" /> {s.rating}
                  </span>
                )}
              </div>
              <p className="mt-1.5 truncate text-xs font-bold text-foreground/90">{s.name}</p>
              <p className="text-[10px] text-muted-foreground">
                {s.year} {s.genres[0] ? `• ${s.genres[0]}` : ""}
              </p>
            </Link>
          ))}
        </div>

        {/* Infinite Scroll Sentinel */}
        <div ref={loadMoreRef} className="flex min-h-16 items-center justify-center py-8">
          {isFetchingNextPage && (
            <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              <div className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              Loading more series…
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
