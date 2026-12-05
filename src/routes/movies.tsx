import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Search, Star } from "lucide-react";
import { tmdbFetch } from "../lib/tmdb-client";
import {
  ChipRow,
  GridSkeleton,
  LoadMore,
  PageShell,
  PosterGrid,
  PosterTile,
  SearchField,
  StateMessage,
} from "../components/page";
import { filterMatureContent } from "../lib/library-supabase";
import { useAllowMature } from "../lib/mature";
import { useProfiles } from "../lib/profiles-supabase";
import { AddonContentButton } from "../components/AddonContentButton";
import { CinemaCatalog } from "../components/cinema/CinemaCatalog";
import { useCinemaSkinAnywhere as useCinemaSkin } from "../lib/skin";

import { useTranslation } from "../lib/i18n";
export const Route = createFileRoute("/movies")({ ssr: false, component: MoviesPage });

type Movie = {
  id: number;
  title: string;
  poster: string;
  overview: string;
  year: string;
  rating?: string | undefined;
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
        rating:
          movie.vote_average && movie.vote_average > 0 ? movie.vote_average.toFixed(1) : undefined,
        genres: (movie.genre_ids ?? [])
          .map((id) => genres[id])
          .filter((g): g is string => Boolean(g)),
      })),
  };
}

function MoviesPage() {
  const { t } = useTranslation();
  const [selectedGenre, setSelectedGenre] = useState("All");
  const [query, setQuery] = useState("");
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const allowMature = useAllowMature();
  const { activeProfile } = useProfiles();
  const kidsOnly = activeProfile?.isKids === true;
  const cinema = useCinemaSkin();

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
      allowMature,
    );
  }, [visibleMovies, query, selectedGenre, allowMature]);

  if (cinema) {
    return (
      <CinemaCatalog
        title={t("Movies")}
        type="movie"
        searchPlaceholder={t("Search all movies…")}
        genres={["All", ...visibleGenreOptions.map((genre) => genre.name)]}
        genre={selectedGenre}
        onGenre={setSelectedGenre}
        query={query}
        onQuery={setQuery}
        items={filteredMovies.map((movie) => ({
          id: movie.id,
          title: movie.title,
          poster: movie.poster,
          year: movie.year,
          genre: movie.genres[0],
          rating: movie.rating,
        }))}
        loading={isLoading}
        error={isError}
        errorTitle={t("Movies are temporarily unavailable.")}
        emptyTitle={t("No movies match that search.")}
        loadMoreRef={loadMoreRef}
        loadingMore={isFetchingNextPage}
        loadMoreLabel="Loading more movies…"
        topSlot={<AddonContentButton section="movies" />}
      />
    );
  }

  return (
    <PageShell title={t("Movies")}>
      <AddonContentButton section="movies" />
      <SearchField value={query} onChange={setQuery} placeholder={t("Search all movies…")} />
      <ChipRow
        options={["All", ...visibleGenreOptions.map((genre) => genre.name)]}
        value={selectedGenre}
        onChange={setSelectedGenre}
      />

      {isLoading && <GridSkeleton count={16} />}

      {isError && (
        <StateMessage
          title={t("Movies are temporarily unavailable.")}
          text="Please try again in a moment."
        />
      )}

      {!isLoading && !isError && filteredMovies.length === 0 && (
        <StateMessage icon={Search} title={t("No movies match that search.")} />
      )}

      {filteredMovies.length > 0 && (
        <PosterGrid>
          {filteredMovies.map((item) => (
            <PosterTile
              key={item.id}
              to="/title/$id/$type"
              params={{ id: String(item.id), type: "movie" }}
              image={item.poster}
              name={item.title}
              detail={[item.year, item.genres[0]].filter(Boolean).join(" • ")}
              badge={
                item.rating ? (
                  <>
                    <Star className="size-2.5 fill-amber-400 text-amber-400" />
                    {item.rating}
                  </>
                ) : undefined
              }
            />
          ))}
        </PosterGrid>
      )}

      <LoadMore
        sentinelRef={loadMoreRef}
        loading={isFetchingNextPage}
        label={t("Loading more movies…")}
      />
    </PageShell>
  );
}
