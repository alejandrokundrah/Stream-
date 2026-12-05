import { AddonContentButton } from "../components/AddonContentButton";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { ArrowUpRight, Play } from "lucide-react";
import { triggerHaptic } from "../lib/haptics";
import { SectionBar } from "../components/browse";
import { ChipRow, PageShell } from "../components/page";
import { LiveScoresSection } from "../components/LiveScoresSection";
import { DesktopSportsHero } from "../components/desktop/DesktopSportsHero";
import { CinemaSports } from "../components/cinema/CinemaSports";
import { useCinemaSkinAnywhere as useCinemaSkin } from "../lib/skin";
import { SportsPlayerModal, type SportsStream } from "../components/SportsPlayerModal";
import { useProfiles } from "../lib/profiles-supabase";
import { useTranslation } from "../lib/i18n";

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
    name: "PPV · ppv.st",
    description: "Live sports streams. Try another PPV address if this one is down.",
    href: "https://ppv.st/",
    tag: "PPV",
  },
  {
    name: "PPV · ppv.tj",
    description: "Live sports streams. Try another PPV address if this one is down.",
    href: "https://ppv.tj/",
    tag: "PPV",
  },
  {
    name: "PPV · ppvs.pk",
    description: "Live sports streams. Try another PPV address if this one is down.",
    href: "https://ppvs.pk/",
    tag: "PPV",
  },
  {
    name: "PPV · ppv.rw",
    description: "Live sports streams. Try another PPV address if this one is down.",
    href: "https://ppv.rw/",
    tag: "PPV",
  },
  {
    name: "PPV · ppv.ms",
    description: "Live sports streams. Try another PPV address if this one is down.",
    href: "https://ppv.ms/",
    tag: "PPV",
  },
  {
    name: "PPV · ppv.bi",
    description: "Live sports streams. Try another PPV address if this one is down.",
    href: "https://ppv.bi/",
    tag: "PPV",
  },
  {
    name: "PPV · ppv.ug",
    description: "Live sports streams. Try another PPV address if this one is down.",
    href: "https://ppv.ug/",
    tag: "PPV",
  },
  {
    name: "Sportsurge",
    description: "Live sports links and schedules.",
    href: "https://v2.sportsurge.net/live-sports/",
    tag: "Live sports",
  },
  {
    name: "FreeStreams Live",
    description: "Free live sports streams.",
    href: "https://freestreams-live1i.pk/",
    tag: "Live sports",
  },
  {
    name: "TheDaddy",
    description: "Live sports and event streams.",
    href: "https://thedaddy.pk/",
    tag: "Live sports",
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
  /** Streams already known without another request (StreamFree lists them with the match). */
  streams?: SportsStream[] | undefined;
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

/** Our sport filters mapped to StreamFree's category names ("football" there means American football). */
const STREAMFREE_CATEGORY: Record<string, string | undefined> = {
  live: undefined,
  football: "soccer",
  basketball: "basketball",
  tennis: "tennis",
  mma: "combat",
};

const normalizeTitle = (title: string) =>
  title
    .toLowerCase()
    .replace(/\bvs?\.?\b/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

async function streamFreeFetch(sport: string): Promise<unknown> {
  const category = STREAMFREE_CATEGORY[sport];
  if (sport !== "live" && !category) return { streams: [] };
  const query = category ? `category=${category}` : "";
  const direct = `https://streamfree.top/api/v1/streams${query ? `?${query}` : ""}`;
  const proxied = `/api/sports?provider=streamfree${query ? `&${query}` : ""}`;

  const attempt = async (url: string) => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8_000);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error(`StreamFree answered ${response.status}`);
      return (await response.json()) as unknown;
    } finally {
      window.clearTimeout(timeout);
    }
  };

  // StreamFree's own docs call it straight from the browser, which also reaches it from the
  // viewer's connection instead of a data-centre address that it may refuse. The app's server
  // route is the fallback (and the native app has no server route).
  try {
    return await attempt(direct);
  } catch (directError) {
    if (Capacitor.isNativePlatform()) throw directError;
    return attempt(proxied);
  }
}

/** "…/ghana-vs-england1080p2" → "1080p · Backup". Unknown shapes keep a plain numbered name. */
function streamFreeLabel(url: string, index: number, t: (text: string) => string): string {
  const quality = /(\d{3,4}p)(\d?)$/i.exec(url);
  const base = `${t("Source")} ${index + 1}`;
  return quality ? `${base} · ${quality[1]}${quality[2] ? ` (${quality[2]})` : ""}` : base;
}

