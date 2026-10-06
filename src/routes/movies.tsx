import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Play, Search, Star, X } from "lucide-react";
import { tmdbFetch } from "../lib/tmdb-client";
import { triggerHaptic } from "../lib/haptics";
import { MobileHeader } from "../components/MobileHeader";
import { filterMatureContent, useSettings } from "../lib/library";
import { useProfiles } from "../lib/profiles";

export const Route = createFileRoute("/movies")({ ssr: false, component: MoviesPage });

type Movie = {
  id: number;
  title: string;
  poster: string;
  overview: string;
  year: string;
  rating?: string;
  genres: string[];
};

type TmdbMovie = {
  id: number;
  title: string;
  poster_path: string | null;
  overview: string;
  release_date?: string;
  vote_average?: number;
  genre_ids?: number[];
};

const genres: Record<number, string> = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  18: "Drama",
  14: "Fantasy",
  27: "Horror",
  9648: "Mystery",
  878: "Sci-Fi",
  53: "Thriller",
  10749: "Romance",
  10751: "Family",
  10762: "Kids",
};

const genreOptions = Object.entries(genres).map(([id, name]) => ({
  id: Number(id),
  name,
}));

async function fetchMovies(
  page: number,
  genreId?: number | string,
): Promise<{ movies: Movie[]; page: number; totalPages: number }> {
  const data = await tmdbFetch<{ results: TmdbMovie[]; page: number; total_pages: number }>(
    "discover/movie",
    {
      page,
      sort_by: "popularity.desc",
      include_video: "false",
      ...(genreId ? { with_genres: genreId } : {}),
    },
  );
  return {
    page: data.page,
    totalPages: Math.min(data.total_pages, 500),
    movies: data.results
      .filter((movie) => movie.poster_path)
      .map((movie) => ({
        id: movie.id,
        title: movie.title,
        poster: `https://image.tmdb.org/t/p/w500${movie.poster_path}`,
        overview: movie.overview,
        year: movie.release_date?.slice(0, 4) || "—",
        rating: movie.vote_average && movie.vote_average > 0 ? movie.vote_average.toFixed(1) : undefined,
        genres: (movie.genre_ids ?? []).map((id) => genres[id]).filter(Boolean),
      })),
  };
}

function MoviesPage() {
  const [selectedGenre, setSelectedGenre] = useState("All");
  const [query, setQuery] = useState("");
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const settings = useSettings();
  const { activeProfile } = useProfiles();
  const kidsOnly = activeProfile?.isKids === true;

  useEffect(() => setSelectedGenre("All"), [kidsOnly]);

  const { data, isLoading, isError, isFetchingNextPage, hasNextPage, fetchNextPage } =
    useInfiniteQuery({
      queryKey: ["tmdb-movies", selectedGenre, kidsOnly],
      queryFn: ({ pageParam }) =>
        fetchMovies(
          pageParam,
          kidsOnly
            ? "16|10751|10762"
            : genreOptions.find((genre) => genre.name === selectedGenre)?.id,
        ),
      initialPageParam: 1,
      getNextPageParam: (lastPage) =>
        lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined,
      staleTime: 1000 * 60 * 30,
    });

  const movies = useMemo(() => data?.pages.flatMap((page) => page.movies) ?? [], [data]);
  const visibleMovies = useMemo(
    () =>
      kidsOnly
        ? movies.filter((movie) =>
            movie.genres.some((genre) => ["Animation", "Family", "Kids"].includes(genre)),
          )
        : movies,
    [kidsOnly, movies],
  );
  const visibleGenreOptions = kidsOnly
    ? genreOptions.filter((genre) => [16, 10751, 10762].includes(genre.id))
    : genreOptions;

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

  const filteredMovies = useMemo(() => {
    const byGenre = visibleMovies.filter((movie) => {
      const matchesGenre = selectedGenre === "All" || movie.genres.includes(selectedGenre);
      const matchesQuery =
        !query.trim() || movie.title.toLowerCase().includes(query.trim().toLowerCase());
      return matchesGenre && matchesQuery;
    });
    return filterMatureContent(
      byGenre,
      (m) => ({
        title: m.title,
        overview: m.overview,
        genres: m.genres,
        rating: m.rating,
      }),
      settings.app.matureContent,
    );
  }, [visibleMovies, query, selectedGenre, settings.app.matureContent]);

  return (
    <div className="min-h-screen bg-[#090a0f] pb-24 text-foreground">
      <MobileHeader />

      <main className="px-4 pt-4 sm:px-6">
        {/* Search Input Bar */}
        <div className="relative mb-3 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-white">
          <Search className="size-4 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search all movies…"
            className="w-full bg-transparent text-xs text-white outline-none placeholder:text-muted-foreground"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="text-muted-foreground hover:text-white"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>

        {/* Scrollable Genre Chips */}
        <div className="no-scrollbar mb-4 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
          {[{ id: undefined, name: "All" }, ...visibleGenreOptions].map((genre) => (
            <button
              key={genre.name}
              onClick={() => {
                triggerHaptic("selection");
                setSelectedGenre(genre.name);
              }}
              className={`shrink-0 rounded-full px-3.5 py-1 text-xs font-bold transition active:scale-95 ${
                selectedGenre === genre.name
                  ? "bg-primary text-white shadow-md shadow-primary/20"
                  : "bg-white/[0.06] text-white/70 hover:bg-white/10 hover:text-white"
              }`}
            >
              {genre.name}
            </button>
          ))}
        </div>

        {/* Loading Skeleton */}
        {isLoading && (
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-4 md:grid-cols-6">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="flex flex-col gap-2">
                <div className="skeleton aspect-[2/3] w-full rounded-xl" />
                <div className="skeleton h-3 w-4/5 rounded" />
                <div className="skeleton h-2.5 w-1/2 rounded" />
              </div>
            ))}
          </div>
        )}

        {isError && (
          <div className="py-20 text-center text-xs text-muted-foreground">
            Movies are temporarily unavailable.
          </div>
        )}

        {!isLoading && !isError && filteredMovies.length === 0 && (
          <div className="py-20 text-center text-xs text-muted-foreground">
            No movies match that search.
          </div>
        )}

        {/* Movies Grid */}
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8">
          {filteredMovies.map((movie) => (
            <Link
              key={movie.id}
              to="/title/$id/$type"
              params={{ id: String(movie.id), type: "movie" }}
              onClick={() => triggerHaptic("light")}
              className="group min-w-0 text-left active:scale-95 transition-transform"
            >
              <div className="poster-card aspect-[2/3] overflow-hidden bg-surface">
                <img
                  src={movie.poster}
                  alt={movie.title}
                  loading="lazy"
                  className="size-full object-cover transition duration-300 group-hover:scale-105"
                />

                {movie.rating && (
                  <span className="absolute right-1.5 top-1.5 flex items-center gap-0.5 rounded bg-black/75 px-1 py-0.5 text-[8px] font-bold text-emerald-400 backdrop-blur-md">
                    <Star className="size-2 fill-current" /> {movie.rating}
                  </span>
                )}
              </div>
              <p className="mt-1 truncate text-xs font-bold text-white/90">{movie.title}</p>
              <p className="text-[10px] text-muted-foreground">
                {movie.year} {movie.genres[0] ? `• ${movie.genres[0]}` : ""}
              </p>
            </Link>
          ))}
        </div>

        {/* Infinite Scroll Sentinel */}
        <div ref={loadMoreRef} className="flex min-h-16 items-center justify-center py-6">
          {isFetchingNextPage && (
            <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              <div className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              Loading more movies…
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
