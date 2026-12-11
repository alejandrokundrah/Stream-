import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { MobileHeader } from "../components/MobileHeader";
import { ScreenHeader } from "../components/ScreenHeader";
import { SearchPillInput } from "../components/SearchPill";
import { CinemaSearch } from "../components/cinema/CinemaSearch";
import { useCinemaSkinAnywhere as useCinemaSkin } from "../lib/skin";
import { PosterRail, PosterRailSkeleton, SectionBar, TitleRow } from "../components/browse";
import { triggerHaptic } from "../lib/haptics";
import { loadHistory, type LibraryEntry } from "../lib/library-supabase";
import { useAllowMature } from "../lib/mature";
import { useProfiles } from "../lib/profiles-supabase";
import { useRecentSearches } from "../lib/library-supabase";
import {
  applyBrowseFilters,
  discoverTitles,
  genreLine,
  searchTitles,
  titleLinkProps,
  trendingTitles,
} from "../lib/tmdb-browse";

import { useTranslation } from "../lib/i18n";
export const Route = createFileRoute("/search")({
  head: () => ({
    meta: [
      { title: "Search | STREAM+" },
      { name: "description", content: "Search movies, series and anime on STREAM+." },
    ],
  }),
  component: SearchPage,
});

type TypeFilter = "all" | "movie" | "tv";

const FILTERS: { value: TypeFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "movie", label: "Movies" },
  { value: "tv", label: "Series" },
];

function posterUrl(path: string | null | undefined) {
  if (!path) return null;
  return path.startsWith("http") ? path : `https://image.tmdb.org/t/p/w500${path}`;
}

