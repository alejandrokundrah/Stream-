import { createFileRoute } from "@tanstack/react-router";
import { normalizeLiveScores, type LiveScoreMatch } from "../lib/livescores";

/**
 * Football live scores from Sportmonks. The API token stays on the server (SPORTMONKS_API_TOKEN);
 * the browser only ever talks to this route. Results are cached briefly so many visitors share one
 * upstream request, which keeps us inside the plan's hourly request limit.
 */
const API_BASE = process.env["SPORTMONKS_API_BASE"] ?? "https://api.sportmonks.com/v3/football";
const INCLUDES = "participants;scores;periods;state;league";
const CACHE_MS = 30_000;

let cache: { at: number; matches: LiveScoreMatch[] } | null = null;

export const Route = createFileRoute("/api/livescores")({
  server: {
    handlers: {
      GET: async () => {
        const token = process.env["SPORTMONKS_API_TOKEN"];
        if (!token) return Response.json({ error: "not_configured" }, { status: 503 });

        const headers = { "Cache-Control": "public, max-age=20, stale-while-revalidate=40" };
        if (cache && Date.now() - cache.at < CACHE_MS)
          return Response.json({ matches: cache.matches }, { headers });

        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 8_000);
          try {
            const response = await fetch(`${API_BASE}/livescores?include=${INCLUDES}`, {
              headers: { Authorization: token, Accept: "application/json" },
              signal: controller.signal,
            });
            if (!response.ok) throw new Error(`Sportmonks answered ${response.status}`);
            const matches = normalizeLiveScores(await response.json());
            cache = { at: Date.now(), matches };
            return Response.json({ matches }, { headers });
          } finally {
            clearTimeout(timeout);
          }
        } catch (error) {
          console.error(
            "Live scores request failed:",
            error instanceof Error ? error.message : error,
          );
          // A slightly old answer beats an error screen.
          if (cache) return Response.json({ matches: cache.matches, stale: true }, { headers });
          return Response.json({ error: "unavailable" }, { status: 502 });
        }
      },
    },
  },
});
