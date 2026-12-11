import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { MobileHeader } from "../components/MobileHeader";
import { ScreenHeader } from "../components/ScreenHeader";
import { SearchPillLink } from "../components/SearchPill";
import { FeaturedCarousel, PosterRail, PosterRailSkeleton, SectionBar } from "../components/browse";
import { useAllowMature } from "../lib/mature";
import { useTranslation } from "../lib/i18n";
import { useProfiles } from "../lib/profiles-supabase";
import { findCatalogByKey, useAddons } from "../lib/addons";
import { AddonCatalogPage } from "../components/AddonCatalogPage";
import { EXPLORE_RAILS, EXPLORE_STALE } from "../lib/explore-rails";
import { CinemaExplore } from "../components/cinema/CinemaExplore";
import { useCinemaSkinAnywhere as useCinemaSkin } from "../lib/skin";
import { NetworkRailPage } from "../components/NetworkRailPage";
import { findNetworkRail } from "../lib/kids-home";
import {
  applyBrowseFilters,
  CATEGORIES,
  discoverTitles,
  trendingTitles,
  type BrowseTitle,
} from "../lib/tmdb-browse";

export const Route = createFileRoute("/explore")({
  validateSearch: (search: Record<string, unknown>): { rail?: string | undefined } => ({
    rail: typeof search["rail"] === "string" ? search["rail"].slice(0, 300) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Explore STREAM+" },
      {
        name: "description",
        content: "Explore movies and series by mood, genre, and runtime on STREAM+.",
      },
    ],
  }),
  component: ExploreRoute,
});

function ExploreRoute() {
  const { rail: railKey } = Route.useSearch();
  const cinema = useCinemaSkin();
  const addons = useAddons();
  const rail = findNetworkRail(railKey);
  const addonCatalog = findCatalogByKey(railKey, addons);
  // "See All" on a Home rail (Netflix, Disney…) opens that rail's own list instead of Discover.
  if (rail) return <NetworkRailPage key={rail.key} rail={rail} />;
  // The same for a rail from one of the viewer's catalog add-ons.
  if (addonCatalog) return <AddonCatalogPage key={railKey} source={addonCatalog} />;
  return cinema ? <CinemaExplore /> : <ExplorePage />;
}

const RAILS = EXPLORE_RAILS;

const STALE = EXPLORE_STALE;

function withPoster(titles: BrowseTitle[]) {
  return titles.filter((title) => title.poster).slice(0, 20);
}

function ExplorePage() {
  const { t } = useTranslation();
  const allowMature = useAllowMature();
  const { activeProfile } = useProfiles();
  const kidsOnly = activeProfile?.isKids === true;
  const [genre, setGenre] = useState<number | null>(null);
  const filters = useMemo(() => ({ allowMature, kidsOnly }), [allowMature, kidsOnly]);

  const featured = useQuery({
    queryKey: ["browse", "featured", kidsOnly],
    queryFn: () => (kidsOnly ? discoverTitles("movie", "", true) : trendingTitles()),
    staleTime: STALE,
  });
  const featuredTitles = useMemo(
    () =>
      applyBrowseFilters(featured.data ?? [], filters)
        .filter((title) => title.backdrop)
        .slice(0, 6),
    [featured.data, filters],
  );

  const popular = useQuery({
    queryKey: ["browse", "popular", genre ?? "all", kidsOnly],
    queryFn: () =>
      discoverTitles(
        "movie",
        genre ? `with_genres=${genre}&sort_by=popularity.desc` : "sort_by=popularity.desc",
        kidsOnly,
      ),
    staleTime: STALE,
  });
  const popularTitles = useMemo(
    () => withPoster(applyBrowseFilters(popular.data ?? [], filters)),
    [popular.data, filters],
  );

  const chip =
    "shrink-0 rounded-full px-6 py-3 text-[15px] font-semibold shadow-[0_0_0_1px_var(--border)] transition active:scale-95 desk:rounded-full desk:px-6 desk:text-base";

  return (
    <div className="app-canvas min-h-screen pb-28 text-foreground desk:pb-12">
      <div className="hidden desk:block">
        <MobileHeader />
      </div>
      <ScreenHeader title={t("Explore")} />

      <main className="mx-auto max-w-7xl desk:max-w-none desk:px-3">
        <div className="px-5 pt-1 desk:pt-6">
          <SearchPillLink />
        </div>

        <div className="mt-4">
          {featured.isLoading ? (
            <div className="mx-auto my-3 aspect-[16/10] w-[82%] max-w-[420px] animate-pulse rounded-3xl bg-foreground/5 desk:mx-5 desk:w-[34rem] desk:max-w-none desk:rounded-[2rem]" />
          ) : (
            <FeaturedCarousel titles={featuredTitles} />
          )}
        </div>

        {!kidsOnly && (
          <section className="mt-6" aria-labelledby="explore-categories">
            <h2
              id="explore-categories"
              className="mb-3 px-5 font-display text-lg font-bold desk:text-3xl"
            >
              {t("Categories")}
            </h2>
            <div className="no-scrollbar flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]">
              <button
                type="button"
                aria-pressed={genre === null}
                onClick={() => setGenre(null)}
                className={`${chip} ${genre === null ? "bg-primary text-primary-foreground" : "text-foreground/80 desk:bg-foreground/[0.08] desk:hover:bg-foreground/[0.14]"}`}
              >
                {t("All")}
              </button>
              {CATEGORIES.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  aria-pressed={genre === category.id}
                  onClick={() => setGenre(category.id)}
                  className={`${chip} ${genre === category.id ? "bg-primary text-primary-foreground" : "text-foreground/80 desk:bg-foreground/[0.08] desk:hover:bg-foreground/[0.14]"}`}
                >
                  {t(category.label)}
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="mt-7">
          <SectionBar title={t("Most popular")} href="/movies" />
          {popular.isLoading ? (
            <PosterRailSkeleton />
          ) : popular.isError ? (
            <p className="px-5 text-sm text-muted-foreground">
              {t("This category is temporarily unavailable.")}
            </p>
          ) : popularTitles.length ? (
            <PosterRail titles={popularTitles} />
          ) : (
            <p className="px-5 text-sm text-muted-foreground">{t("Nothing to show here yet.")}</p>
          )}
        </section>

        <div className="mt-7 space-y-8">
          {RAILS.map((rail) => (
            <DiscoverRail key={rail.key} rail={rail} filters={filters} />
          ))}
        </div>
      </main>
    </div>
  );
}

function DiscoverRail({
  rail,
  filters,
}: {
  rail: (typeof RAILS)[number];
  filters: { allowMature: boolean; kidsOnly: boolean };
}) {
  const { t } = useTranslation();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["explore", rail.key, filters.kidsOnly],
    queryFn: () => discoverTitles(rail.media, rail.params, filters.kidsOnly),
    staleTime: STALE,
  });
  const titles = useMemo(
    () => withPoster(applyBrowseFilters(data ?? [], filters)),
    [data, filters],
  );

  if (isError || (!isLoading && titles.length === 0)) return null;

  return (
    <section aria-label={t(rail.label)}>
      <SectionBar title={t(rail.label)} href={rail.href} />
      {isLoading ? <PosterRailSkeleton /> : <PosterRail titles={titles} />}
    </section>
  );
}

export default ExplorePage;