function SearchPage() {
  const { t } = useTranslation();
  const allowMature = useAllowMature();
  const { activeProfile } = useProfiles();
  const kidsOnly = activeProfile?.isKids === true;
  const filters = useMemo(() => ({ allowMature, kidsOnly }), [allowMature, kidsOnly]);
  const recent = useRecentSearches();
  const cinema = useCinemaSkin();

  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const searching = debounced.length >= 2;
  const search = useQuery({
    queryKey: ["browse-search", debounced],
    queryFn: () => searchTitles(debounced),
    enabled: searching,
    staleTime: 1000 * 60 * 10,
  });
  const results = useMemo(
    () =>
      applyBrowseFilters(search.data ?? [], filters).filter(
        (title) => typeFilter === "all" || title.type === typeFilter,
      ),
    [search.data, filters, typeFilter],
  );

  const recommended = useQuery({
    queryKey: ["browse", "featured", kidsOnly],
    queryFn: () => (kidsOnly ? discoverTitles("movie", "", true) : trendingTitles()),
    staleTime: 1000 * 60 * 30,
  });
  const recommendedTitles = useMemo(
    () =>
      applyBrowseFilters(recommended.data ?? [], filters)
        .filter((title) => title.poster)
        .slice(0, 14),
    [recommended.data, filters],
  );

  const [viewed, setViewed] = useState<LibraryEntry[]>([]);
  useEffect(() => {
    const refresh = () => void loadHistory().then((items) => setViewed(items.slice(0, 6)));
    refresh();
    window.addEventListener("streamplus:library-changed", refresh);
    return () => window.removeEventListener("streamplus:library-changed", refresh);
  }, []);

  if (cinema) {
    return (
      <CinemaSearch
        query={query}
        onQuery={setQuery}
        onSubmit={() => recent.add(query)}
        filterOpen={filterOpen}
        onToggleFilter={() => setFilterOpen((open) => !open)}
        typeFilter={typeFilter}
        onTypeFilter={setTypeFilter}
        searching={search.isLoading || query.trim() !== debounced}
        error={search.isError}
        results={results}
        onOpenResult={() => recent.add(query)}
        recent={recent}
        recommendedLoading={recommended.isLoading}
        recommended={recommendedTitles}
        viewed={viewed}
      />
    );
  }

  return (
    <div className="app-canvas min-h-screen pb-28 text-foreground desk:pb-12">
      <div className="hidden desk:block">
        <MobileHeader />
      </div>
      <ScreenHeader title={t("Search")} />

      <main className="mx-auto max-w-7xl">
        <div className="px-5 pt-1 desk:pt-6">
          <SearchPillInput
            value={query}
            onChange={setQuery}
            onSubmit={() => recent.add(query)}
            filterActive={filterOpen}
            onToggleFilter={() => setFilterOpen((open) => !open)}
          />
          {filterOpen && (
            <div className="mt-3 flex gap-2" role="group" aria-label={t("Show")}>
              {FILTERS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={typeFilter === option.value}
                  onClick={() => setTypeFilter(option.value)}
                  className={`rounded-full px-5 py-2.5 text-sm font-semibold transition active:scale-95 ${
                    typeFilter === option.value
                      ? "bg-primary text-primary-foreground"
                      : "bg-foreground/[0.06] text-foreground/80"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {query.trim().length >= 2 ? (
          <section className="mt-6 px-5" aria-live="polite">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-xl font-bold">{t("Results")}</h2>
              <span className="text-sm text-muted-foreground">
                {search.isLoading || query.trim() !== debounced
                  ? "Searching…"
                  : `${results.length} titles`}
              </span>
            </div>
            {search.isError ? (
              <p className="py-12 text-center text-sm text-muted-foreground">
                {t("Search is temporarily unavailable.")}
              </p>
            ) : results.length ? (
              <div className="grid grid-cols-2 gap-x-3.5 gap-y-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {results.map((title) => (
                  <Link
                    key={`${title.type}-${title.id}`}
                    {...titleLinkProps(title)}
                    onClick={() => {
                      triggerHaptic("light");
                      recent.add(query);
                    }}
                    className="group min-w-0 transition-transform active:scale-95"
                  >
                    <div className="poster-card aspect-[5/6] rounded-[26px] bg-surface ring-1 ring-foreground/10 desk:aspect-[2/3] desk:rounded-2xl">
                      {title.poster && (
                        <img
                          src={title.poster}
                          alt={title.name}
                          loading="lazy"
                          className="size-full object-cover transition group-hover:scale-105"
                        />
                      )}
                    </div>
                    <p className="mt-3 truncate text-base font-bold">{title.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{genreLine(title)}</p>
                  </Link>
                ))}
              </div>
            ) : (
              !search.isLoading &&
              query.trim() === debounced && (
                <p className="py-12 text-center text-sm text-muted-foreground">
                  No titles matched “{query.trim()}”.
                </p>
              )
            )}
          </section>
        ) : (
          <>
            {recent.items.length > 0 && (
              <section className="mt-7" aria-label={t("Last searches")}>
                <SectionBar
                  title={t("Last Search")}
                  actionLabel={t("Clear All")}
                  onAction={recent.clear}
                />
                <ul className="flex flex-wrap gap-3 px-5">
                  {recent.items.map((term) => (
                    <li
                      key={term}
                      className="flex items-center gap-2 rounded-full bg-surface py-2.5 pl-5 pr-3 shadow-[0_0_0_1px_var(--border)]"
                    >
                      <button
                        type="button"
                        onClick={() => setQuery(term)}
                        className="text-[15px] text-foreground/80"
                      >
                        {term}
                      </button>
                      <button
                        type="button"
                        onClick={() => recent.remove(term)}
                        aria-label={`Remove ${term}`}
                        className="rounded-full p-0.5 text-foreground/70 hover:text-foreground"
                      >
                        <X className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="mt-7" aria-label={t("Recommended for you")}>
              <SectionBar title={t("Recommended for you")} href="/explore" />
              {recommended.isLoading ? (
                <PosterRailSkeleton />
              ) : recommendedTitles.length ? (
                <PosterRail titles={recommendedTitles} />
              ) : null}
            </section>

            {viewed.length > 0 && (
              <section className="mt-5" aria-label={t("Recently viewed")}>
                <h2 className="mb-3 px-5 font-display text-xl font-bold">{t("Recently Viewed")}</h2>
                <ul className="space-y-4 px-5">
                  {viewed.map((item) => (
                    <TitleRow
                      key={`${item.mediaType}-${item.mediaId}`}
                      to="/title/$id/$type"
                      params={{ id: item.mediaId, type: item.mediaType === "tv" ? "tv" : "movie" }}
                      image={posterUrl(item.posterPath)}
                      name={item.title}
                      detail={item.mediaType === "tv" ? "Series" : "Movie"}
                    />
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
