import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Play, Search, SlidersHorizontal } from "lucide-react";
import { useAllowMature } from "../../lib/mature";
import { useProfiles } from "../../lib/profiles-supabase";
import { EXPLORE_RAILS, EXPLORE_STALE } from "../../lib/explore-rails";
import {
  applyBrowseFilters,
  CATEGORIES,
  discoverTitles,
  type BrowseTitle,
} from "../../lib/tmdb-browse";
import { triggerHaptic } from "../../lib/haptics";
import { useDesktopLayout } from "../../lib/skin";
import { useTranslation } from "../../lib/i18n";
import { CinemaChip, CinemaRail, CinemaScreen } from "./CinemaChrome";
import { BUBBLE_WIDTHS, BlobDefs } from "./CinemaCollection";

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
  const desktop = useDesktopLayout();
  const [genre, setGenre] = useState<number | null>(null);
  const filters = useMemo<Filters>(() => ({ allowMature, kidsOnly }), [allowMature, kidsOnly]);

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
      <BlobDefs />
      <header className="flex items-center gap-3 px-5 pb-5 pt-2 desk:hidden">
        <Link
          to="/search"
          onClick={() => triggerHaptic("light")}
          aria-label={t("Search")}
          className="flex h-14 min-w-0 flex-1 items-center gap-3 rounded-full ring-1 ring-white/25 px-5 text-white/55 transition active:scale-[0.98]"
        >
          <Search className="size-6 shrink-0 text-white/85" strokeWidth={1.9} />
          <span className="truncate text-[18px] font-medium">{t("Search movie")}</span>
        </Link>
        <Link
          to="/search"
          onClick={() => triggerHaptic("light")}
          aria-label={t("Filter results")}
          className="flex size-14 shrink-0 items-center justify-center rounded-full ring-1 ring-white/25 transition active:scale-90"
        >
          <SlidersHorizontal className="size-6" strokeWidth={2} />
        </Link>
      </header>

      <div className="hidden items-end justify-between gap-8 px-10 pb-6 pt-4 desk:flex">
        <h1 className="text-[44px] leading-[1.05] tracking-tight">
          <span className="font-extrabold">{t("Discover")}</span>{" "}
          <span className="font-light text-white/85">{t("Your Next")}</span>{" "}
          <span className="font-extrabold">{t("Favorite")}</span>
        </h1>
        <Link
          to="/search"
          onClick={() => triggerHaptic("light")}
          aria-label={t("Search")}
          className="tv-lift flex h-14 w-full max-w-md items-center gap-3 rounded-full px-6 text-white/55 ring-1 ring-white/25"
        >
          <Search className="size-6 shrink-0 text-white/85" strokeWidth={1.9} />
          <span className="truncate text-[18px] font-medium">{t("Search movie")}</span>
        </Link>
      </div>

      {!kidsOnly && (
        <div
          role="group"
          aria-label={t("Categories")}
          className="no-scrollbar flex gap-2.5 overflow-x-auto px-5 pb-5 [scrollbar-width:none] desk:flex-wrap desk:overflow-visible desk:px-10 desk:pb-8"
        >
          <CinemaChip active={genre === null} onClick={() => setGenre(null)}>
            {t("All")}
          </CinemaChip>
          {CATEGORIES.map((category) => (
            <CinemaChip
              key={category.id}
              active={genre === category.id}
              onClick={() => setGenre(category.id)}
            >
              {t(category.label)}
            </CinemaChip>
          ))}
        </div>
      )}

      <div className="px-5 pb-5 desk:hidden">
        <h1 className="text-[30px] leading-[1.1] tracking-tight">
          <span className="font-extrabold">{t("Discover")}</span>{" "}
          <span className="font-light text-white/85">{t("Your Next")}</span>
          <br />
          <span className="font-extrabold">{t("Favorite")}</span>
        </h1>
      </div>

      <div className="space-y-8 px-3.5 desk:space-y-12 desk:px-10">
        <Panel title={t("Top movies")} to="/movies" tinted>
          {popular.isLoading ? (
            <div className="aspect-[0.9] animate-pulse rounded-[32px] bg-white/[0.07]" />
          ) : popular.isError ? (
            <Note>{t("This category is temporarily unavailable.")}</Note>
          ) : popularTitles.length > 0 ? (
            desktop ? (
              <DesktopHero titles={popularTitles.slice(0, 8)} />
            ) : (
              <StackedCarousel titles={popularTitles.slice(0, 8)} />
            )
          ) : (
            <Note>{t("Nothing to show here yet.")}</Note>
          )}
        </Panel>

        {EXPLORE_RAILS.map((rail) => (
          <GenreRail key={rail.key} rail={rail} filters={filters} />
        ))}
      </div>
    </CinemaScreen>
  );
}

