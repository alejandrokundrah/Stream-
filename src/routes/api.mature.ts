import { createFileRoute } from "@tanstack/react-router";
import { buildMatureProviderUrl, parseMatureRequest } from "../lib/eporner";

/**
 * Server proxy for the 18+ Eporner catalog.
 *
 * The client never talks to the provider directly: this route allow-lists the
 * two supported methods, clamps paging, and keeps the provider URL out of page
 * code so it can be swapped in one place.
 *
 * The 18+ PIN gate lives in the UI (device-local hash, no account layer), so
 * this endpoint is deliberately not shared-cacheable.
 */
export const Route = createFileRoute("/api/mature")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const parsed = parseMatureRequest(new URL(request.url));
        if ("error" in parsed) {
          return Response.json({ error: parsed.error }, { status: 400 });
        }

        try {
          const response = await fetch(buildMatureProviderUrl(parsed), {
            headers: { accept: "application/json" },
          });
          if (!response.ok) {
            return Response.json({ error: "Mature provider unavailable" }, { status: 502 });
          }
          return Response.json(await response.json(), {
            headers: {
              "Cache-Control": "private, max-age=60, stale-while-revalidate=300",
              "X-Robots-Tag": "noindex, nofollow",
            },
          });
        } catch {
          return Response.json({ error: "Mature provider unavailable" }, { status: 502 });
        }
      },
    },
  },
});
