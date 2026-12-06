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
  Users,
} from "lucide-react";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import type { BrowseTitle } from "../../lib/tmdb-browse";
import type {
  DesktopTitleCast,
  DesktopTitleEpisode,
  DesktopTitleTab,
} from "../desktop/DesktopTitleView";
import { CinemaChip, CinemaSectionHeading } from "./CinemaChrome";
import { CinemaAddToCollection } from "./CinemaAddToCollection";

const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });

type CinemaTitleProps = {
  /** TMDB id, for "Add to collection". */
  mediaId: string;
  /** TMDB poster path or image URL, for "Add to collection". */
  posterPath?: string | null | undefined;
  name: string;
  mediaType: "movie" | "tv";
  imageBase: string;
  /** Wide artwork path (TMDB), falling back to the poster. */
  heroPath: string | null | undefined;
  overview: string;
  genres: string[];
  year: string;
  /** Empty string when the title has no rating yet. */
  rating: string;
  voteCount?: number | undefined;
  maturityRating: string | undefined;
  lengthLabel: string;
  saved: boolean;
  playLabel: string;
  onPlay: () => void;
  onToggleSaved: () => void;
  /** Series only: opens the watch-calendar planner. */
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
  /** The episode of the shown season that was opened last, if any. */
  lastWatchedEpisode?: number | null;
  onPlayEpisode: (episode: number) => void;
  cast: DesktopTitleCast[];
  details: { label: string; value: string }[];
  moreLikeThis: BrowseTitle[];
};

/**
 * Cinema skin title page for movies and series: a full-bleed hero with the big title, a white Play
 * pill, rounded dark tabs, episode cards, cast, details and "More like this". The route keeps all
 * the logic (watchlist, resume, PIN gate, player) and hands the result to this view.
 */
