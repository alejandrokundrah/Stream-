import { createFileRoute } from "@tanstack/react-router";

const STREAMED_API = "https://streamed.pk/api/";
const allowedPath = /^(?:sports|matches\/[a-z0-9-]+|stream\/[a-z0-9_-]+\/[a-z0-9_-]+)$/i;

export const Route = createFileRoute("/api/sports")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const path = new URL(request.url).searchParams.get("path") ?? "";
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
