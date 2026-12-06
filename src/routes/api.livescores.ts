import { createFileRoute } from "@tanstack/react-router";
import {
  normalizeFootballData,
  normalizeLiveScores,
  normalizeLivescoreCom,
  type LiveScoreMatch,
} from "../lib/livescores";

/**
 * Football live scores. Sources, in order: football-data.org (FOOTBALL_DATA_TOKEN, official), then
 * livescore.com's unofficial public feed (no key), then Sportmonks (SPORTMONKS_API_TOKEN). The first
 * one that answers wins. Tokens stay on the server; the browser only calls this route.
 * Results are cached briefly so many visitors share one upstream request.
 */
const LIVESCORE_BASE =
  process.env["LIVESCORE_API_BASE"] ??
  "https://prod-public-api.livescore.com/v1/api/app/date/soccer";
const LIVESCORE_COUNTRY = process.env["LIVESCORE_COUNTRY_CODE"] ?? "GB";
const SPORTMONKS_BASE =
  process.env["SPORTMONKS_API_BASE"] ?? "https://api.sportmonks.com/v3/football";
const FOOTBALL_DATA_BASE =
  process.env["FOOTBALL_DATA_API_BASE"] ?? "https://api.football-data.org/v4";
const CACHE_MS = 30_000;
/**
 * How long the last good answer may stand in for a failed or suspiciously empty refresh. Switching
 * to another source mid-match changes team names, ids and leagues, which made the list "go and
 * come". Within this window the same source's last answer is kept instead.
 */
const KEEP_LAST_GOOD_MS = 5 * 60_000;

let cache: { at: number; matches: LiveScoreMatch[]; source: string } | null = null;

async function getJson(url: string, headers: Record<string, string>): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetch(url, { headers, signal: controller.signal });
    if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function fromLivescore(): Promise<LiveScoreMatch[]> {
  // Today and yesterday (UTC), so games that run past midnight stay on the list.
  const days = [0, 1].map((back) => {
    const day = new Date(Date.now() - back * 86_400_000);
    return day.toISOString().slice(0, 10).replaceAll("-", "");
  });
  const results = await Promise.allSettled(
    days.map((day) =>
      getJson(`${LIVESCORE_BASE}/${day}/0?MD=1&countryCode=${LIVESCORE_COUNTRY}`, {
        Accept: "application/json",
        "User-Agent":
          "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/112.0 Mobile Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      }),
    ),
  );
  const ok = results.filter((r): r is PromiseFulfilledResult<unknown> => r.status === "fulfilled");
  if (ok.length === 0) throw new Error("livescore.com could not be reached");
  const byId = new Map<number, LiveScoreMatch>();
  for (const result of ok)
    for (const match of normalizeLivescoreCom(result.value)) byId.set(match.id, match);
  return [...byId.values()].sort(
    (a, b) => Number(b.live) - Number(a.live) || a.startingAt.localeCompare(b.startingAt),
  );
}

async function fromFootballData(token: string): Promise<LiveScoreMatch[]> {
  // Yesterday to tomorrow (UTC): covers games that run past midnight. One request, cached.
  const day = (offset: number) =>
    new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const payload = await getJson(
    `${FOOTBALL_DATA_BASE}/matches?dateFrom=${day(-1)}&dateTo=${day(1)}`,
    { "X-Auth-Token": token, Accept: "application/json" },
  );
  return normalizeFootballData(payload);
}

async function fromSportmonks(token: string): Promise<LiveScoreMatch[]> {
  const payload = await getJson(
    `${SPORTMONKS_BASE}/livescores?include=participants;scores;periods;state;league`,
    { Authorization: token, Accept: "application/json" },
  );
  return normalizeLiveScores(payload);
}

export const Route = createFileRoute("/api/livescores")({
  server: {
    handlers: {
      OPTIONS: async () =>
        new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type",
          },
        }),
      GET: async () => {
        const headers = {
          "Cache-Control": "public, max-age=20, stale-while-revalidate=40",
          "Access-Control-Allow-Origin": "*",
        };
        if (cache && Date.now() - cache.at < CACHE_MS)
          return Response.json({ matches: cache.matches, source: cache.source }, { headers });

        const footballDataToken = process.env["FOOTBALL_DATA_TOKEN"];
        const sportmonksToken = process.env["SPORTMONKS_API_TOKEN"];
        const attempts: [string, () => Promise<LiveScoreMatch[]>][] = [
          ...(footballDataToken
            ? ([["football-data", () => fromFootballData(footballDataToken)]] as [
                string,
                () => Promise<LiveScoreMatch[]>,
              ][])
            : []),
          ["livescore", fromLivescore],
          ...(sportmonksToken
            ? ([["sportmonks", () => fromSportmonks(sportmonksToken)]] as [
                string,
                () => Promise<LiveScoreMatch[]>,
              ][])
            : []),
        ];
        const failures: { source: string; message: string }[] = [];
        const keepLastGood = () =>
          cache
            ? Response.json(
                { matches: cache.matches, source: cache.source, stale: true },
                { headers },
              )
            : null;
        for (const [source, run] of attempts) {
          try {
            const matches = await run();
            // A feed that suddenly reports nothing right after reporting matches is usually a
            // hiccup, not a day with no football: keep showing the last good list for a while.
            if (
              matches.length === 0 &&
              cache &&
              cache.source === source &&
              cache.matches.length > 0 &&
              Date.now() - cache.at < KEEP_LAST_GOOD_MS
            )
              return keepLastGood()!;
            cache = { at: Date.now(), matches, source };
            return Response.json({ matches, source }, { headers });
          } catch (error) {
            // This source answered a moment ago: ride out a short outage on its last answer
            // rather than falling through to a different feed with different matches.
            if (cache && cache.source === source && Date.now() - cache.at < KEEP_LAST_GOOD_MS)
              return keepLastGood()!;
            console.error(
              `Live scores (${source}) failed:`,
              error instanceof Error ? error.message : error,
            );
            failures.push({ source, message: error instanceof Error ? error.message : "failed" });
          }
        }
        // A slightly old answer beats an error screen.
        if (cache)
          return Response.json(
            { matches: cache.matches, source: cache.source, stale: true },
            { headers },
          );
        return Response.json(
          {
            error: "unavailable",
            // Which source failed and why (no keys), so a blank Sports page can be diagnosed.
            failures,
            footballDataConfigured: Boolean(footballDataToken),
            sportmonksConfigured: Boolean(sportmonksToken),
          },
          { status: 502 },
        );
      },
    },
  },
});
