import { createFileRoute } from "@tanstack/react-router";

const STREAMED_API = "https://streamed.pk/api/";
const STREAMFREE_API = "https://streamfree.top/api/v1/streams";
const STREAMFREE_CATEGORIES = new Set([
  "soccer",
  "basketball",
  "hockey",
  "combat",
  "baseball",
  "football",
  "racing",
  "tennis",
  "cricket",
]);
const allowedPath = /^(?:sports|matches\/[a-z0-9-]+|stream\/[a-z0-9_-]+\/[a-z0-9_-]+)$/i;

export const Route = createFileRoute("/api/sports")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const params = new URL(request.url).searchParams;

        // StreamFree: everything that is live right now, optionally for one category. Cached for a
        // minute at the edge and in the browser, as its docs ask, so page loads never hammer it.
        if (params.get("provider") === "streamfree") {
          const category = params.get("category") ?? "";
          if (category && !STREAMFREE_CATEGORIES.has(category))
            return Response.json({ error: "Unsupported category" }, { status: 400 });
          const target = new URL(STREAMFREE_API);
          if (category) target.searchParams.set("category", category);
          try {
            const response = await fetch(target, {
              headers: { accept: "application/json" },
              signal: AbortSignal.timeout(8_000),
            });
            if (!response.ok)
              return Response.json({ error: "Sports provider unavailable" }, { status: 502 });
            return Response.json(await response.json(), {
              headers: {
                "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=120",
              },
            });
          } catch {
            return Response.json({ error: "Sports provider unavailable" }, { status: 502 });
          }
        }

        const path = params.get("path") ?? "";
        if (!allowedPath.test(path))
          return Response.json({ error: "Unsupported sports resource" }, { status: 400 });

        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 8_000);
          try {
            const response = await fetch(new URL(path, STREAMED_API), {
              headers: { accept: "application/json" },
              signal: controller.signal,
            });
            if (!response.ok)
              return Response.json({ error: "Sports provider unavailable" }, { status: 502 });
            return Response.json(await response.json(), {
              headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=60" },
            });
          } finally {
            clearTimeout(timeout);
          }
        } catch {
          return Response.json({ error: "Sports provider unavailable" }, { status: 502 });
        }
      },
    },
  },
});
