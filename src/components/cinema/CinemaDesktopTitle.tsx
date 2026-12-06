import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  FolderPlus,
  Play,
  Plus,
  Share2,
  Star,
} from "lucide-react";
import { MobileHeader } from "../MobileHeader";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import type { BrowseTitle } from "../../lib/tmdb-browse";
import type {
  DesktopTitleCast,
  DesktopTitleEpisode,
  DesktopTitleTab,
} from "../desktop/DesktopTitleView";
import { CinemaAddToCollection } from "./CinemaAddToCollection";
import { CinemaRail, CinemaSectionHeading } from "./CinemaChrome";

type Props = {
  mediaId: string;
  name: string;
  mediaType: "movie" | "tv";
  imageBase: string;
  heroPath: string | null | undefined;
  posterPath: string | null | undefined;
  overview: string;
  genres: string[];
  year: string;
  rating: string;
  maturityRating: string | undefined;
  lengthLabel: string;
  saved: boolean;
  playLabel: string;
  onPlay: () => void;
  onToggleSaved: () => void;
  onPlan?: (() => void) | undefined;
  onBack: () => void;
  onShare: () => Promise<"shared" | "copied" | "none">;
  tabs: { id: DesktopTitleTab; label: string }[];
  activeTab: DesktopTitleTab;
  onTabChange: (tab: DesktopTitleTab) => void;
  seasons: number[];
  selectedSeason: number;
  onSelectSeason: (season: number) => void;
  episodes: DesktopTitleEpisode[];
  episodesLoading: boolean;
  selectedEpisode: number;
  lastWatchedEpisode?: number | null | undefined;
  onPlayEpisode: (episode: number) => void;
  cast: DesktopTitleCast[];
  details: { label: string; value: string }[];
  moreLikeThis: BrowseTitle[];
};

const glass =
  "flex items-center justify-center rounded-full bg-white/[0.12] text-white backdrop-blur-md transition hover:bg-white/25 active:scale-95";

/**
 * Cinema skin title page for laptops and TVs: black canvas, a big rounded hero with Watch / My List,
 * pill tabs, rounded episode cards, round cast photos, dark detail cards and "More like this".
 * The route keeps all the logic and hands the result to this view.
 */
