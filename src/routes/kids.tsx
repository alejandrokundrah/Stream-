import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { tmdbFetch } from "../lib/tmdb-client";
import { useTranslation } from "../lib/i18n";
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
import { AddonContentButton } from "../components/AddonContentButton";
import { CinemaCatalog } from "../components/cinema/CinemaCatalog";
import { useCinemaSkinAnywhere as useCinemaSkin } from "../lib/skin";

export const Route = createFileRoute("/kids")({ component: KidsPage });

type KidsTitle = {
  id: number;
  name: string;
  poster: string;
  overview: string;
  year: string;
  genres: string[];
};

type TmdbShow = {
  id: number;
  name: string;
  poster_path: string | null;
  overview: string;
  first_air_date?: string;
  genre_ids?: number[];
};

const genres: Record<number, string> = {
  16: "Animation",
  35: "Comedy",
  10751: "Family",
  10762: "Kids",
  10765: "Fantasy",
  10759: "Adventure",
};

async function fetchKids(
  page: number,
): Promise<{ titles: KidsTitle[]; page: number; totalPages: number }> {
  const data = await tmdbFetch<{ results: TmdbShow[]; page: number; total_pages: number }>(
    "discover/tv",
    { page, sort_by: "popularity.desc", with_genres: "10751,10762" },
  );
  return {
    page: data.page,
    totalPages: Math.min(data.total_pages, 500),
    titles: data.results
      .filter((show) => show.poster_path)
      .map((show) => ({
        id: show.id,
        name: show.name,
        poster: `https://image.tmdb.org/t/p/w500${show.poster_path}`,
        overview: show.overview || "A family-friendly adventure.",
        year: show.first_air_date?.slice(0, 4) || "—",
        genres: (show.genre_ids ?? [])
          .map((id) => genres[id])
          .filter((g): g is string => Boolean(g))
          .slice(0, 2),
      })),
  };
}

function KidsPage() {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  const [selectedGenre, setSelectedGenre] = useState("All");
  const [query, setQuery] = useState("");
  const loadMoreRef = useRef<HTMLDivElement>(null);

  const { data, isLoading, isError, isFetchingNextPage, hasNextPage, fetchNextPage } =
    useInfiniteQuery({
      queryKey: ["tmdb-kids"],
      queryFn: ({ pageParam }) => fetchKids(pageParam),
      initialPageParam: 1,
      getNextPageParam: (lastPage) =>
        lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined,
      staleTime: 1000 * 60 * 30,
    });

  const titles = useMemo(() => data?.pages.flatMap((page) => page.titles) ?? [], [data]);

  const genreOptions = useMemo(
    () => ["All", ...Array.from(new Set(titles.flatMap((title) => title.genres)))],
    [titles],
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

  const filtered = useMemo(
    () =>
      titles.filter((title) => {
        const matchesGenre = selectedGenre === "All" || title.genres.includes(selectedGenre);
        const matchesQuery =
          !query.trim() || title.name.toLowerCase().includes(query.trim().toLowerCase());
        return matchesGenre && matchesQuery;
      }),
    [titles, query, selectedGenre],
  );

  if (cinema) {
    return (
      <CinemaCatalog
        title={t("Kids")}
        type="tv"
        searchPlaceholder={t("Search kids animation and series…")}
        genres={genreOptions}
        genre={selectedGenre}
        onGenre={setSelectedGenre}
        query={query}
        onQuery={setQuery}
        items={filtered.map((item) => ({
          id: item.id,
          title: item.name,
          poster: item.poster,
          year: item.year,
          ...(item.genres[0] ? { genre: item.genres[0] } : {}),
        }))}
        loading={isLoading}
        error={isError}
        errorTitle={t("Kids catalog is temporarily unavailable.")}
        emptyTitle={t("No kids series match that search.")}
        loadMoreRef={loadMoreRef}
        loadingMore={isFetchingNextPage}
        loadMoreLabel="Loading more kids content…"
        topSlot={<AddonContentButton section="kids" />}
      />
    );
  }

  return (
    <PageShell title={t("Kids")} cinemaSettings>
      <AddonContentButton section="kids" />
      <SearchField
        value={query}
        onChange={setQuery}
        placeholder={t("Search kids animation and series…")}
      />
      <ChipRow options={genreOptions} value={selectedGenre} onChange={setSelectedGenre} />

      {isLoading && <GridSkeleton count={16} />}

      {isError && (
        <StateMessage
          title={t("Kids catalog is temporarily unavailable.")}
          text="Please try again in a moment."
        />
      )}

      {!isLoading && !isError && filtered.length === 0 && (
        <StateMessage icon={Search} title={t("No kids series match that search.")} />
      )}

      {filtered.length > 0 && (
        <PosterGrid>
          {filtered.map((item) => (
            <PosterTile
              key={item.id}
              to="/title/$id/$type"
              params={{ id: String(item.id), type: "tv" }}
              image={item.poster}
              name={item.name}
              detail={[item.year, item.genres[0] ? t(item.genres[0]) : undefined]
                .filter(Boolean)
                .join(" • ")}
            />
          ))}
        </PosterGrid>
      )}

      <LoadMore
        sentinelRef={loadMoreRef}
        loading={isFetchingNextPage}
        label={t("Loading more kids content…")}
      />
    </PageShell>
  );
}

export default KidsPage;