/** Section with a two-weight heading and an outlined "See all" pill; `tinted` adds the red glow. */
function Panel({
  title,
  to,
  tinted = false,
  children,
}: {
  title: string;
  to: string;
  tinted?: boolean;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const [first, ...rest] = title.split(" ");
  return (
    <section
      className={`pb-1 pt-1 ${
        tinted
          ? "overflow-hidden rounded-[36px] bg-gradient-to-b from-[#3a1216] to-black pt-5 pb-5 desk:pb-8 desk:pt-8"
          : ""
      }`}
    >
      <div className="mb-4 flex items-center justify-between gap-3 px-2.5 desk:mb-6 desk:px-4">
        <h2 className="min-w-0 truncate text-[24px] tracking-tight desk:text-[32px]">
          <span className="font-extrabold">{first}</span>
          {rest.length > 0 && <span className="font-light text-white/85"> {rest.join(" ")}</span>}
        </h2>
        <Link
          to={to}
          onClick={() => triggerHaptic("light")}
          className="shrink-0 rounded-full px-5 py-2.5 text-[15px] font-semibold ring-1 ring-white/25 transition active:scale-95"
        >
          {t("See all")}
        </Link>
      </div>
      {children}
    </section>
  );
}

/** The front poster is big; the next ones peek out behind it, smaller. Swipe or tap the dots. */
function StackedCarousel({ titles }: { titles: BrowseTitle[] }) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const start = useRef<number | null>(null);
  const active = titles[Math.min(index, titles.length - 1)]!;
  const go = (next: number) => {
    triggerHaptic("selection");
    setIndex(Math.max(0, Math.min(titles.length - 1, next)));
  };
  const open = {
    to: "/title/$id/$type",
    params: { id: String(active.id), type: active.type },
  } as const;

  return (
    <div>
      <div
        className="relative mx-5 h-[min(95vw,420px)] touch-pan-y select-none"
        onTouchStart={(event) => {
          start.current = event.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(event) => {
          const from = start.current;
          start.current = null;
          const to = event.changedTouches[0]?.clientX;
          if (from === null || to === undefined) return;
          if (to - from < -40) go(index + 1);
          else if (to - from > 40) go(index - 1);
        }}
      >
        {titles
          .map((title, position) => ({ title, offset: position - index }))
          .filter(({ offset }) => offset >= 0 && offset <= 2)
          .reverse()
          .map(({ title, offset }) => (
            <Link
              key={`${title.type}-${title.id}`}
              to="/title/$id/$type"
              params={{ id: String(title.id), type: title.type }}
              aria-label={title.name}
              tabIndex={offset === 0 ? 0 : -1}
              onClick={(event) => {
                if (offset !== 0) {
                  event.preventDefault();
                  go(index + offset);
                } else triggerHaptic("light");
              }}
              style={{
                left: `${offset * 15}%`,
                top: `${offset * 5}%`,
                bottom: `${offset * 5}%`,
                zIndex: 3 - offset,
                opacity: offset === 0 ? 1 : 1 - offset * 0.25,
              }}
              className="absolute w-[72%] overflow-hidden rounded-[28px] bg-[#222] shadow-2xl transition-all duration-300"
            >
              <img src={title.poster ?? ""} alt="" className="size-full object-cover" />
              {offset > 0 && <span className="absolute inset-0 bg-black/35" />}
              {offset === 0 && title.rating && (
                <span className="absolute bottom-3.5 right-3.5 rounded-2xl bg-[#f5c518] px-3.5 py-2 text-[14px] font-extrabold text-black">
                  IMDB {title.rating}
                </span>
              )}
            </Link>
          ))}
      </div>

      <div className="mt-5 flex items-center justify-between gap-3 px-5">
        <Link
          {...open}
          onClick={() => triggerHaptic("light")}
          className="min-w-0 truncate text-[22px] font-bold"
        >
          {active.name}
        </Link>
        <div
          className="flex shrink-0 items-center gap-1.5"
          role="tablist"
          aria-label={t("Featured titles")}
        >
          {titles.map((title, position) => (
            <button
              key={`${title.type}-${title.id}`}
              type="button"
              role="tab"
              aria-selected={position === index}
              aria-label={title.name}
              onClick={() => go(position)}
              className={`h-1.5 rounded-full transition-all ${
                position === index ? "w-6 bg-white" : "w-1.5 bg-white/30"
              }`}
            />
          ))}
        </div>
      </div>
      {active.genres.length > 0 && (
        <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]">
          {active.genres.slice(0, 4).map((genre) => (
            <span
              key={genre}
              className="shrink-0 rounded-full px-4 py-2 text-[14px] font-medium ring-1 ring-white/25"
            >
              {t(genre)}
            </span>
          ))}
        </div>
      )}
    </div>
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
              ? "aspect-[0.83] w-[44vw] max-w-[220px] rounded-[28px] desk:w-60 desk:max-w-none"
              : "aspect-[0.78] w-[22vw] min-w-[92px] max-w-[130px] rounded-[20px]"
          }`}
        />
      ))}
    </div>
  );
}

/** One genre rail of small posters, like Animations on Home. */
function GenreRail({ rail, filters }: { rail: (typeof EXPLORE_RAILS)[number]; filters: Filters }) {
  const { t } = useTranslation();
  const desktop = useDesktopLayout();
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
    <Panel title={t(rail.label)} to={rail.href}>
      {isLoading ? (
        <RailSkeleton />
      ) : (
        <CinemaRail className="items-start gap-3">
          {titles.map((title, index) => (
            <Link
              key={`${title.type}-${title.id}`}
              to="/title/$id/$type"
              params={{ id: String(title.id), type: title.type }}
              aria-label={title.name}
              onClick={() => triggerHaptic("light")}
              className={`tv-lift relative flex shrink-0 flex-col items-center transition active:scale-95 desk:w-[11.5rem] desk:max-w-none desk:items-start ${BUBBLE_WIDTHS[index % BUBBLE_WIDTHS.length]}`}
            >
              <span
                {...(desktop ? {} : { style: { clipPath: "url(#cinema-blob)" } })}
                className={`relative block w-full overflow-hidden bg-white/[0.09] ${
                  desktop ? "aspect-[2/3] rounded-2xl" : "aspect-square"
                }`}
              >
                <img
                  src={title.poster ?? ""}
                  alt=""
                  loading="lazy"
                  className={`absolute inset-0 size-full object-cover object-top ${desktop ? "" : "scale-110"}`}
                />
                {!desktop && index === 0 && (
                  <span className="absolute bottom-[8%] left-1/2 flex size-9 -translate-x-1/2 items-center justify-center rounded-full bg-white text-black shadow-lg">
                    <Play className="size-4 translate-x-px fill-current" />
                  </span>
                )}
              </span>
              <span className="mt-2 w-full truncate text-center text-[14px] font-medium desk:text-left desk:text-[16px]">
                {title.name}
              </span>
            </Link>
          ))}
        </CinemaRail>
      )}
    </Panel>
  );
}

/** Laptops and TVs: a wide banner of the featured title with the next ones as thumbnails. */
function DesktopHero({ titles }: { titles: BrowseTitle[] }) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const active = titles[Math.min(index, titles.length - 1)]!;
  const go = (next: number) => {
    triggerHaptic("selection");
    setIndex((next + titles.length) % titles.length);
  };
  const image = active.backdrop ?? active.poster ?? "";

  return (
    <div className="px-4">
      <div className="relative h-[min(46vw,560px)] overflow-hidden rounded-[32px] bg-[#1a1a1a]">
        <img
          key={image}
          src={image}
          alt=""
          className="absolute inset-0 size-full object-cover object-top fade-up"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/35 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
        <div className="absolute bottom-0 left-0 max-w-[46rem] space-y-4 p-10">
          <div className="flex flex-wrap items-center gap-2">
            {active.rating && (
              <span className="rounded-xl bg-[#f5c518] px-3 py-1.5 text-[14px] font-extrabold text-black">
                IMDB {active.rating}
              </span>
            )}
            {active.year && <span className="text-[15px] text-white/75">{active.year}</span>}
            {active.genres.slice(0, 3).map((genre) => (
              <span
                key={genre}
                className="rounded-full px-4 py-1.5 text-[14px] font-medium ring-1 ring-white/30"
              >
                {t(genre)}
              </span>
            ))}
          </div>
          <h3 className="text-[48px] font-extrabold leading-[1.05] tracking-tight">
            {active.name}
          </h3>
          <Link
            to="/title/$id/$type"
            params={{ id: String(active.id), type: active.type }}
            onClick={() => triggerHaptic("light")}
            className="tv-lift inline-flex h-14 items-center gap-2.5 rounded-full bg-white px-8 text-[17px] font-bold text-black"
          >
            <Play className="size-5 fill-current" /> {t("Watch")}
          </Link>
        </div>
        <button
          type="button"
          aria-label={t("Previous")}
          onClick={() => go(index - 1)}
          className="tv-lift absolute left-4 top-1/2 flex size-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 backdrop-blur"
        >
          <ChevronLeft className="size-6" />
        </button>
        <button
          type="button"
          aria-label={t("Next")}
          onClick={() => go(index + 1)}
          className="tv-lift absolute right-4 top-1/2 flex size-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 backdrop-blur"
        >
          <ChevronRight className="size-6" />
        </button>
      </div>
      <div className="mt-4 grid grid-cols-8 gap-3" role="tablist" aria-label={t("Featured titles")}>
        {titles.map((title, position) => (
          <button
            key={`${title.type}-${title.id}`}
            type="button"
            role="tab"
            aria-selected={position === index}
            aria-label={title.name}
            onClick={() => go(position)}
            className={`tv-lift aspect-video overflow-hidden rounded-xl bg-white/[0.08] transition ${
              position === index ? "ring-2 ring-white" : "opacity-60 hover:opacity-100"
            }`}
          >
            <img
              src={title.backdrop ?? title.poster ?? ""}
              alt=""
              loading="lazy"
              className="size-full object-cover"
            />
          </button>
        ))}
      </div>
    </div>
  );
}