export function CinemaDesktopTitle({
  mediaId,
  name,
  mediaType,
  imageBase,
  heroPath,
  posterPath,
  overview,
  genres,
  year,
  rating,
  maturityRating,
  lengthLabel,
  saved,
  playLabel,
  onPlay,
  onToggleSaved,
  onPlan,
  onBack,
  onShare,
  tabs,
  activeTab,
  onTabChange,
  seasons,
  selectedSeason,
  onSelectSeason,
  episodes,
  episodesLoading,
  selectedEpisode,
  lastWatchedEpisode = null,
  onPlayEpisode,
  cast,
  details,
  moreLikeThis,
}: Props) {
  const { t } = useTranslation();
  const [shareNote, setShareNote] = useState("");
  const [collecting, setCollecting] = useState(false);
  const noteTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(noteTimer.current), []);

  const share = async () => {
    const result = await onShare();
    if (result !== "copied") return;
    setShareNote(t("Link copied"));
    window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => setShareNote(""), 2200);
  };

  const art = heroPath ? `${imageBase}/original${heroPath}` : null;
  const poster = posterPath ? `${imageBase}/w500${posterPath}` : null;
  const showPoster = Boolean(poster && heroPath && heroPath !== posterPath);
  const chips = [mediaType === "tv" ? t("Series") : t("Movie"), ...genres.slice(0, 3).map((g) => t(g))];

  const pill = (active: boolean) =>
    `tv-lift flex min-h-12 items-center whitespace-nowrap rounded-full px-6 text-[17px] font-semibold transition active:scale-95 ${
      active ? "bg-white text-black" : "bg-white/[0.09] text-white/75 hover:bg-white/[0.16]"
    }`;

  return (
    <div className="cinema-settings min-h-screen bg-black pb-16 text-white fade-up">
      <MobileHeader />
      <div className="mx-auto max-w-[96rem] px-5 pt-6">
        <section
          aria-label={name}
          className="relative isolate h-[36rem] overflow-hidden rounded-[32px] bg-[#121212]"
        >
          {art && (
            <img
              src={art}
              alt=""
              className="absolute inset-0 size-full animate-in fade-in object-cover object-[70%_20%] duration-700"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[linear-gradient(90deg,rgba(0,0,0,0.92)_0%,rgba(0,0,0,0.6)_42%,rgba(0,0,0,0.05)_78%),linear-gradient(0deg,rgba(0,0,0,0.85)_0%,transparent_52%)]"
          />

          {/* Content first in the DOM so a remote lands on Watch, not on Back. */}
          <div className="absolute inset-y-0 left-0 z-10 flex w-[64%] flex-col justify-end gap-4 p-10 pb-12 xl:w-[58%]">
            <div className="flex flex-wrap gap-2">
              {chips.map((label) => (
                <span
                  key={label}
                  className="rounded-full bg-white/[0.14] px-4 py-1.5 text-[15px] font-medium backdrop-blur-md"
                >
                  {label}
                </span>
              ))}
            </div>
            <h1 className="line-clamp-2 text-5xl font-black leading-[1.04] tracking-tight xl:text-6xl">
              {name}
            </h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[17px] text-white/80">
              {rating && (
                <span className="flex items-center gap-1.5 rounded-full bg-white/[0.14] px-3.5 py-1.5 text-[15px] font-bold backdrop-blur-md">
                  <Star className="size-4 fill-current" />
                  {rating}
                </span>
              )}
              {year && <span className="font-semibold">{year}</span>}
              {maturityRating && (
                <span className="rounded-md border border-white/40 px-2 py-0.5 text-xs font-bold">
                  {maturityRating}
                </span>
              )}
              {lengthLabel && <span className="font-semibold">{lengthLabel}</span>}
            </div>
            <p className="line-clamp-3 max-w-2xl text-lg leading-relaxed text-white/75">{overview}</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onPlay}
                className="tv-lift flex h-16 items-center gap-3 whitespace-nowrap rounded-full bg-white px-9 text-xl font-bold text-black transition hover:bg-white/90 active:scale-95"
              >
                <Play className="size-6 fill-current" />
                {playLabel}
              </button>
              <button
                type="button"
                aria-pressed={saved}
                onClick={() => {
                  triggerHaptic("selection");
                  onToggleSaved();
                }}
                className="tv-lift flex h-16 items-center gap-3 whitespace-nowrap rounded-full bg-white/[0.14] px-8 text-xl font-semibold backdrop-blur-md transition hover:bg-white/25 active:scale-95"
              >
                {saved ? <Check className="size-6" /> : <Plus className="size-6" />}
                {saved ? t("In My List") : t("My List")}
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("light");
                  setCollecting(true);
                }}
                className="tv-lift flex h-16 items-center gap-3 whitespace-nowrap rounded-full bg-white/[0.14] px-8 text-xl font-semibold backdrop-blur-md transition hover:bg-white/25 active:scale-95"
              >
                <FolderPlus className="size-6" />
                {t("Add to collection")}
              </button>
              {onPlan && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic("selection");
                    onPlan();
                  }}
                  className="tv-lift flex h-16 items-center gap-3 whitespace-nowrap rounded-full bg-white/[0.14] px-8 text-xl font-semibold backdrop-blur-md transition hover:bg-white/25 active:scale-95"
                >
                  <CalendarDays className="size-6" />
                  {t("Plan")}
                </button>
              )}
            </div>
          </div>

          {showPoster && (
            <img
              src={poster ?? undefined}
              alt=""
              className="absolute bottom-10 right-10 z-10 hidden aspect-[2/3] w-[12rem] rounded-[28px] object-cover shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)] ring-1 ring-white/15 xl:block"
            />
          )}

          <button
            type="button"
            onClick={onBack}
            aria-label={t("Back")}
            className={`${glass} tv-lift absolute left-8 top-7 z-20 size-[52px]`}
          >
            <ArrowLeft className="size-7" strokeWidth={2.2} />
          </button>
          <div className="absolute right-8 top-7 z-20 flex items-center gap-3">
            {shareNote && (
              <span
                role="status"
                className="rounded-full bg-white/[0.14] px-4 py-2 text-sm font-semibold backdrop-blur-md"
              >
                {shareNote}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                void share();
              }}
              aria-label={t("Share")}
              className={`${glass} tv-lift size-[52px]`}
            >
              <Share2 className="size-6" />
            </button>
          </div>
        </section>

        <div className="mt-9 space-y-7">
          <div role="tablist" aria-label={t("Title sections")} className="flex items-center gap-2.5">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => {
                  triggerHaptic("selection");
                  onTabChange(tab.id);
                }}
                className={pill(activeTab === tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {mediaType === "tv" && activeTab === "episodes" && (
            <section className="space-y-5" aria-label={t("Episodes")}>
              <div className="flex flex-wrap gap-2.5">
                {seasons.map((season) => (
                  <button
                    key={season}
                    type="button"
                    aria-pressed={selectedSeason === season}
                    onClick={() => {
                      triggerHaptic("selection");
                      onSelectSeason(season);
                    }}
                    className={pill(selectedSeason === season)}
                  >
                    {t("Season {n}", { n: season })}
                  </button>
                ))}
              </div>

              {episodesLoading ? (
                <div className="grid grid-cols-2 gap-4" aria-label={t("Loading episodes")}>
                  {Array.from({ length: 4 }).map((_, index) => (
                    <div key={index} className="flex gap-4 rounded-[28px] bg-[#121212] p-3">
                      <div className="aspect-video w-56 shrink-0 animate-pulse rounded-[20px] bg-white/[0.07]" />
                      <div className="flex-1 space-y-3 py-2">
                        <div className="h-3 w-1/3 animate-pulse rounded bg-white/[0.07]" />
                        <div className="h-4 w-3/4 animate-pulse rounded bg-white/[0.07]" />
                        <div className="h-3 w-full animate-pulse rounded bg-white/[0.07]" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <ul className="grid grid-cols-2 gap-4">
                  {episodes.map((episode) => {
                    const still = episode.still_path ?? heroPath;
                    const selected = selectedEpisode === episode.episode_number;
                    return (
                      <li key={episode.episode_number}>
                        <button
                          type="button"
                          onClick={() => onPlayEpisode(episode.episode_number)}
                          className={`tv-lift group flex w-full gap-4 rounded-[28px] bg-[#121212] p-3 text-left transition hover:bg-[#1a1a1a] ${
                            selected ? "ring-2 ring-white" : ""
                          }`}
                        >
                          <span className="relative block aspect-video w-56 shrink-0 overflow-hidden rounded-[20px] bg-white/10">
                            {still && (
                              <img
                                src={`${imageBase}/w300${still}`}
                                alt=""
                                loading="lazy"
                                className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
                              />
                            )}
                            <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                              <span className="flex size-11 items-center justify-center rounded-full bg-white text-black">
                                <Play className="size-4 translate-x-px fill-current" />
                              </span>
                            </span>
                          </span>
                          <span className="flex min-w-0 flex-1 flex-col justify-center py-1 pr-3">
                            <span className="flex items-center justify-between gap-3">
                              <span className="flex min-w-0 items-center gap-2 text-[13px] font-bold uppercase tracking-wide text-white/55">
                                <span className="truncate">
                                  {t("Episode {n}", { n: episode.episode_number })}
                                </span>
                                {lastWatchedEpisode === episode.episode_number && (
                                  <span className="shrink-0 whitespace-nowrap rounded-full bg-white/15 px-2 py-0.5 text-[10px] normal-case tracking-normal text-white">
                                    {t("Last watched")}
                                  </span>
                                )}
                              </span>
                              {episode.air_date && (
                                <span className="shrink-0 text-xs text-white/45">
                                  {episode.air_date}
                                </span>
                              )}
                            </span>
                            <span className="mt-1 block truncate text-xl font-bold">
                              {episode.name || t("Episode {n}", { n: episode.episode_number })}
                            </span>
                            <span className="mt-1 line-clamp-2 text-[15px] leading-relaxed text-white/55">
                              {episode.overview || t("No overview available for this episode.")}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {activeTab === "cast" &&
            (cast.length > 0 ? (
              <ul
                className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-6"
                aria-label={t("Cast")}
              >
                {cast.map((person) => (
                  <li key={person.id} className="text-center">
                    <div className="mx-auto size-28 overflow-hidden rounded-full bg-[#121212] ring-1 ring-white/10">
                      <img
                        src={
                          person.profile_path
                            ? `${imageBase}/w185${person.profile_path}`
                            : "/placeholder.svg"
                        }
                        alt={person.name}
                        loading="lazy"
                        className="size-full object-cover"
                      />
                    </div>
                    <p className="mt-3 truncate text-[16px] font-semibold">{person.name}</p>
                    {person.character && (
                      <p className="truncate text-[14px] text-white/55">{person.character}</p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-[32px] bg-[#121212] p-10 text-center text-[16px] text-white/55">
                {t("Cast information isn't available for this title.")}
              </p>
            ))}

          {activeTab === "details" && (
            <dl className="grid grid-cols-3 gap-4">
              {details.map((row) => (
                <div key={row.label} className="rounded-[28px] bg-[#121212] p-6">
                  <dt className="text-[12px] font-bold uppercase tracking-[0.14em] text-white/45">
                    {row.label}
                  </dt>
                  <dd className="mt-2 text-[17px] font-medium leading-snug">{row.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        {moreLikeThis.length > 0 && (
          <section className="mt-12" aria-label={t("More like this")}>
            <div className="-mx-5">
              <CinemaSectionHeading title={t("More like this")} />
              <CinemaRail className="gap-3.5">
                {moreLikeThis.map((title) => (
                  <Link
                    key={`${title.type}-${title.id}`}
                    to="/title/$id/$type"
                    params={{ id: String(title.id), type: title.type }}
                    aria-label={title.name}
                    onClick={() => triggerHaptic("light")}
                    className="tv-lift relative block aspect-[0.78] w-44 shrink-0 overflow-hidden rounded-[22px] bg-white/[0.08] transition active:scale-95"
                  >
                    <img
                      src={title.poster ?? ""}
                      alt=""
                      loading="lazy"
                      className="size-full object-cover object-top"
                    />
                  </Link>
                ))}
              </CinemaRail>
            </div>
          </section>
        )}
      </div>

      {collecting && (
        <CinemaAddToCollection
          item={{ mediaId, mediaType, title: name, posterPath: posterPath ?? null }}
          onClose={() => setCollecting(false)}
        />
      )}
    </div>
  );
}
