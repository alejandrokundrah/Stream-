import { ArrowLeft, CalendarDays, Check, Play, Plus, Share2, Star } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { triggerHaptic } from "../../lib/haptics";

import { useTranslation } from "../../lib/i18n";
export type DesktopTitleEpisode = {
  episode_number: number;
  name: string;
  overview?: string;
  still_path?: string | null;
  air_date?: string | null;
};

export type DesktopTitleCast = {
  id: number;
  name: string;
  character?: string;
  profile_path?: string | null;
};

export type DesktopTitleTab = "episodes" | "cast" | "details";

type DesktopTitleViewProps = {
  name: string;
  mediaType: "movie" | "tv";
  imageBase: string;
  /** Wide artwork path (TMDB), falling back to the poster. */
  heroPath: string | null | undefined;
  posterPath: string | null | undefined;
  overview: string;
  genres: string[];
  year: string;
  /** Empty string when the title has no rating yet. */
  rating: string;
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
  /** Rails shown under the tabs, such as "More like this". */
  children?: ReactNode;
};

const tabPill = (active: boolean) =>
  `flex min-h-11 items-center whitespace-nowrap rounded-full px-5 text-[0.9375rem] font-semibold transition-colors xl:px-6 ${
    active
      ? "bg-foreground/[0.12] text-foreground shadow-[inset_0_0_0_1px_var(--border)]"
      : "text-foreground/70 hover:bg-foreground/[0.07] hover:text-foreground"
  }`;

const glassButton =
  "flex items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md transition hover:bg-white/25 active:scale-95";

/**
 * The title page for desktop and TV: the same full-bleed hero as Home (artwork, left-hand gradient,
 * chips, big title, Watch / My List), then pill tabs with wide episode cards, cast and details, and
 * the "More like this" rail. Phones keep their own layout, so this is hidden below the `desk`
 * breakpoint.
 */
