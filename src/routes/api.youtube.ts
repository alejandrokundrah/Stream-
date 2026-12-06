import { createFileRoute } from "@tanstack/react-router";
import { buildYoutubeRequest } from "../lib/youtube-proxy";

function corsHeaders(request: Request): HeadersInit | null {
  const origin = request.headers.get("origin");
  if (!origin) return {};
  if (origin === new URL(request.url).origin) return {};
  const allowedOrigins = (process.env.SECURITY_ALERT_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  // The Android app's WebView origins are always allowed; others must be listed.
  const app = ["https://localhost", "http://localhost", "capacitor://localhost"];
  if (!allowedOrigins.includes(origin) && !app.includes(origin)) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
}

type GoogleError = { error?: { errors?: { reason?: string }[]; message?: string } };

export const Route = createFileRoute("/api/youtube")({
  server: {
    handlers: {
      OPTIONS: async ({ request }) => {
        const headers = corsHeaders(request);
        if (!headers) return new Response(null, { status: 403 });
        return new Response(null, { status: 204, headers });
      },
      GET: async ({ request }) => {
        const headers = corsHeaders(request);
        if (!headers) return Response.json({ error: "Origin not allowed." }, { status: 403 });

        // The key stays on the server: set YOUTUBE_API_KEY in the deployment environment.
        const apiKey = process.env.YOUTUBE_API_KEY;
        if (!apiKey) {
          return Response.json(
            { error: "Videos are not configured yet.", code: "not_configured" },
            { status: 503, headers },
          );
        }

        const url = new URL(request.url);
        const built = buildYoutubeRequest(
          url.searchParams.get("resource") ?? "",
          url.searchParams,
          apiKey,
        );
        if (!built.ok) return Response.json({ error: built.error }, { status: 400, headers });

        let response: Response;
        try {
          response = await fetch(built.url);
        } catch (error) {
          console.error("Could not reach the YouTube API:", error);
          return Response.json({ error: "YouTube is unreachable." }, { status: 502, headers });
        }

        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as GoogleError | null;
          const reason = body?.error?.errors?.[0]?.reason;
          // Never forward Google's message: it can echo request details.
          console.error("YouTube API error:", response.status, reason, body?.error?.message);
          if (reason === "quotaExceeded" || reason === "rateLimitExceeded") {
            return Response.json(
              { error: "Video requests are at their daily limit. Try again later.", code: "quota" },
              { status: 429, headers },
            );
          }
          if (
            reason === "keyInvalid" ||
            reason === "forbidden" ||
            reason === "accessNotConfigured"
          ) {
            return Response.json(
              { error: "The video service isn't set up correctly.", code: "not_configured" },
              { status: 503, headers },
            );
          }
          return Response.json(
            { error: "YouTube request failed." },
            { status: response.status >= 500 ? 502 : 400, headers },
          );
        }

        return Response.json(await response.json(), {
          headers: {
            ...headers,
            "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
          },
        });
      },
    },
  },
});
