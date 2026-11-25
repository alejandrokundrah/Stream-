import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Play, Search, Star } from "lucide-react";
import { useAllowMature } from "../../lib/mature";
import { useProfiles } from "../../lib/profiles-supabase";
import { EXPLORE_RAILS, EXPLORE_STALE } from "../../lib/explore-rails";
import {
  applyBrowseFilters,
  CATEGORIES,
  discoverTitles,
  trendingTitles,
  type BrowseTitle,
} from "../../lib/tmdb-browse";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import { CinemaBell, CinemaScreen, CinemaSectionHeading, CinemaSeeAll } from "./CinemaChrome";

type Filters = { allowMature: boolean; kidsOnly: boolean };

function withPoster(titles: BrowseTitle[]) {
  return titles.filter((title) => title.poster).slice(0, 20);
}

/** Cinema skin Discover: same sources as the classic Explore page, drawn like the new Home. */
export function CinemaExplore() {
  const { t } = useTranslation();
  const allowMature = useAllowMature();
  const { activeProfile } = useProfiles();
  const kidsOnly = activeProfile?.isKids === true;
  const [genre, setGenre] = useState<number | null>(null);
  const filters = useMemo<Filters>(() => ({ allowMature, kidsOnly }), [allowMature, kidsOnly]);

  const featured = useQuery({
    queryKey: ["browse", "featured", kidsOnly],
    queryFn: () => (kidsOnly ? discoverTitles("movie", "", true) : trendingTitles()),
    staleTime: EXPLORE_STALE,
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
    staleTime: EXPLORE_STALE,
  });
  const popularTitles = useMemo(
    () => withPoster(applyBrowseFilters(popular.data ?? [], filters)),
    [popular.data, filters],
  );

  return (
    <CinemaScreen>
      <header className="flex items-center gap-3 px-5 pb-5 pt-2">
        <h1 className="shrink-0 text-[32px] font-extrabold leading-none tracking-tight">
          {t("Discover")}
        </h1>
        <Link
          to="/search"
          onClick={() => triggerHaptic("light")}
          aria-label={t("Search")}
          className="flex h-[52px] min-w-0 flex-1 items-center gap-3 rounded-full bg-white/[0.09] px-4 text-white/55 transition active:scale-[0.98]"
        >
          <Search className="size-[26px] shrink-0 text-white/80" strokeWidth={1.9} />
          <span className="truncate text-[19px] font-medium">{t("Search")}</span>
        </Link>
        <CinemaBell />
      </header>

      {!kidsOnly && (
        <div
          role="group"
          aria-label={t("Categories")}
          className="no-scrollbar flex gap-2.5 overflow-x-auto px-5 pb-6 [scrollbar-width:none]"
        >
          <Chip active={genre === null} onClick={() => setGenre(null)}>
            {t("All")}
          </Chip>
          {CATEGORIES.map((category) => (
            <Chip
              key={category.id}
              active={genre === category.id}
              onClick={() => setGenre(category.id)}
            >
              {t(category.label)}
            </Chip>
          ))}
        </div>
      )}

      <div className="space-y-9">
        {featured.isLoading ? (
          <div className="px-5">
            <div className="aspect-[1.05] animate-pulse rounded-[32px] bg-white/[0.07]" />
          </div>
        ) : (
          featuredTitles.length > 0 && <FeaturedRail titles={featuredTitles} />
        )}

        <section>
          <CinemaSectionHeading title={t("Most popular")} action={<CinemaSeeAll to="/movies" />} />
          {popular.isLoading ? (
            <RailSkeleton large />
          ) : popular.isError ? (
            <Note>{t("This category is temporarily unavailable.")}</Note>
          ) : popularTitles.length > 0 ? (
            <BigPosterRail titles={popularTitles} />
          ) : (
            <Note>{t("Nothing to show here yet.")}</Note>
          )}
        </section>

        {EXPLORE_RAILS.map((rail) => (
          <GenreRail key={rail.key} rail={rail} filters={filters} />
        ))}
      </div>
    </CinemaScreen>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => {
        triggerHaptic("selection");
        onClick();
      }}
      className={`shrink-0 rounded-full px-5 py-2.5 text-[17px] font-semibold transition active:scale-95 ${
        active ? "bg-white text-black" : "bg-white/[0.09] text-white/75"
      }`}
    >
      {children}
    </button>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="mt-4 px-5 text-[15px] text-white/50">{children}</p>;
}

function RailSkeleton({ large = false }: { large?: boolean }) {
  return (
    <div className="mt-4 flex gap-3 overflow-hidden px-5">
      {Array.from({ length: 4 }).map((_, index) => (
        <div
          key={index}
          className={`shrink-0 animate-pulse bg-white/[0.07] ${
            large
              ? "aspect-[0.83] w-[44vw] max-w-[220px] rounded-[28px]"
              : "aspect-[0.78] w-[22vw] min-w-[92px] max-w-[130px] rounded-[20px]"
          }`}
        />
      ))}
    </div>
  );
}

