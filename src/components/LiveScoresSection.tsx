import { useQuery } from "@tanstack/react-query";
import { SectionBar } from "./browse";
import type { LiveScoreMatch } from "../lib/livescores";

import { useTranslation } from "../lib/i18n";
async function fetchLiveScores(): Promise<LiveScoreMatch[]> {
  const response = await fetch("/api/livescores");
  if (!response.ok) throw new Error("unavailable");
  const body = (await response.json()) as { matches?: LiveScoreMatch[] };
  return body.matches ?? [];
}

function kickoff(iso: string): string {
  // Sportmonks sends "YYYY-MM-DD HH:mm:ss" in UTC.
  const date = new Date(`${iso.replace(" ", "T")}Z`);
  if (Number.isNaN(date.getTime())) return "";
  const time = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (date.toDateString() === new Date().toDateString()) return time;
  return `${date.toLocaleDateString([], { weekday: "short" })} ${time}`;
}

function statusLabel(match: LiveScoreMatch): string {
  if (match.live) {
    if (match.status === "HT") return "HT";
    return match.minute !== null ? `${match.minute}'` : match.status;
  }
  if (match.status === "NS") return kickoff(match.startingAt);
  return match.status === "FT" || match.status === "AET" || match.status === "FT_PEN"
    ? "FT"
    : match.statusName;
}

function TeamRow({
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
          className="size-6 shrink-0 object-contain desk:size-8"
        />
      ) : (
        <span className="size-6 shrink-0 rounded-full bg-foreground/10 desk:size-8" />
      )}
      <span className="min-w-0 flex-1 truncate text-sm font-semibold desk:text-base">{name}</span>
      <span className="w-6 text-right text-base font-bold tabular-nums desk:w-8 desk:text-2xl">
        {goals ?? "–"}
      </span>
    </div>
  );
}

/** Football scores for the matches on now, about to start, or just finished. */
export function LiveScoresSection() {
  const { t } = useTranslation();
  const { data, isLoading, error } = useQuery({
    queryKey: ["football-livescores"],
    queryFn: fetchLiveScores,
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });

  const note = "card-soft mx-5 p-4 text-sm text-muted-foreground";
  const leagues = new Map<
    number,
    { name: string; logo: string | null; matches: LiveScoreMatch[] }
  >();
  for (const match of data ?? []) {
    const group = leagues.get(match.league.id) ?? { ...match.league, matches: [] };
    group.matches.push(match);
    leagues.set(match.league.id, group);
  }
  const liveCount = (data ?? []).filter((match) => match.live).length;

  return (
    <section className="mt-6 desk:mt-10" aria-label={t("Football live scores")}>
      <SectionBar
        title={liveCount > 0 ? `Football Scores · ${liveCount} live` : "Football Scores"}
      />
      {isLoading && <p className={note}>{t("Loading scores…")}</p>}
      {error && !isLoading && (
        <p className={note}>{t("Live scores are unavailable. Please try again shortly.")}</p>
      )}
      {!isLoading && !error && leagues.size === 0 && (
        <p className={note}>{t("No football matches are on right now.")}</p>
      )}
      <div className="space-y-4 px-5 desk:space-y-7">
        {[...leagues.values()].map((league) => (
          <div key={league.name}>
            <div className="mb-2 flex items-center gap-2 desk:mb-3 desk:gap-3">
              {league.logo && (
                <img
                  src={league.logo}
                  alt=""
                  className="size-5 object-contain desk:size-7"
                  loading="lazy"
                />
              )}
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground desk:text-sm">
                {league.name}
              </h3>
            </div>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 desk:grid-cols-[repeat(auto-fill,minmax(22rem,1fr))] desk:gap-5">
              {league.matches.map((match) => (
                <li
                  key={match.id}
                  className="card-soft flex items-center gap-4 rounded-2xl p-4 desk:gap-5 desk:rounded-[1.5rem] desk:p-6"
                >
                  <div className="w-14 shrink-0 text-center desk:w-16">
                    <p
                      className={`text-xs font-bold desk:text-sm ${match.live ? "text-primary" : "text-muted-foreground"}`}
                    >
                      {statusLabel(match)}
                    </p>
                    {match.live && (
                      <span className="mx-auto mt-1 block size-1.5 animate-pulse rounded-full bg-primary" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2 desk:space-y-3">
                    <TeamRow
                      {...match.home}
                      goals={match.status === "NS" ? null : match.home.goals}
                    />
                    <TeamRow
                      {...match.away}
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