export function CinemaTitle({
  mediaId,
  posterPath,
  name,
  mediaType,
  imageBase,
  heroPath,
  overview,
  genres,
  year,
  rating,
  voteCount,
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
  lastWatchedEpisode,
  onPlayEpisode,
  cast,
  details,
  moreLikeThis,
}: CinemaTitleProps) {
  const { t } = useTranslation();
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [collecting, setCollecting] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const noteTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(noteTimer.current), []);

  const share = async () => {
    const result = await onShare();
    if (result !== "copied") return;
    setShareNote(t("Link copied"));
    window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => setShareNote(null), 2200);
  };

  const longOverview = overview.length > 180;
  const meta = [
    genres
      .slice(0, 2)
      .map((genre) => t(genre))
      .join(" · "),
    lengthLabel,
  ]
    .filter(Boolean)
    .join(" · ");
  const votes = voteCount ? compact.format(voteCount) : null;

  return (
    <div className="min-h-screen bg-black pb-36 text-white fade-up desk:hidden">
      <div className="mx-auto max-w-xl">
        {/* Hero artwork with the title over it */}
        <section className="relative aspect-[0.86] overflow-hidden rounded-b-[40px] bg-[#1a1a1a]">
          {heroPath && (
            <img
              src={`${imageBase}/w1280${heroPath}`}
              alt={name}
              className="size-full object-cover object-top"
            />
          )}
          <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/60 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/35 to-transparent" />

          <div className="absolute inset-x-0 top-0 flex items-center justify-between px-5 pt-[max(0.75rem,env(safe-area-inset-top))]">
            <button
              type="button"
              onClick={onBack}
              aria-label={t("Back")}
              className="flex size-[52px] items-center justify-center rounded-full bg-black/45 backdrop-blur-xl transition active:scale-90"
            >
              <ArrowLeft className="size-7" strokeWidth={2.1} />
            </button>
            <button
              type="button"
              onClick={() => void share()}
              aria-label={t("Share")}
              className="flex size-[52px] items-center justify-center rounded-full bg-black/45 backdrop-blur-xl transition active:scale-90"
            >
              <Share2 className="size-6" strokeWidth={1.9} />
            </button>
          </div>

          <div className="absolute inset-x-0 bottom-0 flex flex-col items-center px-6 pb-7">
            <h1 className="line-clamp-3 text-center font-display text-[36px] font-black uppercase leading-[0.95] tracking-tight drop-shadow-lg">
              {name}
            </h1>
            <div className="mt-4 flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("medium");
                  onPlay();
                }}
                aria-label={t("Play title")}
                className="flex size-10 items-center justify-center rounded-full bg-white/90 text-black transition active:scale-90"
              >
                <Play className="size-[18px] translate-x-px fill-current" />
              </button>
              {meta && <span className="text-[19px] font-medium text-white/90">{meta}</span>}
            </div>
            <div className="mt-4 flex items-center gap-7 text-[19px] font-medium">
              {rating && (
                <span className="flex items-center gap-2">
                  <Star className="size-7" strokeWidth={1.8} />
                  {rating}
                </span>
              )}
              {votes && (
                <span className="flex items-center gap-2">
                  <Users className="size-7" strokeWidth={1.8} />
                  {votes}
                </span>
              )}
              {year && <span className="text-white/80">{year}</span>}
              {maturityRating && (
                <span className="rounded-md border border-white/40 px-1.5 py-0.5 text-[14px] font-bold text-white/85">
                  {maturityRating}
                </span>
              )}
            </div>
          </div>
        </section>

        {shareNote && (
          <p
            role="status"
            className="fixed inset-x-0 top-[max(4.75rem,calc(env(safe-area-inset-top)+4rem))] z-50 mx-auto w-fit rounded-full bg-white px-4 py-2 text-[14px] font-semibold text-black shadow-lg"
          >
            {shareNote}
          </p>
        )}

        <div className="space-y-6 px-5 pt-6">
          {/* Actions */}
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("medium");
                  onPlay();
                }}
                className="flex h-14 min-w-0 flex-1 items-center justify-center gap-2.5 whitespace-nowrap rounded-full bg-white px-6 text-[18px] font-bold text-black transition active:scale-[0.98]"
              >
                <Play className="size-5 fill-current" />
                {playLabel}
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("light");
                  onToggleSaved();
                }}
                aria-pressed={saved}
                aria-label={saved ? t("Remove from my list") : t("Add to my list")}
                className={`flex size-14 shrink-0 items-center justify-center rounded-full transition active:scale-90 ${
                  saved ? "bg-white text-black" : "bg-white/[0.09] text-white"
                }`}
              >
                {saved ? (
                  <Check className="size-6" strokeWidth={2.4} />
                ) : (
                  <Plus className="size-6" strokeWidth={2.2} />
                )}
              </button>
              {mediaType === "tv" && onPlan && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic("light");
                    onPlan();
                  }}
                  aria-label={t("Plan when to watch this series")}
                  className="flex size-14 shrink-0 items-center justify-center rounded-full bg-white/[0.09] transition active:scale-90"
                >
                  <CalendarDays className="size-6" strokeWidth={1.9} />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                setCollecting(true);
              }}
              className="flex h-12 w-full items-center justify-center gap-2.5 rounded-full bg-white/[0.09] text-[16px] font-semibold transition active:scale-[0.98]"
            >
              <FolderPlus className="size-5" strokeWidth={1.9} />
              {t("Add to collection")}
            </button>
          </div>

          {/* Overview */}
          <div>
            <p
              className={`text-[16px] leading-relaxed text-white/70 ${
                longOverview && !overviewOpen ? "line-clamp-3" : ""
              }`}
            >
              {overview}
            </p>
            {longOverview && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("selection");
                  setOverviewOpen((open) => !open);
                }}
                aria-expanded={overviewOpen}
                className="mt-1 flex min-h-11 items-center text-[15px] font-semibold text-white"
              >
                {overviewOpen ? t("Show less") : t("Read more")}
              </button>
            )}
          </div>

          {/* Section tabs */}
          <div
            role="tablist"
            aria-label={t("Title sections")}
            className="flex gap-1 rounded-full bg-[#121212] p-1"
          >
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
                className={`h-12 flex-1 rounded-full text-[16px] font-semibold transition active:scale-95 ${
                  activeTab === tab.id ? "bg-white text-black" : "text-white/60"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Episodes */}
          {mediaType === "tv" && activeTab === "episodes" && (
            <section className="space-y-4">
              <div className="no-scrollbar -mx-5 flex gap-2.5 overflow-x-auto px-5 [scrollbar-width:none]">
                {seasons.map((season) => (
                  <CinemaChip
                    key={season}
                    active={selectedSeason === season}
                    onClick={() => onSelectSeason(season)}
                  >
                    {t("Season {number}", { number: season })}
                  </CinemaChip>
                ))}
              </div>

              <div className="space-y-3">
                {episodesLoading ? (
                  <div className="space-y-3" aria-label={t("Loading episodes")}>
                    {Array.from({ length: 3 }).map((_, index) => (
                      <div key={index} className="flex gap-3 rounded-[26px] bg-[#121212] p-3">
                        <div className="aspect-video w-32 shrink-0 animate-pulse rounded-[18px] bg-white/[0.07]" />
                        <div className="flex-1 space-y-2.5 py-2">
                          <div className="h-3.5 w-3/4 animate-pulse rounded-full bg-white/[0.07]" />
                          <div className="h-3 w-1/2 animate-pulse rounded-full bg-white/[0.07]" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  episodes.map((episode) => {
                    const selected = selectedEpisode === episode.episode_number;
                    const still = episode.still_path ?? heroPath;
                    const label = t("Episode {number}", { number: episode.episode_number });
                    return (
                      <button
                        key={episode.episode_number}
                        type="button"
                        onClick={() => {
                          triggerHaptic("medium");
                          onPlayEpisode(episode.episode_number);
                        }}
                        className={`flex w-full gap-3 rounded-[26px] bg-[#121212] p-3 text-left transition active:scale-[0.98] ${
                          selected ? "ring-2 ring-white/80" : ""
                        }`}
                      >
                        <span className="relative block aspect-video w-32 shrink-0 overflow-hidden rounded-[18px] bg-white/[0.08]">
                          {still && (
                            <img
                              src={`${imageBase}/w300${still}`}
                              alt=""
                              loading="lazy"
                              className="size-full object-cover"
                            />
                          )}
                          <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                            <span className="flex size-9 items-center justify-center rounded-full bg-white/90 text-black">
                              <Play className="size-4 translate-x-px fill-current" />
                            </span>
                          </span>
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col justify-center">
                          <span className="flex items-center justify-between gap-2">
                            <span className="flex min-w-0 items-center gap-2 text-[12px] font-bold uppercase tracking-wide text-white/55">
                              <span className="truncate">{label}</span>
                              {lastWatchedEpisode === episode.episode_number && (
                                <span className="shrink-0 whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-[10px] font-bold normal-case tracking-normal text-black">
                                  {t("Last watched")}
                                </span>
                              )}
                            </span>
                            {episode.air_date && (
                              <span className="shrink-0 text-[12px] text-white/40">
                                {episode.air_date}
                              </span>
                            )}
                          </span>
                          <span className="mt-1 block truncate text-[16px] font-semibold">
                            {episode.name || label}
                          </span>
                          <span className="mt-1 line-clamp-2 text-[13px] leading-snug text-white/50">
                            {episode.overview || t("No overview available for this episode.")}
                          </span>
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </section>
          )}

          {/* Cast */}
          {activeTab === "cast" &&
            (cast.length > 0 ? (
              <section className="touch-rail no-scrollbar -mx-5 flex gap-4 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
                {cast.map((person) => (
                  <div key={person.id} className="w-24 shrink-0 text-center">
                    <div className="mx-auto size-24 overflow-hidden rounded-full bg-white/[0.08]">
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
                    <p className="mt-2.5 truncate text-[15px] font-semibold">{person.name}</p>
                    {person.character && (
                      <p className="truncate text-[13px] text-white/50">{person.character}</p>
                    )}
                  </div>
                ))}
              </section>
            ) : (
              <p className="rounded-[32px] bg-[#121212] px-6 py-10 text-center text-[15px] text-white/55">
                {t("Cast information isn't available for this title.")}
              </p>
            ))}

          {/* Details */}
          {activeTab === "details" && (
            <section className="divide-y divide-white/10 overflow-hidden rounded-[32px] bg-[#121212]">
              {details.map((row) => (
                <div key={row.label} className="px-6 py-4">
                  <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-white/45">
                    {row.label}
                  </p>
                  <p className="mt-1.5 text-[16px] font-medium leading-snug">{row.value}</p>
                </div>
              ))}
            </section>
          )}
        </div>

        {/* More like this */}
        {moreLikeThis.length > 0 && (
          <section className="pt-9" aria-label={t("More like this")}>
            <CinemaSectionHeading title={t("More like this")} />
            <div className="touch-rail no-scrollbar mt-4 flex gap-3 overflow-x-auto px-5 [scrollbar-width:none]">
              {moreLikeThis.map((title) => (
                <Link
                  key={`${title.type}-${title.id}`}
                  to="/title/$id/$type"
                  params={{ id: String(title.id), type: title.type }}
                  aria-label={title.name}
                  onClick={() => triggerHaptic("light")}
                  className="relative block aspect-[0.78] w-[28vw] min-w-[112px] max-w-[150px] shrink-0 overflow-hidden rounded-[22px] bg-white/[0.08] transition active:scale-95"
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