/** Big backdrop cards you swipe through: title, genres and rating over the artwork. */
function FeaturedRail({ titles }: { titles: BrowseTitle[] }) {
  const { t } = useTranslation();
  return (
    <section aria-label={t("Featured titles")}>
      <div className="touch-rail no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 [scrollbar-width:none]">
        {titles.map((title) => {
          const open = {
            to: "/title/$id/$type",
            params: { id: String(title.id), type: title.type },
          } as const;
          const meta = [title.genres.slice(0, 2).map((genre) => t(genre)).join(" · "), title.year]
            .filter(Boolean)
            .join(" · ");
          return (
            <div
              key={`${title.type}-${title.id}`}
              className="relative aspect-[1.05] w-[84vw] max-w-[420px] shrink-0 snap-start overflow-hidden rounded-[32px] bg-[#1a1a1a]"
            >
              <Link
                {...open}
                aria-label={title.name}
                onClick={() => triggerHaptic("light")}
                className="absolute inset-0 block"
              >
                <img src={title.backdrop ?? ""} alt="" className="size-full object-cover" />
                <span className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />
              </Link>

              {title.rating && (
                <span className="pointer-events-none absolute left-4 top-4 flex items-center gap-1.5 rounded-full bg-black/55 px-3.5 py-2 text-[16px] font-semibold backdrop-blur-md">
                  <Star className="size-4 fill-current" />
                  {title.rating}
                </span>
              )}

              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center px-5 pb-5">
                <h3 className="line-clamp-2 text-center font-display text-[30px] font-black uppercase leading-[0.95] tracking-tight drop-shadow-lg">
                  {title.name}
                </h3>
                <div className="pointer-events-auto mt-3.5 flex items-center gap-3">
                  <Link
                    {...open}
                    search={{ play: true }}
                    aria-label={t("Play")}
                    onClick={() => triggerHaptic("medium")}
                    className="flex size-9 items-center justify-center rounded-full bg-white/85 text-black transition active:scale-90"
                  >
                    <Play className="size-4 translate-x-px fill-current" />
                  </Link>
                  {meta && <span className="text-[18px] font-medium text-white/90">{meta}</span>}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Large rounded posters, like Upcoming on Home. */
function BigPosterRail({ titles }: { titles: BrowseTitle[] }) {
  return (
    <div className="touch-rail no-scrollbar mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 [scrollbar-width:none]">
      {titles.map((title) => (
        <Link
          key={`${title.type}-${title.id}`}
          to="/title/$id/$type"
          params={{ id: String(title.id), type: title.type }}
          aria-label={title.name}
          onClick={() => triggerHaptic("light")}
          className="relative block aspect-[0.83] w-[44vw] max-w-[220px] shrink-0 snap-start overflow-hidden rounded-[28px] bg-white/[0.08] transition active:scale-[0.97]"
        >
          <img src={title.poster ?? ""} alt="" loading="lazy" className="size-full object-cover" />
          {title.rating && (
            <span className="absolute left-3 top-3 flex items-center gap-1 rounded-full bg-black/55 px-3 py-1.5 text-[15px] font-semibold backdrop-blur-md">
              <Star className="size-3.5 fill-current" />
              {title.rating}
            </span>
          )}
        </Link>
      ))}
    </div>
  );
}

/** One genre rail of small posters, like Animations on Home. */
function GenreRail({
  rail,
  filters,
}: {
  rail: (typeof EXPLORE_RAILS)[number];
  filters: Filters;
}) {
  const { t } = useTranslation();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["explore", rail.key, filters.kidsOnly],
    queryFn: () => discoverTitles(rail.media, rail.params, filters.kidsOnly),
    staleTime: EXPLORE_STALE,
  });
  const titles = useMemo(
    () => withPoster(applyBrowseFilters(data ?? [], filters)),
    [data, filters],
  );

  if (isError || (!isLoading && titles.length === 0)) return null;

  return (
    <section aria-label={t(rail.label)}>
      <CinemaSectionHeading title={t(rail.label)} action={<CinemaSeeAll to={rail.href} />} />
      {isLoading ? (
        <RailSkeleton />
      ) : (
        <div className="touch-rail no-scrollbar mt-4 flex gap-3 overflow-x-auto px-5 [scrollbar-width:none]">
          {titles.map((title) => (
            <Link
              key={`${title.type}-${title.id}`}
              to="/title/$id/$type"
              params={{ id: String(title.id), type: title.type }}
              aria-label={title.name}
              onClick={() => triggerHaptic("light")}
              className="block aspect-[0.78] w-[22vw] min-w-[92px] max-w-[130px] shrink-0 overflow-hidden rounded-[20px] bg-white/[0.08] transition active:scale-95"
            >
              <img
                src={title.poster ?? ""}
                alt=""
                loading="lazy"
                className="size-full object-cover"
              />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
