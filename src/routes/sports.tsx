import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { ArrowUpRight, CalendarDays, Play, Radio, Trophy, Tv } from "lucide-react";
import { triggerHaptic } from "../lib/haptics";
import { SectionBar } from "../components/browse";
import { ChipRow, PageShell } from "../components/page";
import { LiveScoresSection } from "../components/LiveScoresSection";
import { DesktopSportsHero } from "../components/desktop/DesktopSportsHero";
import { SportsPlayerModal, type SportsStream } from "../components/SportsPlayerModal";
import { useProfiles } from "../lib/profiles-supabase";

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
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8_000);
  let response: Response;
  try {
    response = await fetch(url, { signal: controller.signal });
  } finally {
    window.clearTimeout(timeout);
  }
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
      if (!title) return null;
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

/**
 * The provider sends a team's badge as a short id such as "man-utd-badge"; the picture itself is
 * served at /api/images/badge/<id>.webp. A full URL or a path on the provider is used as given.
 */
function streamedImage(path: string | undefined) {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  if (path.startsWith("/")) return `https://streamed.pk${path}`;
  const id = path.replace(/\.webp$/i, "");
  return `https://streamed.pk/api/images/badge/${encodeURIComponent(id)}.webp`;
}

/** A team's badge, or its first letter in a circle when the picture is missing or fails to load. */
function TeamBadge({ badge, name }: { badge: string | undefined; name: string }) {
  const [failed, setFailed] = useState(false);
  const src = streamedImage(badge);
  const size = "size-5 shrink-0 rounded-full desk:size-7";
  if (!src || failed) {
    return (
      <span
        aria-hidden="true"
        className={`${size} flex items-center justify-center bg-foreground/10 text-[10px] font-bold uppercase text-foreground/60 desk:text-xs`}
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
      className={`${size} object-contain`}
    />
  );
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

const SPORT_FILTERS = [
  { label: "Live now", value: "live" },
  { label: "Football", value: "football" },
  { label: "Basketball", value: "basketball" },
  { label: "Tennis", value: "tennis" },
  { label: "MMA", value: "mma" },
];

/** Desktop and TV card treatment: roomier, lifts on hover, and scales when a remote focuses it. */
const DESK_CARD =
  "tv-lift desk:rounded-[1.5rem] desk:p-6 desk:hover:-translate-y-1 desk:hover:shadow-[0_0_0_2px_color-mix(in_oklab,var(--primary)_50%,transparent)]";
const DESK_GRID = "desk:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] desk:gap-5";

function ResourceCard({ resource }: { resource: Resource }) {
  return (
    <a
      href={resource.href}
      target="_blank"
      rel="noreferrer"
      onClick={() => triggerHaptic("light")}
      className={`card-soft group flex flex-col justify-between p-4 transition active:scale-[0.99] ${DESK_CARD}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-primary desk:text-xs">
            {resource.tag}
          </span>
          <h3 className="mt-1 font-display text-base font-bold group-hover:text-primary desk:text-xl">
            {resource.name}
          </h3>
        </div>
        <ArrowUpRight className="size-5 text-muted-foreground transition-transform group-hover:text-primary desk:size-6" />
      </div>
      <p className="mt-2 text-sm text-muted-foreground desk:mt-3 desk:text-[0.9375rem]">
        {resource.description}
      </p>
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
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
  const matches = normalizeMatches(matchPayload);
  const { data: streams = [], isLoading: streamsLoading } = useQuery({
    queryKey: ["streamed-streams", selectedMatch?.id],
    queryFn: () => resolveStreams(selectedMatch!),
    enabled: selectedMatch !== null,
    staleTime: 5 * 60_000,
    retry: 1,
  });

  if (activeProfile?.isKids) return null;

  const activeLabel =
    SPORT_FILTERS.find((filter) => filter.value === activeSport)?.label ?? "Live now";
  const note = "card-soft mx-5 p-4 text-sm text-muted-foreground";

  return (
    <>
      <PageShell title="Sports">
        {/* Desktop and TV banner; phones use the red banner below */}
        <DesktopSportsHero
          matchLabel={
            isLoading || error
              ? null
              : `${matches.length} ${activeSport === "live" ? "live" : activeLabel} matches`
          }
          onJumpToMatches={() =>
            document
              .getElementById("live-matches")
              ?.scrollIntoView({ behavior: "smooth", block: "start" })
          }
        />
        <section
          aria-label="Sports desk"
          className="relative mx-5 mt-2 overflow-hidden rounded-[28px] bg-primary p-6 text-primary-foreground shadow-[0_18px_40px_-20px_var(--primary)] desk:hidden"
        >
          <div
            aria-hidden="true"
            className="absolute -bottom-20 -right-6 size-48 rounded-full border-2 border-white/60"
          />
          <div className="relative">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary-foreground/80">
              <Trophy className="size-4" /> Sports Desk
            </p>
            <h2 className="mt-2 font-display text-[26px] font-bold leading-tight sm:text-4xl">
              Live Sports &amp; Scores
            </h2>
            <p className="mt-1.5 max-w-xs text-sm text-primary-foreground/80">
              Official live streaming hubs, scoreboards, and league platforms.
            </p>
            <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5">
                <Radio className="size-3.5" /> Live Feeds
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5">
                <CalendarDays className="size-3.5" /> Match Schedules
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5">
                <Tv className="size-3.5" /> Official Partners
              </span>
            </div>
          </div>
        </section>

        <ChipRow
          options={SPORT_FILTERS.map((filter) => filter.label)}
          value={activeLabel}
          onChange={(label) => {
            const next = SPORT_FILTERS.find((filter) => filter.label === label);
            if (next) setActiveSport(next.value);
          }}
        />

        <LiveScoresSection />

        <section
          id="live-matches"
          className="mt-6 scroll-mt-24 desk:mt-10"
          aria-label="Live matches"
        >
          <SectionBar title="Live Matches" />
          {isLoading && <p className={note}>Loading live matches…</p>}
          {error && (
            <p className={note}>Live match data is unavailable. Please try again shortly.</p>
          )}
          {!isLoading && !error && matches.length === 0 && (
            <p className={note}>No live {activeSport} matches are listed right now.</p>
          )}
          <div className={`grid gap-3 px-5 sm:grid-cols-2 lg:grid-cols-3 ${DESK_GRID}`}>
            {matches.map((match) => (
              <button
                key={match.id}
                type="button"
                onClick={() => {
                  triggerHaptic("medium");
                  setSelectedMatch(match);
                }}
                className={`card-soft group w-full p-4 text-left transition active:scale-[0.99] ${DESK_CARD}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-primary desk:text-xs">
                      {match.category}
                      {match.popular ? " · Popular" : ""}
                    </p>
                    <h3 className="mt-1 truncate font-display text-base font-bold desk:text-xl">
                      {match.title}
                    </h3>
                    {match.teams && (
                      <div className="mt-2 flex items-center gap-3 text-xs font-medium text-muted-foreground desk:mt-3 desk:text-sm">
                        {match.teams.home && (
                          <span className="flex min-w-0 items-center gap-1.5">
                            <TeamBadge badge={match.teams.home.badge} name={match.teams.home.name} />
                            <span className="truncate">{match.teams.home.name}</span>
                          </span>
                        )}
                        {match.teams.away && (
                          <span className="flex min-w-0 items-center gap-1.5">
                            <TeamBadge badge={match.teams.away.badge} name={match.teams.away.name} />
                            <span className="truncate">{match.teams.away.name}</span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground desk:size-12">
                    <Play className="size-4 fill-current desk:size-5" />
                  </span>
                </div>
                <p className="mt-3 text-xs text-muted-foreground desk:mt-4 desk:text-sm">
                  {match.date
                    ? new Date(match.date).toLocaleString()
                    : `${match.sources.length} stream source${match.sources.length === 1 ? "" : "s"}`}
                </p>
              </button>
            ))}
          </div>
        </section>

        <section className="mt-8 desk:mt-10" aria-label="Live broadcasters and streams">
          <SectionBar title="Live Broadcasters & Streams" />
          <div className={`grid gap-3 px-5 sm:grid-cols-2 lg:grid-cols-3 ${DESK_GRID}`}>
            {liveCoverage.map((r) => (
              <ResourceCard key={r.name} resource={r} />
            ))}
          </div>
        </section>

        <section className="mt-8 desk:mt-10" aria-label="Official league hubs">
          <SectionBar title="Official League Hubs" />
          <div className={`grid gap-3 px-5 sm:grid-cols-2 lg:grid-cols-4 ${DESK_GRID}`}>
            {officialHubs.map((r) => (
              <ResourceCard key={r.name} resource={r} />
            ))}
          </div>
        </section>
      </PageShell>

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
      {selectedMatch && !streamsLoading && streams.length === 0 && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/90 p-5 text-center text-sm text-white">
          <div className="max-w-sm rounded-3xl border border-white/10 bg-surface p-6">
            <h2 className="font-display text-lg font-bold">No playable stream found</h2>
            <p className="mt-2 text-xs text-white/60">
              This event is listed, but the provider has not published a working stream yet.
            </p>
            <button
              type="button"
              onClick={() => setSelectedMatch(null)}
              className="mt-5 rounded-full bg-primary px-5 py-2.5 text-xs font-bold text-white"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default SportsPage;
