import { useQuery } from "@tanstack/react-query";
import { SectionBar } from "./browse";
import type { LiveScoreMatch } from "../lib/livescores";

async function fetchLiveScores(): Promise<LiveScoreMatch[]> {
  const response = await fetch("/api/livescores");
  if (response.status === 503) throw new Error("not_configured");
  if (!response.ok) throw new Error("unavailable");
  const body = (await response.json()) as { matches?: LiveScoreMatch[] };
  return body.matches ?? [];
}

function kickoff(iso: string): string {
  // Sportmonks sends "YYYY-MM-DD HH:mm:ss" in UTC.
  const date = new Date(`${iso.replace(" ", "T")}Z`);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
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
          className="size-6 shrink-0 object-contain"
        />
      ) : (
        <span className="size-6 shrink-0 rounded-full bg-foreground/10" />
      )}
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{name}</span>
      <span className="w-6 text-right text-base font-bold tabular-nums">{goals ?? "–"}</span>
    </div>
  );
}

/** Football scores for the matches on now, about to start, or just finished. */
export function LiveScoresSection() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["football-livescores"],
    queryFn: fetchLiveScores,
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });

  // Not set up yet (no API token on the server): show nothing rather than an error.
  if (error instanceof Error && error.message === "not_configured") return null;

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
    <section className="mt-6" aria-label="Football live scores">
      <SectionBar
        title={liveCount > 0 ? `Football Scores · ${liveCount} live` : "Football Scores"}
      />
      {isLoading && <p className={note}>Loading scores…</p>}
      {error && !isLoading && (
        <p className={note}>Live scores are unavailable. Please try again shortly.</p>
      )}
      {!isLoading && !error && leagues.size === 0 && (
        <p className={note}>No football matches are on right now.</p>
      )}
      <div className="space-y-4 px-5">
        {[...leagues.values()].map((league) => (
          <div key={league.name}>
            <div className="mb-2 flex items-center gap-2">
              {league.logo && (
                <img src={league.logo} alt="" className="size-5 object-contain" loading="lazy" />
              )}
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {league.name}
              </h3>
            </div>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {league.matches.map((match) => (
                <li key={match.id} className="card-soft flex items-center gap-4 rounded-2xl p-4">
                  <div className="w-12 shrink-0 text-center">
                    <p
                      className={`text-xs font-bold ${match.live ? "text-primary" : "text-muted-foreground"}`}
                    >
                      {statusLabel(match)}
                    </p>
                    {match.live && (
                      <span className="mx-auto mt-1 block size-1.5 animate-pulse rounded-full bg-primary" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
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
