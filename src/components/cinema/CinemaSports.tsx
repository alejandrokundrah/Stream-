import { useState } from "react";
import { ArrowUpRight, Play } from "lucide-react";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import { statusLabel, useLiveScores } from "../../lib/livescores-feed";
import {
  CinemaBackButton,
  CinemaBell,
  CinemaChip,
  CinemaScreen,
  CinemaSectionHeading,
} from "./CinemaChrome";

export type CinemaSportsTeam = { name: string; badge: string | null };

/** A match ready to draw: the route has already worked out the badge pictures and the time text. */
export type CinemaSportsMatch = {
  id: string;
  category: string;
  popular: boolean;
  title: string;
  home?: CinemaSportsTeam | undefined;
  away?: CinemaSportsTeam | undefined;
  /** "Starts in 2h 5m", or null once the match is on. */
  startsIn: string | null;
  /** Kickoff date and time, or the number of stream sources when the start is unknown. */
  when: string;
};

export type CinemaSportsResource = {
  name: string;
  description: string;
  href: string;
  tag: string;
};

type CinemaSportsProps = {
  filters: { label: string; value: string }[];
  activeSport: string;
  onSport: (sport: string) => void;
  matches: CinemaSportsMatch[];
  /** Nothing to show yet and still loading. */
  loading: boolean;
  failed: boolean;
  empty: boolean;
  onSelectMatch: (id: string) => void;
  broadcasters: CinemaSportsResource[];
  hubs: CinemaSportsResource[];
};

/**
 * Cinema skin Sports: the same filters, football scores, live matches and links as the classic
 * page, drawn like the rest of the skin. The route keeps the data and opens the player.
 */
export function CinemaSports({
  filters,
  activeSport,
  onSport,
  matches,
  loading,
  failed,
  empty,
  onSelectMatch,
  broadcasters,
  hubs,
}: CinemaSportsProps) {
  const { t } = useTranslation();

  return (
    <CinemaScreen>
      <header className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center px-5 pb-5 pt-2">
        <CinemaBackButton />
        <h1 className="text-center text-[30px] font-bold tracking-tight">{t("Sports")}</h1>
        <div className="flex justify-end">
          <CinemaBell />
        </div>
      </header>

      <div
        role="group"
        aria-label={t("Sports")}
        className="no-scrollbar flex gap-2.5 overflow-x-auto px-5 pb-7 [scrollbar-width:none] desk:flex-wrap desk:overflow-visible"
      >
        {filters.map((filter) => (
          <CinemaChip
            key={filter.value}
            active={activeSport === filter.value}
            onClick={() => onSport(filter.value)}
          >
            {t(filter.label)}
          </CinemaChip>
        ))}
      </div>

      <div className="space-y-9">
        <FootballScores />

        <section id="live-matches" aria-label={t("Live matches")}>
          <CinemaSectionHeading title={t("Live Matches")} />
          <div className="mt-4 space-y-3 px-5 desk:grid desk:grid-cols-2 desk:gap-4 desk:space-y-0 xl:desk:grid-cols-3">
            {loading && (
              <>
                <Note>{t("Loading live matches…")}</Note>
                {Array.from({ length: 2 }).map((_, index) => (
                  <div
                    key={index}
                    aria-hidden="true"
                    className="h-28 animate-pulse rounded-[28px] bg-white/[0.07]"
                  />
                ))}
              </>
            )}
            {failed && (
              <Note>{t("Live match data is unavailable. Please try again shortly.")}</Note>
            )}
            {empty && (
              <Note>
                {t("No live {sport} matches are listed right now.", { sport: activeSport })}
              </Note>
            )}
            {matches.map((match) => (
              <MatchCard key={match.id} match={match} onSelect={() => onSelectMatch(match.id)} />
            ))}
          </div>
        </section>

        <section aria-label={t("Live broadcasters and streams")}>
          <CinemaSectionHeading title={t("Live Broadcasters & Streams")} />
          <ul className="mx-5 mt-4 divide-y divide-white/10 overflow-hidden rounded-[32px] bg-[#121212]">
            {broadcasters.map((resource) => (
              <li key={resource.name}>
                <ResourceRow resource={resource} />
              </li>
            ))}
          </ul>
        </section>

        <section aria-label={t("Official league hubs")}>
          <CinemaSectionHeading title={t("Official League Hubs")} />
          <div className="mt-4 grid grid-cols-2 gap-3 px-5 desk:grid-cols-4 desk:gap-4">
            {hubs.map((resource) => (
              <HubCard key={resource.name} resource={resource} />
            ))}
          </div>
        </section>
      </div>
    </CinemaScreen>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="rounded-[24px] bg-[#121212] p-4 text-[14px] text-white/55">{children}</p>;
}

/** A team's badge, or its first letter in a circle when the picture is missing or fails to load. */
function Badge({ src, name }: { src: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span
        aria-hidden="true"
        className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-[12px] font-bold uppercase text-white/60"
      >
        {name.trim().charAt(0)}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="size-7 shrink-0 object-contain"
    />
  );
}

function MatchCard({ match, onSelect }: { match: CinemaSportsMatch; onSelect: () => void }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onSelect}
      className="flex w-full min-w-0 items-center gap-3 rounded-[28px] bg-[#121212] p-4 text-left transition active:scale-[0.98]"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12px] font-bold uppercase tracking-[0.14em] text-white/45">
          {match.category}
          {match.popular ? ` · ${t("Popular")}` : ""}
        </p>
        <h3 className="mt-1 truncate text-[19px] font-bold leading-tight">{match.title}</h3>
        {(match.home || match.away) && (
          <div className="mt-2.5 flex items-center gap-4 text-[14px] font-medium text-white/70">
            {match.home && (
              <span className="flex min-w-0 items-center gap-2">
                <Badge src={match.home.badge} name={match.home.name} />
                <span className="truncate">{match.home.name}</span>
              </span>
            )}
            {match.away && (
              <span className="flex min-w-0 items-center gap-2">
                <Badge src={match.away.badge} name={match.away.name} />
                <span className="truncate">{match.away.name}</span>
              </span>
            )}
          </div>
        )}
        <p className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-white/50">
          {match.startsIn && (
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[12px] font-bold text-black">
              {match.startsIn}
            </span>
          )}
          <span>{match.when}</span>
        </p>
      </div>
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-black">
        <Play className="size-[18px] translate-x-px fill-current" />
      </span>
    </button>
  );
}

