/**
 * Community embed server definitions.
 */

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
