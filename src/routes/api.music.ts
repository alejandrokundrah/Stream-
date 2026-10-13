import { createFileRoute } from "@tanstack/react-router";
import type { MusicAction } from "../lib/music-types";

const ACTIONS: ReadonlySet<string> = new Set<MusicAction>([
  "discover",
  "top",
  "search",
  "album",
  "playlist",
  "artist",
  "next",
  "lyrics",
]);

const VIDEO_ID = /^[\w-]{11}$/;
const ALBUM_ID = /^MPREb_[\w-]{4,40}$/;
const PLAYLIST_ID = /^[\w-]{5,80}$/;
const ARTIST_ID = /^(?:UC|MPLA)[\w-]{5,40}$/;

/** Seconds a CDN / browser may reuse each answer. */
const CACHE_SECONDS: Record<MusicAction, number> = {
  discover: 600,
  top: 3600,
  search: 120,
  album: 900,
  playlist: 600,
  artist: 900,
  next: 300,
  lyrics: 3600,
};

function badRequest(message: string) {
  return Response.json({ error: message }, { status: 400 });
}

export const Route = createFileRoute("/api/music")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const params = new URL(request.url).searchParams;
        const action = params.get("action") ?? "";
        if (!ACTIONS.has(action)) return badRequest("Unsupported music action");
        const kind = action as MusicAction;

        const id = params.get("id") ?? "";
        const query = (params.get("q") ?? "").trim();
        if (kind === "search" && (query.length < 1 || query.length > 100)) {
          return badRequest("Search text must be between 1 and 100 characters");
        }
        if ((kind === "next" || kind === "lyrics") && !VIDEO_ID.test(id)) {
          return badRequest("Invalid track id");
        }
        if (kind === "album" && !ALBUM_ID.test(id)) return badRequest("Invalid album id");
        if (kind === "playlist" && !PLAYLIST_ID.test(id)) return badRequest("Invalid playlist id");
        if (kind === "artist" && !ARTIST_ID.test(id)) return badRequest("Invalid artist id");

        try {
          const music = await import("../lib/ytmusic.server");
          const data = await (kind === "discover"
            ? music.discover()
            : kind === "top"
              ? music.top()
              : kind === "search"
                ? music.search(query)
                : kind === "album" || kind === "playlist"
                  ? music.collection(kind, id)
                  : kind === "artist"
                    ? music.artist(id)
                    : kind === "next"
                      ? music.upNext(id)
                      : music.lyrics(id));
          return Response.json(data, {
            headers: {
              "Access-Control-Allow-Origin": "*",
              "Access-Control-Allow-Methods": "GET, OPTIONS",
              "Access-Control-Allow-Headers": "Content-Type",
              "Cache-Control": `public, max-age=${CACHE_SECONDS[kind]}, stale-while-revalidate=${CACHE_SECONDS[kind] * 2}`,
            },
          });
        } catch (error) {
          console.error("[music] request failed", kind, error);
          return Response.json(
            { error: "Music provider unavailable" },
            {
              status: 502,
              headers: {
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "GET, OPTIONS",
                "Access-Control-Allow-Headers": "Content-Type",
              },
            },
          );
        }
      },
    },
    OPTIONS: async () => {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        },
      });
    },
  },
});
