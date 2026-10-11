import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Flame, Orbit, Play, Search, Skull, Sparkles, Star, X, Zap } from "lucide-react";
import { tmdbFetch } from "../lib/tmdb-client";
import { triggerHaptic } from "../lib/haptics";
import { MobileHeader } from "../components/MobileHeader";
import { filterMatureContent } from "../lib/library";
import { useAllowMature } from "../lib/mature";
import { useProfiles } from "../lib/profiles";

export const Route = createFileRoute("/explore")({
  head: () => ({
    meta: [
      { title: "Explore STREAM+" },
      {
        name: "description",
        content: "Explore movies and series by mood, genre, and runtime on STREAM+.",
      },
    ],
  }),
  component: ExplorePage,
});

type TmdbItem = {
  id: number;
  title?: string;
  name?: string;
  poster_path: string | null;
  overview: string;
  media_type?: "movie" | "tv";
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  genre_ids?: number[];
};

type ExploreTitle = {
  id: number;
  name: string;
  poster: string;
  type: "movie" | "tv";
  year: string;
  rating?: string | undefined;
  genreIds: number[];
};

const sections = [
  {
    key: "trending",
    label: "Trending Now",
    eyebrow: "WHAT EVERYONE IS WATCHING",
    icon: Flame,
    params: "sort_by=popularity.desc",
  },
  {
    key: "action",
    label: "Action & Thrillers",
    eyebrow: "HIGH-IMPACT ENTERTAINMENT",
    icon: Zap,
    params: "with_genres=28&sort_by=popularity.desc",
  },
  {
    key: "scifi",
    label: "Sci-Fi & Cyberpunk",
    eyebrow: "WORLDS BEYOND OURS",
    icon: Orbit,
    params: "with_genres=878&sort_by=popularity.desc",
  },
  {
    key: "anime",
    label: "Anime & Fantasy",
    eyebrow: "ANIMATION & ADVENTURE",
    icon: Sparkles,
    params: "with_genres=16&with_original_language=ja&sort_by=popularity.desc",
  },
  {
    key: "horror",
    label: "Horror & Suspense",
    eyebrow: "DARK STORIES FOR BRAVE VIEWERS",
    icon: Skull,
    params: "with_genres=27&sort_by=popularity.desc",
  },
];

async function searchTitles(query: string): Promise<ExploreTitle[]> {
  const data = await tmdbFetch<{ results: TmdbItem[] }>("search/multi", { query });
  return data.results
    .filter((item) => item.poster_path && (item.media_type === "movie" || item.media_type === "tv"))
    .slice(0, 30)
    .map((item) => ({
      id: item.id,
      name: item.title ?? item.name ?? "Untitled",
      poster: `https://image.tmdb.org/t/p/w500${item.poster_path}`,
      type: item.media_type as "movie" | "tv",
      year: (item.release_date ?? item.first_air_date ?? "").slice(0, 4),
      rating: item.vote_average && item.vote_average > 0 ? item.vote_average.toFixed(1) : undefined,
      genreIds: item.genre_ids ?? [],
    }));
}

async function discover(params: string, key: string, kidsOnly = false): Promise<ExploreTitle[]> {
  const media = key === "anime" ? "tv" : "movie";
  const data = await tmdbFetch<{ results: TmdbItem[] }>(`discover/${media}`, {
    ...Object.fromEntries(new URLSearchParams(kidsOnly ? "with_genres=16|10751|10762" : params)),
    vote_count: "80",
  });
  return data.results
    .filter((item) => item.poster_path)
    .slice(0, 20)
    .map((item) => ({
      id: item.id,
      name: item.title ?? item.name ?? "Untitled",
      poster: `https://image.tmdb.org/t/p/w500${item.poster_path}`,
      type: media,
      year: (item.release_date ?? item.first_air_date ?? "").slice(0, 4),
      rating: item.vote_average && item.vote_average > 0 ? item.vote_average.toFixed(1) : undefined,
      genreIds: item.genre_ids ?? [],
    }));
}

