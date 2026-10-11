import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { ArrowUpRight, CalendarDays, Play, Radio, Trophy, Tv } from "lucide-react";
import { triggerHaptic } from "../lib/haptics";
import { MobileHeader } from "../components/MobileHeader";
import { SportsPlayerModal, type SportsStream } from "../components/SportsPlayerModal";
import { useProfiles } from "../lib/profiles";

export const Route = createFileRoute("/sports")({
  head: () => ({
    meta: [
      { title: "Sports — STREAM+" },
      {
        name: "description",
        content: "Find official live sports coverage, schedules, replays, and scoreboards.",
      },
    ],
  }),
  component: SportsPage,
});

type Resource = {
  name: string;
  description: string;
  href: string;
  tag: string;
};

const liveCoverage: Resource[] = [
  {
    name: "ESPN",
    description: "Live scores, news, schedules, and streaming coverage.",
    href: "https://www.espn.com/watch/",
    tag: "US / Global",
  },
  {
    name: "TNT Sports",
    description: "Live sport, highlights, fixtures, and match coverage.",
    href: "https://www.tntsports.co.uk/",
    tag: "UK / Europe",
  },
  {
    name: "DAZN",
    description: "Subscription sports streaming and live event listings.",
    href: "https://www.dazn.com/",
    tag: "Live events",
  },
  {
    name: "FIFA+",
    description: "Official football matches, documentaries, and archives.",
    href: "https://www.plus.fifa.com/",
    tag: "Football",
  },
  {
    name: "Pluto TV Sports",
    description: "Free, ad-supported sports channels and highlights where available.",
    href: "https://pluto.tv/live-tv",
    tag: "Free / Regional",
  },
  {
    name: "DistroTV",
    description: "Free live channels and sports-focused programming.",
    href: "https://distro.tv/",
    tag: "Free / Regional",
  },
];

const officialHubs: Resource[] = [
  {
    name: "NBA",
    description: "Scores, fixtures, standings, highlights, and League Pass.",
    href: "https://www.nba.com/watch",
    tag: "Basketball",
  },
  {
    name: "UEFA",
    description: "Champions League and European football coverage and schedules.",
    href: "https://www.uefa.com/watch/",
    tag: "Football",
  },
  {
    name: "Formula 1",
    description: "Race timings, live timing feeds, highlights, and F1 TV.",
    href: "https://f1tv.formula1.com/",
    tag: "Motorsport",
  },
  {
    name: "UFC",
    description: "Fight cards, event replays, UFC Fight Pass, and rankings.",
    href: "https://www.ufc.com/watch",
    tag: "Combat sports",
  },
];

type MatchSource = { source?: unknown; id?: unknown; name?: unknown };
type SportsMatch = {
  id: string;
  title: string;
  category: string;
  date: number;
  popular: boolean;
  teams?:
    | {
        home?: { name: string; badge: string };
        away?: { name: string; badge: string };
      }
    | undefined;
  sources: MatchSource[];
};

async function sportsFetch(path: string): Promise<unknown> {
  const url = Capacitor.isNativePlatform()
    ? `https://streamed.pk/api/${path}`
    : `/api/sports?path=${encodeURIComponent(path)}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error("Live sports are unavailable right now.");
  return response.json();
}

function normalizeMatches(payload: unknown): SportsMatch[] {
  const rows = Array.isArray(payload) ? payload : [];
  return rows
    .map((row, index): SportsMatch | null => {
      if (typeof row !== "object" || row === null) return null;
      const match = row as Record<string, unknown>;
      const rawSources = match["sources"];
      const sources = Array.isArray(rawSources) ? (rawSources as MatchSource[]) : [];
      const rawTitle = match["title"];
      const title = typeof rawTitle === "string" ? rawTitle : null;
      if (!title || !sources.length) return null;
      const rawCat = match["category"];
      const rawDate = match["date"];
      const rawTeams = match["teams"];
      return {
        id: String(match["id"] ?? index),
        title,
        category: typeof rawCat === "string" ? rawCat : "sports",
        date: typeof rawDate === "number" ? rawDate : 0,
        popular: match["popular"] === true,
        teams:
          typeof rawTeams === "object" && rawTeams !== null
            ? (rawTeams as SportsMatch["teams"])
            : undefined,
        sources,
      };
    })
    .filter((match): match is SportsMatch => match !== null);
}

function streamedImage(path: string | undefined) {
  if (!path) return null;
  return path.startsWith("http")
    ? path
    : `https://streamed.pk/api/images/${encodeURIComponent(path)}`;
}