function ResourceRow({ resource }: { resource: CinemaSportsResource }) {
  const { t } = useTranslation();
  return (
    <a
      href={resource.href}
      target="_blank"
      rel="noreferrer"
      onClick={() => triggerHaptic("light")}
      className="flex items-center gap-3 px-5 py-4 transition active:bg-white/[0.06]"
    >
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/45">
          {t(resource.tag)}
        </p>
        <p className="mt-0.5 truncate text-[17px] font-semibold">{resource.name}</p>
        <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-white/50">
          {t(resource.description)}
        </p>
      </div>
      <ArrowUpRight className="size-5 shrink-0 text-white/60" />
    </a>
  );
}

function HubCard({ resource }: { resource: CinemaSportsResource }) {
  const { t } = useTranslation();
  return (
    <a
      href={resource.href}
      target="_blank"
      rel="noreferrer"
      onClick={() => triggerHaptic("light")}
      className="flex min-w-0 flex-col justify-between rounded-[28px] bg-[#121212] p-4 transition active:scale-[0.97]"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/45">
          {t(resource.tag)}
        </p>
        <ArrowUpRight className="size-5 shrink-0 text-white/60" />
      </div>
      <h3 className="mt-3 text-[22px] font-bold leading-tight">{resource.name}</h3>
      <p className="mt-1.5 line-clamp-3 text-[13px] leading-snug text-white/50">
        {t(resource.description)}
      </p>
    </a>
  );
}

/** Football scores for the matches on now, about to start, or just finished, grouped by league. */
function FootballScores() {
  const { t } = useTranslation();
  const { isLoading, showError, leagues, liveCount } = useLiveScores();

  return (
    <section aria-label={t("Football live scores")}>
      <CinemaSectionHeading
        title={liveCount > 0 ? `Football Scores · ${liveCount} live` : "Football Scores"}
      />
      <div className="mt-4 space-y-5 px-5">
        {isLoading && <Note>{t("Loading scores…")}</Note>}
        {showError && !isLoading && (
          <Note>{t("Live scores are unavailable. Please try again shortly.")}</Note>
        )}
        {!isLoading && !showError && leagues.length === 0 && (
          <Note>{t("No football matches are on right now.")}</Note>
        )}

        {leagues.map((league) => (
          <div key={league.id}>
            <div className="mb-2.5 flex items-center gap-2.5 px-1">
              {league.logo && (
                <img
                  src={league.logo}
                  alt=""
                  loading="lazy"
                  className="size-5 shrink-0 object-contain"
                />
              )}
              <h3 className="min-w-0 truncate text-[12px] font-bold uppercase tracking-[0.14em] text-white/55">
                {league.name}
              </h3>
            </div>
            <ul className="space-y-3">
              {league.matches.map((match) => (
                <li
                  key={match.id}
                  className="flex min-w-0 items-center gap-4 rounded-[26px] bg-[#121212] p-4"
                >
                  <div className="w-14 shrink-0 text-center">
                    <p
                      className={`text-[13px] font-bold ${match.live ? "text-[#e5192d]" : "text-white/55"}`}
                    >
                      {statusLabel(match)}
                    </p>
                    {match.live && (
                      <span className="mx-auto mt-1 block size-1.5 animate-pulse rounded-full bg-[#e5192d]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <ScoreRow
                      name={match.home.name}
                      logo={match.home.logo}
                      goals={match.status === "NS" ? null : match.home.goals}
                    />
                    <ScoreRow
                      name={match.away.name}
                      logo={match.away.logo}
                      goals={match.status === "NS" ? null : match.away.goals}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function ScoreRow({
  name,
  logo,
  goals,
}: {
  name: string;
  logo: string | null;
  goals: number | null;
}) {
  return (
    <div className="flex items-center gap-3">
      {logo ? (
        <img
          src={logo}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className="size-7 shrink-0 object-contain"
        />
      ) : (
        <span className="size-7 shrink-0 rounded-full bg-white/10" />
      )}
      <span className="min-w-0 flex-1 truncate text-[16px] font-semibold">{name}</span>
      <span className="w-7 text-right text-[19px] font-bold tabular-nums">{goals ?? "–"}</span>
    </div>
  );
}
