import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { MobileHeader } from "../components/MobileHeader";
import { ScreenHeader } from "../components/ScreenHeader";
import { SearchPillLink } from "../components/SearchPill";
import { TitleRow } from "../components/browse";
import { CinemaTopSearches } from "../components/cinema/CinemaTopSearches";
import { useCinemaSkinAnywhere as useCinemaSkin } from "../lib/skin";
import { useAllowMature } from "../lib/mature";
import { useProfiles } from "../lib/profiles-supabase";
import { useTranslation } from "../lib/i18n";
import { applyBrowseFilters, discoverTitles, genreLine, trendingTitles } from "../lib/tmdb-browse";

export const Route = createFileRoute("/top-searches")({
  head: () => ({
    meta: [
      { title: "Top Searches | STREAM+" },
      { name: "description", content: "The movies and series people are looking for right now." },
    ],
  }),
  component: TopSearchesPage,
});

function TopSearchesPage() {
  const { t } = useTranslation();
  const allowMature = useAllowMature();
  const { activeProfile } = useProfiles();
  const kidsOnly = activeProfile?.isKids === true;
  const cinema = useCinemaSkin();
  const filters = useMemo(() => ({ allowMature, kidsOnly }), [allowMature, kidsOnly]);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["browse", "featured", kidsOnly],
    queryFn: () => (kidsOnly ? discoverTitles("movie", "", true) : trendingTitles()),
    staleTime: 1000 * 60 * 30,
  });
  const titles = useMemo(
    () =>
      applyBrowseFilters(data ?? [], filters)
        .filter((title) => title.backdrop ?? title.poster)
        .slice(0, 20),
    [data, filters],
  );

  if (cinema) return <CinemaTopSearches titles={titles} loading={isLoading} error={isError} />;

  return (
    <div className="app-canvas min-h-screen pb-28 text-foreground desk:pb-12">
      <div className="hidden desk:block">
        <MobileHeader />
      </div>
      <ScreenHeader title={t("Top Searches")} />

      <main className="mx-auto max-w-3xl">
        <div className="px-5 pt-1 desk:pt-6">
          <SearchPillLink />
        </div>

        <h2 className="mb-4 mt-8 px-5 font-display text-xl font-bold">{t("Top Searches")}</h2>

        {isLoading ? (
          <ul className="space-y-4 px-5" aria-hidden="true">
            {Array.from({ length: 6 }).map((_, index) => (
              <li key={index} className="flex items-center gap-4">
                <div className="aspect-[16/10] w-[38%] max-w-[190px] animate-pulse rounded-2xl bg-foreground/5" />
                <div className="h-10 flex-1 animate-pulse rounded-xl bg-foreground/5" />
              </li>
            ))}
          </ul>
        ) : isError ? (
          <p className="px-5 text-sm text-muted-foreground">
            {t("Top searches are unavailable right now.")}
          </p>
        ) : (
          <ul className="space-y-4 px-5">
            {titles.map((title) => (
              <TitleRow
                key={`${title.type}-${title.id}`}
                to="/title/$id/$type"
                params={{ id: String(title.id), type: title.type }}
                image={title.backdrop ?? title.poster}
                name={title.name}
                detail={genreLine(title, t)}
              />
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