async function resolveStreams(match: SportsMatch): Promise<SportsStream[]> {
  const results = await Promise.all(
    match.sources.map(async (source, index) => {
      if (typeof source.source !== "string" || typeof source.id !== "string") return [];
      const payload = await sportsFetch(`stream/${source.source}/${source.id}`);
      const streams = Array.isArray(payload) ? payload : [];
      return streams.flatMap((stream, streamIndex) => {
        if (typeof stream !== "object" || stream === null) return [];
        const row = stream as Record<string, unknown>;
        const url = [row["embed_url"], row["embedUrl"], row["url"], row["stream_url"]].find(
          (value): value is string => typeof value === "string" && value.startsWith("http"),
        );
        if (!url) return [];
        const rawName = row["name"];
        return [
          {
            name: typeof rawName === "string" ? rawName : `Source ${index + 1}.${streamIndex + 1}`,
            url,
          },
        ];
      });
    }),
  );
  return results.flat();
}

function ResourceCard({ resource }: { resource: Resource }) {
  return (
    <a
      href={resource.href}
      target="_blank"
      rel="noreferrer"
      onClick={() => triggerHaptic("light")}
      className="group flex flex-col justify-between rounded-xl border border-foreground/10 bg-foreground/[0.04] p-4 transition-all hover:border-primary/50 hover:bg-foreground/[0.07] active:scale-95"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="text-[9px] font-black uppercase tracking-wider text-primary">
            {resource.tag}
          </span>
          <h3 className="mt-1 font-display text-sm font-bold text-foreground group-hover:text-primary">
            {resource.name}
          </h3>
        </div>
        <ArrowUpRight className="size-4 text-muted-foreground transition-transform group-hover:text-primary" />
      </div>
      <p className="mt-2 text-xs text-foreground/70">{resource.description}</p>
    </a>
  );
}

