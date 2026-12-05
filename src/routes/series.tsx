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

  if (cinema) {
    return (
      <CinemaCatalog
        title={t("TV Series")}
        type="tv"
        searchPlaceholder={t("Search TV series & shows…")}
        genres={genreOptions}
        genre={selectedGenre}
        onGenre={setSelectedGenre}
        query={query}
        onQuery={setQuery}
        items={filteredSeries.map((show) => ({
          id: show.id,
          title: show.name,
          poster: show.poster,
          year: show.year,
          genre: show.genres[0],
          rating: show.rating,
        }))}
        loading={isLoading}
        error={isError}
        errorTitle={t("Series are temporarily unavailable.")}
        emptyTitle={t("No series match that search.")}
        loadMoreRef={loadMoreRef}
        loadingMore={isFetchingNextPage}
        loadMoreLabel="Loading more series…"
        topSlot={<AddonContentButton section="series" />}
      />
    );
  }

  return (
    <PageShell title={t("TV Series")}>
      <AddonContentButton section="series" />
      <SearchField value={query} onChange={setQuery} placeholder={t("Search TV series & shows…")} />
      <ChipRow options={genreOptions} value={selectedGenre} onChange={setSelectedGenre} />

      {isLoading && <GridSkeleton count={16} />}

      {isError && (
        <StateMessage
          title={t("Series are temporarily unavailable.")}
          text="Please try again in a moment."
        />
      )}

      {!isLoading && !isError && filteredSeries.length === 0 && (
        <StateMessage icon={Search} title={t("No series match that search.")} />
      )}

      {filteredSeries.length > 0 && (
        <PosterGrid>
          {filteredSeries.map((item) => (
            <PosterTile
              key={item.id}
              to="/title/$id/$type"
              params={{ id: String(item.id), type: "tv" }}
              image={item.poster}
              name={item.name}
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
        label={t("Loading more series…")}
      />
    </PageShell>
  );
}
