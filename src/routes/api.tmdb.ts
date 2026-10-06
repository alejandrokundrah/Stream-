import { createFileRoute } from "@tanstack/react-router";

const allowedResources = new Set([
  "search/multi",
  "trending/all/week",
  "discover/movie",
  "discover/tv",
]);
const detailResource = /^(movie|tv)\/\d+(?:\/season\/\d+)?$/;

function badRequest(message: string) {
  return Response.json({ error: message }, { status: 400 });
}

export const Route = createFileRoute("/api/tmdb")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const resource = url.searchParams.get("resource") ?? "";
        if (!allowedResources.has(resource) && !detailResource.test(resource))
          return badRequest("Unsupported TMDB resource");

        const query = url.searchParams.get("query")?.trim();
        if (resource === "search/multi" && (!query || query.length < 2 || query.length > 100)) {
          return badRequest("Search query must be between 2 and 100 characters");
        }

        const apiKey = process.env.VITE_TMDB_API_KEY;
        if (!apiKey) return Response.json({ error: "TMDB is not configured" }, { status: 503 });

        const params = new URLSearchParams({
          api_key: apiKey,
          language: "en-US",
          include_adult: "false",
        });
        for (const [key, value] of url.searchParams) {
          if (key !== "resource" && key !== "api_key") params.set(key, value);
        }
        const response = await fetch(`https://api.themoviedb.org/3/${resource}?${params}`);
        if (!response.ok)
          return Response.json(
            { error: "TMDB request failed" },
            { status: response.status >= 500 ? 502 : response.status },
          );
        return Response.json(await response.json(), {
          headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=600" },
        });
      },
    },
  },
});
