import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Play } from "lucide-react";
import {
  ADULT_NETWORK_RAILS,
  fetchKidsNetwork,
  fetchKidsTopSearches,
  fetchKidsTopTen,
  fetchTrendingTopSearches,
  fetchTrendingTopTen,
  KIDS_NETWORK_RAILS,
  type KidsNetworkRail,
} from "../../lib/kids-home";
import { applyBrowseFilters, genreLine, type BrowseTitle } from "../../lib/tmdb-browse";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import { CinemaSectionHeading, CinemaSeeAll } from "./CinemaChrome";

const STALE = 1000 * 60 * 30;

type Filters = { allowMature: boolean; kidsOnly: boolean };

function open(title: BrowseTitle) {
  return {
    to: "/title/$id/$type",
    params: { id: String(title.id), type: title.type },
  } as const;
}

/**
 * Shelves under the Cinema Home header: Top 10, Top Searches, then one rail per studio or service.
 * Kids profiles get children's channels, everyone else gets the big streaming services.
 */
export function CinemaKidsRails({ filters }: { filters: Filters }) {
  const kids = filters.kidsOnly;
  return (
    <>
      <TopTen filters={filters} />
      <TopSearches filters={filters} />
      {(kids ? KIDS_NETWORK_RAILS : ADULT_NETWORK_RAILS).map((rail) => (
        <NetworkRail key={rail.key} rail={rail} filters={filters} />
      ))}
    </>
  );
}

/** Big white outlined numerals beside each poster, like the Top 10 shelves on streaming apps. */
function TopTen({ filters }: { filters: Filters }) {
  const { t } = useTranslation();
  const { data = [] } = useQuery({
    queryKey: ["kids-home", "top10", filters.kidsOnly, filters.allowMature],
    queryFn: () => (filters.kidsOnly ? fetchKidsTopTen(filters) : fetchTrendingTopTen(filters)),
    staleTime: STALE,
  });
  if (data.length === 0) return null;

  return (
    <section aria-label={t("Top 10 Today")}>
      <CinemaSectionHeading title={t("Top 10 Today")} />
      <ol className="touch-rail no-scrollbar mt-4 flex gap-1 overflow-x-auto px-5 [scrollbar-width:none]">
        {data.map((title, index) => (
          <li key={`${title.type}-${title.id}`} className="shrink-0">
            <Link
              {...open(title)}
              aria-label={`${index + 1}. ${title.name}`}
              onClick={() => triggerHaptic("light")}
              className="flex items-end transition active:scale-95"
            >
              <span
                aria-hidden="true"
                className="-mr-4 mb-1 select-none text-[124px] font-black leading-[0.8] tracking-[-0.08em] text-black [-webkit-text-stroke:3px_rgba(255,255,255,0.85)]"
              >
                {index + 1}
              </span>
              <span className="relative z-10 block aspect-[0.7] w-[30vw] min-w-[110px] max-w-[140px] overflow-hidden rounded-[22px] bg-white/[0.08]">
                {title.poster && (
                  <img
                    src={title.poster}
                    alt=""
                    loading="lazy"
                    className="size-full object-cover"
                  />
                )}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Wide rows of what other kids are looking for, same source as the Top Searches page. */
function TopSearches({ filters }: { filters: Filters }) {
  const { t } = useTranslation();
  const { data = [] } = useQuery({
    queryKey: ["kids-home", "top-searches", filters.kidsOnly, filters.allowMature],
    queryFn: () =>
      filters.kidsOnly ? fetchKidsTopSearches(filters) : fetchTrendingTopSearches(filters),
    staleTime: STALE,
  });
  const items = data.filter((title) => title.backdrop ?? title.poster).slice(0, 10);
  if (items.length === 0) return null;

  return (
    <section aria-label={t("Top Searches")}>
      <CinemaSectionHeading title={t("Top Searches")} action={<CinemaSeeAll to="/top-searches" />} />
      <div className="touch-rail no-scrollbar mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 [scrollbar-width:none]">
        {items.map((title) => (
          <Link
            key={`${title.type}-${title.id}`}
            {...open(title)}
            aria-label={title.name}
            onClick={() => triggerHaptic("light")}
            className="relative block aspect-video w-[72vw] max-w-[320px] shrink-0 snap-start overflow-hidden rounded-[26px] bg-white/[0.08] transition active:scale-[0.97]"
          >
            <img
              src={title.backdrop ?? title.poster ?? ""}
              alt=""
              loading="lazy"
              className="size-full object-cover"
            />
            <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
            <span className="absolute inset-x-4 bottom-3 flex items-end justify-between gap-3">
              <span className="min-w-0">
                <span className="line-clamp-1 block text-[18px] font-bold leading-tight">
                  {title.name}
                </span>
                <span className="block truncate text-[14px] text-white/70">{genreLine(title)}</span>
              </span>
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-black">
                <Play className="size-[18px] translate-x-px fill-current" />
              </span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

/** One studio or channel: Disney, Nickelodeon, Cartoon Network, Pixar, DreamWorks… */
function NetworkRail({ rail, filters }: { rail: KidsNetworkRail; filters: Filters }) {
  const { t } = useTranslation();
  const { data = [] } = useQuery({
    queryKey: ["kids-home", "network", rail.key],
    queryFn: () => fetchKidsNetwork(rail),
    staleTime: STALE,
  });
  const items = applyBrowseFilters(data, filters).slice(0, 16);
  if (items.length === 0) return null;

  return (
    <section aria-label={t(rail.label)}>
      <CinemaSectionHeading title={t(rail.label)} action={<CinemaSeeAll to={filters.kidsOnly ? "/kids" : "/explore"} />} />
      <div className="touch-rail no-scrollbar mt-4 flex gap-3 overflow-x-auto px-5 [scrollbar-width:none]">
        {items.map((title) => (
          <Link
            key={`${title.type}-${title.id}`}
            {...open(title)}
            aria-label={title.name}
            onClick={() => triggerHaptic("light")}
            className="block aspect-[0.78] w-[30vw] min-w-[110px] max-w-[150px] shrink-0 overflow-hidden rounded-[22px] bg-white/[0.08] transition active:scale-95"
          >
            <img
              src={title.poster ?? ""}
              alt=""
              loading="lazy"
              className="size-full object-cover object-top"
            />
          </Link>
        ))}
      </div>
    </section>
  );
}
