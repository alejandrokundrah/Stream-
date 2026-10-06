/**
 * Compatible subset of the public ScreenScape server registry.
 *
 * The upstream registry also lists API endpoints that require ScreenScape's
 * private scraper/backend contract. Those endpoints are intentionally not
 * turned into iframe sources here: an endpoint is not a player URL, and using
 * it would make playback depend on undocumented response/auth behaviour.
 *
 * Source: https://github.com/Anshu78780/json/blob/main/servers.json
 */
export const COMMUNITY_SERVER_REGISTRY_URL =
  "https://github.com/Anshu78780/json/blob/main/servers.json";

export type CommunityEmbedServer = {
  key: string;
  name: string;
  tag: string;
  embedUrl: string;
};

export const communityEmbedServers: [CommunityEmbedServer, ...CommunityEmbedServer[]] = [
  {
    key: "scape",
    name: "Scape",
    tag: "COMMUNITY",
    embedUrl: "https://nxsha.screenscape.me/embed",
  },
];

export function buildCommunityEmbedUrl(
  server: CommunityEmbedServer,
  mediaType: "movie" | "tv",
  id: string | number,
  season: number,
  episode: number,
) {
  const params = new URLSearchParams({
    tmdb: String(id),
    type: mediaType,
    lan: "eng",
  });

  if (mediaType === "tv") {
    params.set("s", String(season));
    params.set("e", String(episode));
  }

  return `${server.embedUrl}?${params}`;
}