function normalizeStreamFree(payload: unknown, t: (text: string) => string): SportsMatch[] {
  const holder =
    typeof payload === "object" && payload !== null
      ? (payload as { streams?: unknown; data?: unknown })
      : undefined;
  const rows = Array.isArray(payload) ? payload : (holder?.streams ?? holder?.data);
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row): SportsMatch[] => {
    if (typeof row !== "object" || row === null) return [];
    const item = row as Record<string, unknown>;
    const key = item["stream_key"];
    const name = item["name"];
    if (typeof key !== "string" || typeof name !== "string") return [];
    const urls = (list: unknown) =>
      Array.isArray(list)
        ? list.filter((u): u is string => typeof u === "string" && u.startsWith("http"))
        : [];
    // Live variants first; the 1080p embeds start by themselves once the stream is up.
    const live = urls(item["live_sources"]);
    const categoryName = typeof item["category"] === "string" ? item["category"] : "";
    // Every stream also has the plain embed from the docs: /embed/{category}/{stream_key}.
    const urlList =
      live.length > 0
        ? live
        : urls(item["sources"]).length > 0
          ? urls(item["sources"])
          : categoryName
            ? [`https://streamfree.top/embed/${categoryName}/${key}`]
            : [];
    if (urlList.length === 0) return [];
    const ts = item["match_timestamp"];
    const league = item["league"];
    const category = item["category"];
    const [home, away] = name.split(/\s+vs\.?\s+/i);
    return [
      {
        id: `sf:${key}`,
        title: name,
        category:
          typeof league === "string" && league
            ? league
            : typeof category === "string"
              ? category
              : "sports",
        date: typeof ts === "number" ? ts * 1000 : 0,
        popular: false,
        teams:
          home && away
            ? { home: { name: home, badge: "" }, away: { name: away, badge: "" } }
            : undefined,
        sources: [],
        streams: urlList.map((url, i) => ({ name: streamFreeLabel(url, i, t), url })),
      },
    ];
  });
}

/** StreamFree matches first (its streams are checked live); a streamed.pk twin adds its sources to the same card. */
function mergeMatches(free: SportsMatch[], streamed: SportsMatch[]): SportsMatch[] {
  const byTitle = new Map(free.map((match) => [normalizeTitle(match.title), match]));
  const rest: SportsMatch[] = [];
  const merged = new Map<string, SportsMatch>();
  for (const match of streamed) {
    const twin = byTitle.get(normalizeTitle(match.title));
    if (twin) {
      merged.set(twin.id, {
        ...twin,
        popular: match.popular,
        teams: match.teams ?? twin.teams,
        sources: match.sources,
      });
    } else {
      rest.push(match);
    }
  }
  return [...free.map((match) => merged.get(match.id) ?? match), ...rest];
}

/** A match more than this far from kickoff has no stream running yet: providers show "Stream starting soon". */
const STARTS_SOON_MS = 10 * 60_000;

/** Minutes until kickoff, or 0 when the match has started (or has no known start time). */
function minutesUntilStart(match: SportsMatch, now: number): number {
  if (!match.date) return 0;
  const wait = match.date - now;
  return wait > STARTS_SOON_MS ? Math.ceil(wait / 60_000) : 0;
}

function formatWait(minutes: number): string {
  if (minutes >= 24 * 60)
    return `${Math.floor(minutes / (24 * 60))}d ${Math.floor((minutes % (24 * 60)) / 60)}h`;
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return `${minutes}m`;
}

/** Matches that are on now come first; ones still waiting for kickoff follow, soonest first. */
function startedFirst(list: SportsMatch[], now: number): SportsMatch[] {
  const started = list.filter((m) => minutesUntilStart(m, now) === 0);
  const waiting = list.filter((m) => minutesUntilStart(m, now) > 0).sort((a, b) => a.date - b.date);
  return [...started, ...waiting];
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

async function resolveStreams(
  match: SportsMatch,
  t: (text: string, vars?: Record<string, string | number>) => string,
): Promise<SportsStream[]> {
  const results = await Promise.all(
    match.sources.map(async (source, index) => {
      if (typeof source.source !== "string" || typeof source.id !== "string") return [];
      // One dead streamed.pk source must not throw away the others (or the StreamFree streams).
      const payload = await sportsFetch(`stream/${source.source}/${source.id}`).catch(() => []);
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
            name:
              typeof rawName === "string"
                ? rawName
                : t("Source {number}", { number: `${index + 1}.${streamIndex + 1}` }),
            url,
          },
        ];
      });
    }),
  );
  return [...(match.streams ?? []), ...results.flat()];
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
  const { t } = useTranslation();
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
            {t(resource.tag)}
          </span>
          <h3 className="mt-1 font-display text-base font-bold group-hover:text-primary desk:text-xl">
            {resource.name}
          </h3>
        </div>
        <ArrowUpRight className="size-5 text-muted-foreground transition-transform group-hover:text-primary desk:size-6" />
      </div>
      <p className="mt-2 text-sm text-muted-foreground desk:mt-3 desk:text-[0.9375rem]">
        {t(resource.description)}
      </p>
    </a>
  );
}

function SportsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { activeProfile } = useProfiles();
  const cinema = useCinemaSkin();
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
  const { data: freePayload, isLoading: freeLoading } = useQuery({
    queryKey: ["streamfree-matches", activeSport],
    queryFn: () => streamFreeFetch(activeSport),
    refetchInterval: 90_000,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
  const now = Date.now();
  const matches = startedFirst(
    mergeMatches(normalizeStreamFree(freePayload, t), normalizeMatches(matchPayload)),
    now,
  );
  // Either provider may be down. Matches from the other still show; the notice appears only when
  // there is nothing to list and the main provider failed.
  const loading = isLoading || freeLoading;
  const failed = Boolean(error) && matches.length === 0 && !loading;
  const { data: streams = [], isLoading: streamsLoading } = useQuery({
    queryKey: ["streamed-streams", selectedMatch?.id],
    queryFn: () => resolveStreams(selectedMatch!, t),
    enabled: selectedMatch !== null,
    staleTime: 5 * 60_000,
    retry: 1,
  });

  if (activeProfile?.isKids) return null;

  const activeLabel =
    SPORT_FILTERS.find((filter) => filter.value === activeSport)?.label ?? "Live now";
  const note = "card-soft mx-5 p-4 text-sm text-muted-foreground";

  // The player and its "finding streams" / "no stream" screens are the same for both skins.
  const overlays = (
    <>
      {selectedMatch && streams.length > 0 && (
        <SportsPlayerModal
          title={selectedMatch.title}
          streams={streams}
          close={() => setSelectedMatch(null)}
        />
      )}
      {selectedMatch && streamsLoading && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/90 text-sm text-white">
          {t("Finding live streams…")}
        </div>
      )}
      {selectedMatch && !streamsLoading && streams.length === 0 && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/90 p-5 text-center text-sm text-white">
          <div
            className={`max-w-sm p-6 ${
              cinema
                ? "rounded-[32px] bg-[#121212]"
                : "rounded-3xl border border-white/10 bg-surface"
            }`}
          >
            <h2 className="font-display text-lg font-bold">{t("No playable stream found")}</h2>
            <p className="mt-2 text-xs text-white/60">
              {t("This event is listed, but the provider has not published a working stream yet.")}
            </p>
            <button
              type="button"
              onClick={() => setSelectedMatch(null)}
              className={`mt-5 rounded-full px-5 py-2.5 text-xs font-bold ${
                cinema ? "bg-white text-black" : "bg-primary text-white"
              }`}
            >
              {t("Close")}
            </button>
          </div>
        </div>
      )}
    </>
  );

  if (cinema) {
    return (
      <>
        <CinemaSports
          filters={SPORT_FILTERS}
          activeSport={activeSport}
          onSport={setActiveSport}
          matches={matches.map((match) => {
            const wait = minutesUntilStart(match, now);
            return {
              id: match.id,
              category: match.category,
              popular: match.popular,
              title: match.title,
              home: match.teams?.home
                ? { name: match.teams.home.name, badge: streamedImage(match.teams.home.badge) }
                : undefined,
              away: match.teams?.away
                ? { name: match.teams.away.name, badge: streamedImage(match.teams.away.badge) }
                : undefined,
              startsIn: wait > 0 ? t("Starts in {time}", { time: formatWait(wait) }) : null,
              when: match.date
                ? new Date(match.date).toLocaleString()
                : match.sources.length === 1
                  ? t("{count} stream source", { count: match.sources.length })
                  : t("{count} stream sources", { count: match.sources.length }),
            };
          })}
          loading={loading && matches.length === 0}
          failed={failed}
          empty={!loading && !failed && matches.length === 0}
          onSelectMatch={(id) => {
            const match = matches.find((item) => item.id === id);
            if (!match) return;
            triggerHaptic("medium");
            setSelectedMatch(match);
          }}
          broadcasters={liveCoverage}
          hubs={officialHubs}
        />
        <AddonContentButton section="sports" />
        {overlays}
      </>
    );
  }

  return (
    <>
      <PageShell title={t("Sports")}>
        <AddonContentButton section="sports" />
        {/* Desktop and TV banner; phones have none */}
        <DesktopSportsHero
          matchLabel={
            loading || failed
              ? null
              : activeSport === "live"
                ? t("{count} live matches", { count: matches.length })
                : t("{count} {sport} matches", { count: matches.length, sport: t(activeLabel) })
          }
          onJumpToMatches={() =>
            document
              .getElementById("live-matches")
              ?.scrollIntoView({ behavior: "smooth", block: "start" })
          }
        />
        <ChipRow
          options={SPORT_FILTERS.map((filter) => t(filter.label))}
          value={t(activeLabel)}
          onChange={(label) => {
            const next = SPORT_FILTERS.find((filter) => t(filter.label) === label);
            if (next) setActiveSport(next.value);
          }}
        />

        <LiveScoresSection />

        <section
          id="live-matches"
          className="mt-6 scroll-mt-24 desk:mt-10"
          aria-label={t("Live matches")}
        >
          <SectionBar title={t("Live Matches")} />
          {loading && matches.length === 0 && <p className={note}>{t("Loading live matches…")}</p>}
          {failed && (
            <p className={note}>{t("Live match data is unavailable. Please try again shortly.")}</p>
          )}
          {!loading && !failed && matches.length === 0 && (
            <p className={note}>
              {t("No live {sport} matches are listed right now.", { sport: activeSport })}
            </p>
          )}
          <div className={`grid grid-cols-1 gap-3 px-5 sm:grid-cols-2 lg:grid-cols-3 ${DESK_GRID}`}>
            {matches.map((match) => (
              <button
                key={match.id}
                type="button"
                onClick={() => {
                  triggerHaptic("medium");
                  setSelectedMatch(match);
                }}
                className={`card-soft group w-full min-w-0 p-4 text-left transition active:scale-[0.99] ${DESK_CARD}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-primary desk:text-xs">
                      {match.category}
                      {match.popular ? ` · ${t("Popular")}` : ""}
                    </p>
                    <h3 className="mt-1 truncate font-display text-base font-bold desk:text-xl">
                      {match.title}
                    </h3>
                    {match.teams && (
                      <div className="mt-2 flex items-center gap-3 text-xs font-medium text-muted-foreground desk:mt-3 desk:text-sm">
                        {match.teams.home && (
                          <span className="flex min-w-0 items-center gap-1.5">
                            <TeamBadge
                              badge={match.teams.home.badge}
                              name={match.teams.home.name}
                            />
                            <span className="truncate">{match.teams.home.name}</span>
                          </span>
                        )}
                        {match.teams.away && (
                          <span className="flex min-w-0 items-center gap-1.5">
                            <TeamBadge
                              badge={match.teams.away.badge}
                              name={match.teams.away.name}
                            />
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
                  {minutesUntilStart(match, now) > 0 && (
                    <span className="mr-2 rounded-md bg-foreground/10 px-1.5 py-0.5 font-bold text-foreground">
                      {t("Starts in {time}", { time: formatWait(minutesUntilStart(match, now)) })}
                    </span>
                  )}
                  {match.date
                    ? new Date(match.date).toLocaleString()
                    : match.sources.length === 1
                      ? t("{count} stream source", { count: match.sources.length })
                      : t("{count} stream sources", { count: match.sources.length })}
                </p>
              </button>
            ))}
          </div>
        </section>

        <section className="mt-8 desk:mt-10" aria-label={t("Live broadcasters and streams")}>
          <SectionBar title={t("Live Broadcasters & Streams")} />
          <div className={`grid grid-cols-1 gap-3 px-5 sm:grid-cols-2 lg:grid-cols-3 ${DESK_GRID}`}>
            {liveCoverage.map((r) => (
              <ResourceCard key={r.name} resource={r} />
            ))}
          </div>
        </section>

        <section className="mt-8 desk:mt-10" aria-label={t("Official league hubs")}>
          <SectionBar title={t("Official League Hubs")} />
          <div className={`grid gap-3 px-5 sm:grid-cols-2 lg:grid-cols-4 ${DESK_GRID}`}>
            {officialHubs.map((r) => (
              <ResourceCard key={r.name} resource={r} />
            ))}
          </div>
        </section>
      </PageShell>

      {overlays}
    </>
  );
}

export default SportsPage;