function SportsPage() {
  const navigate = useNavigate();
  const { activeProfile } = useProfiles();
  useEffect(() => {
    if (activeProfile?.isKids) void navigate({ to: "/" });
  }, [activeProfile?.isKids, navigate]);

  const [activeSport, setActiveSport] = useState("live");
  const [selectedMatch, setSelectedMatch] = useState<SportsMatch | null>(null);
  const {
    data: matchPayload,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["streamed-matches", activeSport],
    queryFn: () => sportsFetch(`matches/${activeSport}`),
    refetchInterval: 60_000,
  });
  const matches = normalizeMatches(matchPayload);
  const { data: streams = [], isLoading: streamsLoading } = useQuery({
    queryKey: ["streamed-streams", selectedMatch?.id],
    queryFn: () => resolveStreams(selectedMatch!),
    enabled: selectedMatch !== null,
  });

  if (activeProfile?.isKids) return null;

  return (
    <div className="min-h-screen bg-background pb-24 text-foreground">
      <MobileHeader />

      <main className="px-4 pt-4 sm:px-6">
        {/* Banner */}
        <div className="rounded-2xl border border-foreground/10 bg-gradient-to-br from-primary/20 via-black to-background p-5 shadow-xl">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-primary">
            <Trophy className="size-4" /> Sports Desk
          </div>
          <h1 className="font-display mt-2 text-2xl font-black text-foreground sm:text-4xl">
            Live Sports & Scores
          </h1>
          <p className="mt-1 text-xs text-foreground/70">
            Official live streaming hubs, scoreboards, and league platforms.
          </p>

          <div className="mt-3 flex flex-wrap gap-2 text-[10px] font-bold text-foreground/80">
            <span className="inline-flex items-center gap-1 rounded-full bg-foreground/10 px-2.5 py-1">
              <Radio className="size-3 text-primary" /> Live Feeds
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-foreground/10 px-2.5 py-1">
              <CalendarDays className="size-3 text-primary" /> Match Schedules
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-foreground/10 px-2.5 py-1">
              <Tv className="size-3 text-primary" /> Official Partners
            </span>
          </div>
        </div>

        <section className="mt-6">
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <p className="eyebrow text-primary/90">LIVE NOW</p>
              <h2 className="font-display text-base font-bold text-foreground">Live Matches</h2>
            </div>
            <select
              value={activeSport}
              onChange={(event) => setActiveSport(event.target.value)}
              className="rounded-lg border border-foreground/10 bg-foreground/10 px-2.5 py-2 text-xs font-bold text-foreground outline-none"
            >
              <option value="live">Live now</option>
              <option value="football">Football</option>
              <option value="basketball">Basketball</option>
              <option value="tennis">Tennis</option>
              <option value="mma">MMA</option>
            </select>
          </div>
          {isLoading && (
            <p className="rounded-xl border border-foreground/10 bg-foreground/[0.04] p-4 text-xs text-muted-foreground">
              Loading live matches…
            </p>
          )}
          {error && (
            <p className="rounded-xl border border-primary/30 bg-primary/10 p-4 text-xs text-foreground/80">
              Live match data is unavailable. Please try again shortly.
            </p>
          )}
          {!isLoading && !error && matches.length === 0 && (
            <p className="rounded-xl border border-foreground/10 bg-foreground/[0.04] p-4 text-xs text-muted-foreground">
              No live {activeSport} matches are listed right now.
            </p>
          )}
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {matches.map((match) => (
              <button
                key={match.id}
                type="button"
                onClick={() => {
                  triggerHaptic("medium");
                  setSelectedMatch(match);
                }}
                className="group rounded-xl border border-foreground/10 bg-foreground/[0.04] p-4 text-left transition hover:border-primary/50 hover:bg-foreground/[0.07] active:scale-95"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[9px] font-black uppercase tracking-wider text-primary">
                      {match.category}
                      {match.popular ? " · Popular" : ""}
                    </p>
                    <h3 className="mt-1 truncate font-display text-sm font-bold text-foreground">
                      {match.title}
                    </h3>
                    {match.teams && (
                      <div className="mt-2 flex items-center gap-2 text-[10px] font-semibold text-foreground/70">
                        {match.teams.home && (
                          <span className="flex min-w-0 items-center gap-1">
                            <img
                              src={streamedImage(match.teams.home.badge) ?? ""}
                              alt=""
                              className="size-4 rounded-full object-contain"
                            />
                            <span className="truncate">{match.teams.home.name}</span>
                          </span>
                        )}
                        {match.teams.away && (
                          <span className="flex min-w-0 items-center gap-1">
                            <img
                              src={streamedImage(match.teams.away.badge) ?? ""}
                              alt=""
                              className="size-4 rounded-full object-contain"
                            />
                            <span className="truncate">{match.teams.away.name}</span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-white">
                    <Play className="size-3.5 fill-current" />
                  </span>
                </div>
                <p className="mt-2 text-[10px] text-muted-foreground">
                  {match.date
                    ? new Date(match.date).toLocaleString()
                    : `${match.sources.length} stream source${match.sources.length === 1 ? "" : "s"}`}
                </p>
              </button>
            ))}
          </div>
        </section>

        {/* Live Coverage Grid */}
        <section className="mt-6">
          <h2 className="font-display text-base font-bold text-foreground mb-3">
            Live Broadcasters & Streams
          </h2>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {liveCoverage.map((r) => (
              <ResourceCard key={r.name} resource={r} />
            ))}
          </div>
        </section>

        {/* Official Hubs */}
        <section className="mt-8">
          <h2 className="font-display text-base font-bold text-foreground mb-3">
            Official League Hubs
          </h2>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {officialHubs.map((r) => (
              <ResourceCard key={r.name} resource={r} />
            ))}
          </div>
        </section>
      </main>
      {selectedMatch && streams.length > 0 && (
        <SportsPlayerModal
          title={selectedMatch.title}
          streams={streams}
          close={() => setSelectedMatch(null)}
        />
      )}
      {selectedMatch && streamsLoading && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/90 text-sm text-white">
          Finding live streams…
        </div>
      )}
    </div>
  );
}

export default SportsPage;
