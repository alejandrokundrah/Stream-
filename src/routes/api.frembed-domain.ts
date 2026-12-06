import { createFileRoute } from "@tanstack/react-router";

/**
 * Frembed moves to a new domain when ISPs block the old one. Its /api/domain has no CORS, so the
 * browser asks this route instead. The answer is cached for an hour; if Frembed can't be reached
 * the last known domain keeps being served.
 */
const FALLBACK = "frembed.uno";
const CACHE_MS = 60 * 60_000;
let cache: { at: number; domain: string } | null = null;

const DOMAIN = /^[a-z0-9.-]+\.[a-z]{2,}$/i;

export const Route = createFileRoute("/api/frembed-domain")({
  server: {
    handlers: {
      GET: async () => {
        const headers = {
          "Cache-Control": "public, max-age=600, stale-while-revalidate=3600",
          "Access-Control-Allow-Origin": "*",
        };
        if (cache && Date.now() - cache.at < CACHE_MS)
          return Response.json({ domain: cache.domain }, { headers });
        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 6_000);
          const response = await fetch(`https://${cache?.domain ?? FALLBACK}/api/domain`, {
            signal: controller.signal,
          }).finally(() => clearTimeout(timeout));
          const data = (await response.json()) as { domain?: unknown; status?: unknown };
          if (typeof data.domain === "string" && DOMAIN.test(data.domain)) {
            cache = { at: Date.now(), domain: data.domain.toLowerCase() };
          }
        } catch {
          // keep the last known domain
        }
        return Response.json({ domain: cache?.domain ?? FALLBACK }, { headers });
      },
    },
  },
});
