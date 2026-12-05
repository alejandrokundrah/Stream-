import { createFileRoute } from "@tanstack/react-router";

/**
 * Many Stremio add-ons do not send CORS headers (they were made for Stremio's own app), so the
 * browser cannot read them. The web app asks this route to fetch the JSON instead. Only public
 * https hosts are allowed, only JSON comes back, and nothing is cookied or forwarded.
 */
const PRIVATE = /^(localhost|.*\.local|.*\.internal|\d{1,3}(\.\d{1,3}){3}|\[.*\])$/i;
const MAX_BYTES = 4_000_000;

export const Route = createFileRoute("/api/addon-proxy")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const target = new URL(request.url).searchParams.get("url") ?? "";
        let url: URL;
        try {
          url = new URL(target);
        } catch {
          return Response.json({ error: "bad url" }, { status: 400 });
        }
        if (url.protocol !== "https:" || PRIVATE.test(url.hostname) || url.username)
          return Response.json({ error: "not allowed" }, { status: 400 });
        try {
          const upstream = await fetch(url, {
            redirect: "follow",
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(15_000),
          });
          const text = await upstream.text();
          if (text.length > MAX_BYTES)
            return Response.json({ error: "too large" }, { status: 502 });
          return new Response(text, {
            status: upstream.status,
            headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
          });
        } catch {
          return Response.json({ error: "unreachable" }, { status: 502 });
        }
      },
    },
  },
});
