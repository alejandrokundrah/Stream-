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
  {
    key: "zxcstream",
    name: "ZXCStream",
    tag: "COMMUNITY",
    embedUrl: "https://zxcstream.xyz/player",
  },
  {
    key: "vidbolt",
    name: "VidBolt",
    tag: "COMMUNITY",
    embedUrl: "https://vidbolt.xyz",
  },
  {
    key: "filmu",
    name: "Filmu",
    tag: "COMMUNITY",
    embedUrl: "https://embed.filmu.in",
  },
  {
    key: "vidstuck",
    name: "VIDSTUCK",
    tag: "COMMUNITY",
    embedUrl: "https://vidstuck.xyz/embed",
  },
  {
    key: "vidout",
    name: "VIDOUT",
    tag: "COMMUNITY",
    embedUrl: "https://vidout.pages.dev",
  },
];

export function buildCommunityEmbedUrl(
  server: CommunityEmbedServer,
  mediaType: "movie" | "tv",
  id: string | number,
  season: number,
  episode: number,
) {
  if (
    server.key === "zxcstream" ||
    server.key === "vidbolt" ||
    server.key === "filmu" ||
    server.key === "vidstuck" ||
    server.key === "vidout"
  ) {
    const path =
      mediaType === "tv"
        ? `tv/${encodeURIComponent(String(id))}/${season}/${episode}`
        : `movie/${encodeURIComponent(String(id))}`;
    const url = `${server.embedUrl}/${path}`;

    if (server.key === "vidbolt") {
      return `${url}?theme=e50914&autoPlay=true&audio=hindi`;
    }

    if (server.key === "vidstuck") {
      const params = new URLSearchParams({
        nextEpisode: "true",
        autoplayNextEpisode: "true",
        episodeSelector: "true",
        overlay: "true",
        color: "e50914",
      });
      return `${url}?${params}`;
    }

    return url;
  }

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