function ExplorePage() {
  const [query, setQuery] = useState("");
  const allowMature = useAllowMature();
  const { activeProfile } = useProfiles();
  const kidsOnly = activeProfile?.isKids === true;
  const search = useQuery({
    queryKey: ["tmdb-search", query],
    queryFn: () => searchTitles(query.trim()),
    enabled: query.trim().length >= 2,
    staleTime: 1000 * 60 * 10,
  });

  const filteredSearch = useMemo(
    () =>
      filterMatureContent(
        search.data ?? [],
        (t) => ({
          name: t.name,
          rating: t.rating,
        }),
        allowMature,
      ).filter(
        (title) => !kidsOnly || title.genreIds.some((id) => [16, 10751, 10762].includes(id)),
      ),
    [kidsOnly, search.data, allowMature],
  );

  return (
    <div className="min-h-screen bg-background pb-24 text-foreground">
      <MobileHeader />

      <main className="px-4 pt-4 sm:px-6">
        {/* Search Bar */}
        <div className="relative mb-5 flex items-center gap-2 rounded-xl border border-foreground/10 bg-foreground/[0.05] px-3.5 py-2.5 text-foreground shadow-lg">
          <Search className="size-4 text-muted-foreground" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search movies, series, anime by title or actor…"
            className="w-full bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          )}
        </div>

        {/* Search Results if query exists */}
        {query.trim().length >= 2 ? (
          <section aria-labelledby="search-results">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="search-results" className="font-display text-base font-bold text-foreground">
                Results for “{query}”
              </h2>
              <span className="text-xs text-muted-foreground">
                {search.isLoading ? "Searching…" : `${search.data?.length ?? 0} titles`}
              </span>
            </div>

            {search.isError ? (
              <p className="rounded-xl border border-foreground/10 p-6 text-center text-xs text-muted-foreground">
                Search is temporarily unavailable.
              </p>
            ) : search.isLoading ? (
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-6">
                {Array.from({ length: 9 }).map((_, index) => (
                  <div
                    key={index}
                    className="aspect-[2/3] animate-pulse rounded-xl bg-foreground/5"
                  />
                ))}
              </div>
            ) : filteredSearch.length ? (
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
                {filteredSearch.map((title) => (
                  <Link
                    key={`${title.type}-${title.id}`}
                    to="/title/$id/$type"
                    params={{ id: String(title.id), type: title.type }}
                    onClick={() => triggerHaptic("light")}
                    className="group min-w-0 text-left active:scale-95 transition-transform"
                  >
                    <div className="poster-card aspect-[2/3] overflow-hidden bg-surface">
                      <img
                        src={title.poster}
                        alt={title.name}
                        loading="lazy"
                        className="size-full object-cover transition group-hover:scale-105"
                      />
                      {title.rating && (
                        <span className="absolute right-1.5 top-1.5 flex items-center gap-0.5 rounded bg-black/75 px-1 py-0.5 text-[8px] font-bold text-emerald-400 backdrop-blur-md">
                          <Star className="size-2 fill-current" /> {title.rating}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-xs font-bold text-foreground/90">
                      {title.name}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {title.year} • {title.type === "tv" ? "TV" : "Movie"}
                    </p>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="py-16 text-center text-xs text-muted-foreground">
                No titles matched “{query}”.
              </p>
            )}
          </section>
        ) : (
          /* Curated Explore Rails */
          <div className="space-y-8">
            {sections.map((section) => (
              <ExploreRail
                key={section.key}
                section={section}
                allowMature={allowMature}
                kidsOnly={kidsOnly}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

function ExploreRail({
  section,
  allowMature,
  kidsOnly,
}: {
  section: (typeof sections)[number];
  allowMature: boolean;
  kidsOnly: boolean;
}) {
  const {
    data = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["explore", section.key, kidsOnly],
    queryFn: () => discover(section.params, section.key, kidsOnly),
    staleTime: 1000 * 60 * 30,
  });
  const Icon = section.icon;
  const items = useMemo(
    () =>
      filterMatureContent(data, (t) => ({ name: t.name, rating: t.rating }), allowMature).filter(
        (title) => !kidsOnly || title.genreIds.some((id) => [16, 10751, 10762].includes(id)),
      ),
    [data, allowMature, kidsOnly],
  );

  return (
    <section aria-labelledby={`explore-${section.key}`}>
      <div className="mb-2.5 flex items-end justify-between">
        <div>
          <p className="eyebrow flex items-center gap-1.5 text-primary">
            <Icon className="size-3" /> {section.eyebrow}
          </p>
          <h2
            id={`explore-${section.key}`}
            className="font-display mt-0.5 text-base font-extrabold tracking-tight text-foreground sm:text-xl"
          >
            {section.label}
          </h2>
        </div>
      </div>

      {isLoading ? (
        <div className="flex gap-2.5 overflow-hidden">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="aspect-[2/3] w-28 shrink-0 animate-pulse rounded-xl bg-foreground/5"
            />
          ))}
        </div>
      ) : isError ? (
        <p className="rounded-xl border border-foreground/10 p-4 text-xs text-muted-foreground">
          This category is temporarily unavailable.
        </p>
      ) : (
        <div className="touch-rail no-scrollbar -mx-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
          {items.map((title) => (
            <Link
              key={title.id}
              to="/title/$id/$type"
              params={{ id: String(title.id), type: title.type }}
              onClick={() => triggerHaptic("light")}
              className="group w-[30vw] min-w-[105px] max-w-[140px] shrink-0 snap-start text-left active:scale-95 transition-transform"
            >
              <div className="poster-card aspect-[2/3] overflow-hidden bg-surface">
                <img
                  src={title.poster}
                  alt={title.name}
                  loading="lazy"
                  className="size-full object-cover transition duration-300 group-hover:scale-105"
                />
                {title.rating && (
                  <span className="absolute right-1.5 top-1.5 flex items-center gap-0.5 rounded bg-black/75 px-1 py-0.5 text-[8px] font-bold text-emerald-400 backdrop-blur-md">
                    <Star className="size-2 fill-current" /> {title.rating}
                  </span>
                )}
              </div>
              <p className="mt-1 truncate text-xs font-bold text-foreground/90">{title.name}</p>
              <p className="text-[10px] text-muted-foreground">{title.year}</p>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

export default ExplorePage;