export function DesktopTitleView({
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
  children,
}: DesktopTitleViewProps) {
  const { t } = useTranslation();
  const [shareNote, setShareNote] = useState("");
  const noteTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(noteTimer.current), []);

  const share = async () => {
    const result = await onShare();
    if (result !== "copied") return;
    setShareNote("Link copied");
    window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => setShareNote(""), 2200);
  };

  const art = heroPath ? `${imageBase}/original${heroPath}` : null;
  const poster = posterPath ? `${imageBase}/w500${posterPath}` : null;
  const showPoster = Boolean(poster && heroPath && heroPath !== posterPath);
  const chips = [mediaType === "tv" ? "Series" : "Movie", ...genres.slice(0, 3)];

  return (
    <div className="hidden desk:block">
      <section
        aria-label={name}
        className="force-dark relative isolate mx-5 mt-5 h-[36rem] overflow-hidden rounded-[2rem] bg-black text-foreground shadow-[0_30px_80px_-40px_rgba(0,0,0,0.9)]"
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
          className="absolute inset-0 bg-[linear-gradient(90deg,rgba(0,0,0,0.9)_0%,rgba(0,0,0,0.58)_42%,rgba(0,0,0,0.05)_78%),linear-gradient(0deg,rgba(0,0,0,0.78)_0%,transparent_50%)]"
        />

        {/* Content comes first in the DOM so a remote lands on Watch, not on Back. */}
        <div className="absolute inset-y-0 left-0 z-10 flex w-[64%] flex-col justify-end gap-4 p-10 pb-12 xl:w-[58%]">
          <div className="flex flex-wrap gap-2">
            {chips.map((label) => (
              <span
                key={label}
                className="rounded-full bg-white/15 px-4 py-1.5 text-sm font-medium text-white backdrop-blur-md"
              >
                {label}
              </span>
            ))}
          </div>

          <h1 className="line-clamp-2 font-display text-5xl font-bold leading-[1.08] tracking-tight text-white xl:text-6xl">
            {name}
          </h1>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-base text-white/80">
            {rating && (
              <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-sm font-bold text-white backdrop-blur-md">
                <Star className="size-4 fill-amber-400 text-amber-400" />
                {rating}
              </span>
            )}
            {year && <span className="font-semibold">{year}</span>}
            {maturityRating && (
              <span className="rounded-md border border-white/40 px-2 py-0.5 text-xs font-bold text-white/90">
                {maturityRating}
              </span>
            )}
            {lengthLabel && <span className="font-semibold">{lengthLabel}</span>}
          </div>

          <p className="line-clamp-3 max-w-2xl text-base leading-relaxed text-white/80">
            {overview}
          </p>

          <div className="mt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={onPlay}
              className="flex min-h-14 items-center gap-2.5 whitespace-nowrap rounded-full bg-white px-8 text-base font-bold text-black transition hover:bg-white/90 active:scale-95"
            >
              <Play className="size-5 fill-current" />
              {playLabel}
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic("selection");
                onToggleSaved();
              }}
              aria-pressed={saved}
              className="flex min-h-14 items-center gap-2.5 whitespace-nowrap rounded-full border-2 border-white/80 px-7 text-base font-bold text-white transition hover:bg-white/15 active:scale-95"
            >
              {saved ? <Check className="size-5" /> : <Plus className="size-5" />}
              {saved ? "In My List" : "My List"}
            </button>
            {onPlan && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("selection");
                  onPlan();
                }}
                className="flex min-h-14 items-center gap-2.5 whitespace-nowrap rounded-full border-2 border-white/80 px-7 text-base font-bold text-white transition hover:bg-white/15 active:scale-95"
              >
                <CalendarDays className="size-5" />
                {t("Plan")}
              </button>
            )}
          </div>
        </div>

        {showPoster && (
          <img
            src={poster ?? undefined}
            alt=""
            className="absolute bottom-10 right-10 z-10 hidden aspect-[2/3] w-[12rem] rounded-[1.5rem] object-cover shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)] ring-1 ring-white/15 xl:block"
          />
        )}

        <button
          type="button"
          onClick={onBack}
          aria-label={t("Back")}
          className={`${glassButton} absolute left-8 top-7 z-20 min-h-12 gap-2 px-5 text-sm font-semibold`}
        >
          <ArrowLeft className="size-5" />
          {t("Back")}
        </button>
        <div className="absolute right-8 top-7 z-20 flex items-center gap-3">
          {shareNote && (
            <span
              role="status"
              className="rounded-full bg-white/15 px-4 py-2 text-sm font-semibold text-white backdrop-blur-md"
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
            className={`${glassButton} size-12`}
          >
            <Share2 className="size-5" />
          </button>
        </div>
      </section>

      <div className="mx-5 mt-8 space-y-6">
        <div role="tablist" aria-label={t("Title sections")} className="flex items-center gap-2">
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
              className={tabPill(activeTab === tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {mediaType === "tv" && activeTab === "episodes" && (
          <section className="space-y-5" aria-label={t("Episodes")}>
            <div className="flex flex-wrap gap-2">
              {seasons.map((season) => (
                <button
                  key={season}
                  type="button"
                  aria-pressed={selectedSeason === season}
                  onClick={() => {
                    triggerHaptic("selection");
                    onSelectSeason(season);
                  }}
                  className={`min-h-11 shrink-0 rounded-full px-5 text-sm font-semibold transition ${
                    selectedSeason === season
                      ? "bg-foreground text-background"
                      : "bg-foreground/[0.07] text-foreground/75 hover:bg-foreground/[0.12] hover:text-foreground"
                  }`}
                >
                  Season {season}
                </button>
              ))}
            </div>

            {episodesLoading ? (
              <div className="grid grid-cols-2 gap-4" aria-label={t("Loading episodes")}>
                {Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="card-soft flex gap-4 rounded-[1.5rem] p-3">
                    <div className="skeleton aspect-video w-52 shrink-0 rounded-2xl" />
                    <div className="flex-1 space-y-3 py-2">
                      <div className="skeleton h-3 w-1/3 rounded" />
                      <div className="skeleton h-4 w-3/4 rounded" />
                      <div className="skeleton h-3 w-full rounded" />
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
                        className={`card-soft group flex w-full gap-4 rounded-[1.5rem] p-3 text-left transition hover:bg-foreground/[0.06] ${
                          selected ? "ring-2 ring-primary" : ""
                        }`}
                      >
                        <span className="relative block aspect-video w-52 shrink-0 overflow-hidden rounded-2xl bg-foreground/10">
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
                        <span className="flex min-w-0 flex-1 flex-col justify-center py-1 pr-2">
                          <span className="flex items-center justify-between gap-3">
                            <span className="text-xs font-bold uppercase tracking-wide text-primary">
                              Episode {episode.episode_number}
                              {lastWatchedEpisode === episode.episode_number && (
                                <span className="ml-2 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] normal-case tracking-normal">
                                  {t("Last watched")}
                                </span>
                              )}
                            </span>
                            {episode.air_date && (
                              <span className="shrink-0 text-xs text-muted-foreground">
                                {episode.air_date}
                              </span>
                            )}
                          </span>
                          <span className="mt-1 block truncate font-display text-lg font-bold">
                            {episode.name || `Episode ${episode.episode_number}`}
                          </span>
                          <span className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                            {episode.overview || "No overview available for this episode."}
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
                  <div className="mx-auto size-28 overflow-hidden rounded-full bg-surface shadow-[var(--shadow-card)]">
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
                  <p className="mt-3 truncate text-[0.9375rem] font-bold">{person.name}</p>
                  {person.character && (
                    <p className="truncate text-sm text-muted-foreground">{person.character}</p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="card-soft rounded-[1.5rem] p-8 text-center text-sm text-muted-foreground">
              Cast information isn&apos;t available for this title.
            </p>
          ))}

        {activeTab === "details" && (
          <dl className="grid grid-cols-3 gap-4">
            {details.map((row) => (
              <div key={row.label} className="card-soft rounded-[1.5rem] p-5">
                <dt className="eyebrow">{row.label}</dt>
                <dd className="mt-2 text-base font-semibold leading-snug">{row.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      {children}
    </div>
  );
}
