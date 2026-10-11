import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { tmdbFetch } from "../lib/tmdb-client";
import { triggerHaptic } from "../lib/haptics";
import { MobileHeader } from "../components/MobileHeader";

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
    () => ["All", ...Array.from(new Set(titles.flatMap((t) => t.genres)))],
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

  return (
    <div className="min-h-screen bg-background pb-24 text-foreground">
      <MobileHeader />

      <main className="px-4 pt-4 sm:px-6">
        {/* Search Input Bar */}
        <div className="relative mb-3 flex items-center gap-2 rounded-xl border border-foreground/10 bg-foreground/[0.05] px-3 py-2 text-foreground">
          <Search className="size-4 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search kids animation and series…"
            className="w-full bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>

        {/* Scrollable Genre Chips */}
        <div className="no-scrollbar mb-4 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
          {genreOptions.map((genre) => (
            <button
              key={genre}
              onClick={() => {
                triggerHaptic("selection");
                setSelectedGenre(genre);
              }}
              className={`shrink-0 rounded-full px-3.5 py-1 text-xs font-bold transition active:scale-95 ${
                selectedGenre === genre
                  ? "bg-primary text-white shadow-md shadow-primary/20"
                  : "bg-foreground/[0.06] text-foreground/70 hover:bg-foreground/10 hover:text-foreground"
              }`}
            >
              {genre}
            </button>
          ))}
        </div>

        {/* Loading / Error States */}
        {isLoading && (
          <div className="flex h-64 flex-col items-center justify-center gap-2">
            <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            <p className="text-xs text-muted-foreground">Loading kids series…</p>
          </div>
        )}

        {isError && (
          <div className="py-20 text-center text-xs text-muted-foreground">
            Kids catalog is temporarily unavailable.
          </div>
        )}

        {!isLoading && !isError && filtered.length === 0 && (
          <div className="py-20 text-center text-xs text-muted-foreground">
            No kids series match that search.
          </div>
        )}

        {/* Grid */}
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8">
          {filtered.map((t) => (
            <Link
              key={t.id}
              to="/title/$id/$type"
              params={{ id: String(t.id), type: "tv" }}
              onClick={() => triggerHaptic("light")}
              className="group min-w-0 text-left active:scale-95 transition-transform"
            >
              <div className="poster-card aspect-[2/3] overflow-hidden bg-surface">
                <img
                  src={t.poster}
                  alt={t.name}
                  loading="lazy"
                  className="size-full object-cover transition duration-300 group-hover:scale-105"
                />
              </div>
              <p className="mt-1 truncate text-xs font-bold text-foreground/90">{t.name}</p>
              <p className="text-[10px] text-muted-foreground">
                {t.year} {t.genres[0] ? `• ${t.genres[0]}` : ""}
              </p>
            </Link>
          ))}
        </div>

        {/* Infinite Scroll Sentinel */}
        <div ref={loadMoreRef} className="flex min-h-16 items-center justify-center py-6">
          {isFetchingNextPage && (
            <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              <div className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              Loading more kids content…
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export default KidsPage;
