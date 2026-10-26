/**
 * YouTube Music data for the Music page (server only).
 *
 * This is the TypeScript counterpart of the Python `ytmusicapi` package: the
 * same unofficial InnerTube endpoints, reached through `youtubei.js`, whose
 * parsers are maintained upstream. Only public, signed-out features are used.
 * Results are normalised into the small shapes in `music-types.ts`.
 */
import Innertube, { YTNodes } from "youtubei.js/cf-worker";
import { fetchLrclib } from "./lyrics.server";
import type {
  MusicArtist,
  MusicCard,
  MusicCardKind,
  MusicCollection,
  MusicDiscover,
  MusicLyrics,
  MusicNext,
  MusicSearchResult,
  MusicSection,
  MusicTop,
  MusicTrack,
} from "./music-types";

type Loose = Record<string, unknown>;

const isObject = (value: unknown): value is Loose => typeof value === "object" && value !== null;

function safe<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

/** youtubei.js `Text` nodes expose `.text`; plain strings pass through. */
function readText(value: unknown): string {
  if (typeof value === "string") return value;
  if (isObject(value) && typeof value["text"] === "string") return value["text"];
  return "";
}

const TARGET_IMAGE_WIDTH = 226;

/** Picks a thumbnail close to a card size from any node that carries a list of them. */
function readImage(source: unknown): string | undefined {
  const list: unknown[] = Array.isArray(source)
    ? source
    : isObject(source) && Array.isArray(source["thumbnails"])
      ? source["thumbnails"]
      : isObject(source) && Array.isArray(source["contents"])
        ? source["contents"]
        : [];
  const images = list
    .filter(isObject)
    .map((thumb) => ({
      url: typeof thumb["url"] === "string" ? thumb["url"] : "",
      width: Number(thumb["width"]) || 0,
    }))
    .filter((thumb) => thumb.url.startsWith("http"))
    .sort((a, b) => a.width - b.width);
  return (images.find((thumb) => thumb.width >= TARGET_IMAGE_WIDTH) ?? images.at(-1))?.url;
}

function readArtists(value: unknown): string {
  if (!Array.isArray(value)) return "";
  return value
    .filter(isObject)
    .map((artist) => readText(artist["name"]))
    .filter(Boolean)
    .join(", ");
}

type TrackFallback = { image?: string | undefined; artists?: string | undefined; album?: string };

/** MusicResponsiveListItem (search / album / playlist rows) → playable track. */
function trackFromListItem(item: unknown, fallback: TrackFallback = {}): MusicTrack | null {
  if (!isObject(item)) return null;
  const type = item["item_type"];
  if (type !== undefined && type !== "song" && type !== "video") return null;
  const id = item["id"];
  const title = readText(item["title"]);
  if (typeof id !== "string" || !title) return null;
  // Only allow standard YouTube video IDs (11 chars, no MPREb_ prefix)
  if (!/^[\w-]{11}$/.test(id)) return null;
  const album = isObject(item["album"]) ? readText(item["album"]["name"]) : fallback.album;
  const duration = isObject(item["duration"]) ? Number(item["duration"]["seconds"]) : NaN;
  return {
    id,
    title,
    artists: readArtists(item["artists"]) || readArtists(item["authors"]) || fallback.artists || "",
    album: album || undefined,
    duration: Number.isFinite(duration) && duration > 0 ? duration : undefined,
    image: readImage(safe(() => item["thumbnails"])) ?? fallback.image,
  };
}

/** PlaylistPanelVideo (up-next queue) → playable track. */
function trackFromPanelVideo(item: unknown): MusicTrack | null {
  if (!isObject(item)) return null;
  // Some panels wrap the video together with its counterpart (audio/video toggle).
  const video = isObject(item["primary"]) ? item["primary"] : item;
  const id = video["video_id"];
  const title = readText(video["title"]);
  if (typeof id !== "string" || !title) return null;
  // Only allow standard YouTube video IDs
  if (!/^[\w-]{11}$/.test(id)) return null;
  const duration = isObject(video["duration"]) ? Number(video["duration"]["seconds"]) : NaN;
  return {
    id,
    title,
    artists: readArtists(video["artists"]) || readText(video["author"]),
    album: isObject(video["album"]) ? readText(video["album"]["name"]) || undefined : undefined,
    duration: Number.isFinite(duration) && duration > 0 ? duration : undefined,
    image: readImage(video["thumbnail"]),
  };
}

const CARD_KINDS: ReadonlySet<string> = new Set<MusicCardKind>(["album", "playlist", "artist"]);

/** MusicTwoRowItem / MusicResponsiveListItem (album, artist, playlist) → card. */
function cardFromItem(item: unknown): MusicCard | null {
  if (!isObject(item)) return null;
  const type = item["item_type"];
  if (typeof type !== "string" || !CARD_KINDS.has(type)) return null;
  const id = item["id"];
  const title = readText(item["title"]) || readText(item["name"]);
  if (typeof id !== "string" || !title) return null;

  const subtitle =
    readText(item["subtitle"]) ||
    (type === "artist" ? String(item["subscribers"] ?? "") : "") ||
    [
      readArtists(item["artists"]) || readText(isObject(item["author"]) && item["author"]["name"]),
      item["year"],
    ]
      .filter(Boolean)
      .join(" · ");

  return {
    id,
    kind: type as MusicCardKind,
    title,
    subtitle: subtitle || undefined,
    image: readImage(item["thumbnail"]) ?? readImage(safe(() => item["thumbnails"])),
  };
}

function unique<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)));
}

function tracksFrom(items: unknown, fallback?: TrackFallback): MusicTrack[] {
  const list: unknown[] = Array.isArray(items) ? items : [];
  return unique(
    list.flatMap((item) => {
      const track = trackFromListItem(item, fallback);
      return track ? [track] : [];
    }),
  );
}

function cardsFrom(items: unknown): MusicCard[] {
  const list: unknown[] = Array.isArray(items) ? items : [];
  return unique(
    list.flatMap((item) => {
      const card = cardFromItem(item);
      return card ? [card] : [];
    }),
  );
}

/** A carousel / shelf node → a titled section of tracks and cards. */
function sectionFrom(node: unknown): MusicSection | null {
  if (!isObject(node)) return null;
  const header = node["header"];
  const title = readText(isObject(header) ? header["title"] : undefined) || readText(node["title"]);
  const contents = node["contents"];
  const list: unknown[] = Array.isArray(contents) ? contents : [];
  const tracks = unique(
    list.flatMap((item) => {
      const track = trackFromListItem(item);
      return track ? [track] : [];
    }),
  );
  const cards = cardsFrom(list);
  if (!title || (tracks.length === 0 && cards.length === 0)) return null;
  return { title, tracks, cards };
}

let clientPromise: Promise<Innertube> | null = null;

function getClient(): Promise<Innertube> {
  clientPromise ??= Innertube.create({
    // No signed-in session and no player script: we only browse metadata.
    retrieve_player: false,
    generate_session_locally: true,
    lang: "en",
    location: "US",
  }).catch((error: unknown) => {
    clientPromise = null;
    throw error;
  });
  return clientPromise;
}

export async function discover(): Promise<MusicDiscover> {
  const yt = await getClient();
  const [explore, home] = await Promise.allSettled([yt.music.getExplore(), yt.music.getHomeFeed()]);
  const nodes: unknown[] = [
    ...(explore.status === "fulfilled" ? explore.value.sections : []),
    ...(home.status === "fulfilled" ? (home.value.sections ?? []) : []),
  ];
  if (explore.status === "rejected" && home.status === "rejected") throw explore.reason;

  const seen = new Set<string>();
  const sections = nodes.flatMap((node) => {
    const section = sectionFrom(node);
    if (!section || seen.has(section.title)) return [];
    seen.add(section.title);
    return [section];
  });
  return { sections };
}

/** Browses a YouTube Music page and returns every album / artist / playlist card on it, in page order. */
async function browseCards(
  yt: Innertube,
  browseId: string,
  formData?: Record<string, unknown>,
): Promise<MusicCard[]> {
  const page = await yt.actions.execute("/browse", {
    browseId,
    client: "YTMUSIC",
    parse: true,
    ...(formData ? { formData } : {}),
  });
  const items: unknown[] = page.contents_memo
    ? [...page.contents_memo.getType(YTNodes.MusicResponsiveListItem, YTNodes.MusicTwoRowItem)]
    : [];
  return cardsFrom(items);
}

/**
 * Top artists come from the Charts page (global, like ytmusicapi's default "ZZ"),
 * top albums from YouTube Music's new / trending albums page. YouTube Music has no
 * "top albums" chart of its own, so trending releases stand in for it.
 */
export async function top(): Promise<MusicTop> {
  const yt = await getClient();

  const chartArtists = async (): Promise<MusicCard[]> => {
    const global = await browseCards(yt, "FEmusic_charts", { selectedValues: ["ZZ"] }).catch(
      () => [],
    );
    const found = global.filter((card) => card.kind === "artist");
    if (found.length > 0) return found;
    return (await browseCards(yt, "FEmusic_charts")).filter((card) => card.kind === "artist");
  };

  const trendingAlbums = async (): Promise<MusicCard[]> => {
    const releases = await browseCards(yt, "FEmusic_new_releases_albums").catch(() => []);
    const found = releases.filter((card) => card.kind === "album");
    if (found.length > 0) return found;
    return (await browseCards(yt, "FEmusic_explore")).filter((card) => card.kind === "album");
  };

  const [artists, albums] = await Promise.allSettled([chartArtists(), trendingAlbums()]);
  if (artists.status === "rejected" && albums.status === "rejected") throw artists.reason;
  return {
    artists: artists.status === "fulfilled" ? artists.value.slice(0, 20) : [],
    albums: albums.status === "fulfilled" ? albums.value.slice(0, 20) : [],
  };
}

export async function search(query: string): Promise<MusicSearchResult> {
  const yt = await getClient();
  const [general, songsOnly] = await Promise.allSettled([
    yt.music.search(query),
    yt.music.search(query, { type: "song" }),
  ]);
  if (general.status === "rejected" && songsOnly.status === "rejected") throw general.reason;

  const generalPage = general.status === "fulfilled" ? general.value : null;
  const songPage = songsOnly.status === "fulfilled" ? songsOnly.value : null;

  const songs = unique([
    ...tracksFrom(songPage?.songs?.contents ?? firstShelfContents(songPage?.contents)),
    ...tracksFrom(generalPage?.songs?.contents),
    ...tracksFrom(generalPage?.videos?.contents),
  ]);

  return {
    songs,
    albums: cardsFrom(generalPage?.albums?.contents),
    artists: cardsFrom(generalPage?.artists?.contents),
    playlists: cardsFrom(generalPage?.playlists?.contents),
  };
}

/** A filtered search returns one untitled shelf: take the first node that holds a list. */
function firstShelfContents(nodes: unknown): unknown {
  const list: unknown[] = Array.isArray(nodes) ? nodes : [];
  const shelf = list.find((node) => isObject(node) && Array.isArray(node["contents"]));
  return isObject(shelf) ? shelf["contents"] : undefined;
}

export async function collection(kind: "album" | "playlist", id: string): Promise<MusicCollection> {
  const yt = await getClient();
  const page = kind === "album" ? await yt.music.getAlbum(id) : await yt.music.getPlaylist(id);
  const header: unknown = page.header;
  const headerImage =
    readImage(isObject(header) ? header["thumbnails"] : undefined) ??
    readImage(isObject(header) ? header["thumbnail"] : undefined) ??
    readImage(page.background);
  const subtitle = isObject(header)
    ? readText(header["subtitle"]) || readText(header["description"])
    : "";
  const items: unknown = "items" in page ? page.items : page.contents;
  return {
    kind,
    id,
    title: (isObject(header) ? readText(header["title"]) : "") || "Untitled",
    subtitle: subtitle || undefined,
    image: headerImage,
    tracks: tracksFrom(items, {
      image: headerImage,
      artists: isObject(header)
        ? readText(header["strapline_text_one"]) || readArtists(header["artists"])
        : "",
    }),
  };
}

export async function artist(id: string): Promise<MusicArtist> {
  const yt = await getClient();
  const page = await yt.music.getArtist(id);
  const header: unknown = page.header;
  const sections = page.sections as unknown as unknown[];

  const tracks: MusicTrack[] = [];
  const albums: MusicCard[] = [];
  for (const node of sections) {
    const section = sectionFrom(node);
    if (!section) continue;
    tracks.push(...section.tracks);
    albums.push(...section.cards.filter((card) => card.kind === "album"));
  }
  return {
    id,
    name: (isObject(header) ? readText(header["title"]) : "") || "Artist",
    image:
      readImage(isObject(header) ? header["thumbnails"] : undefined) ??
      readImage(isObject(header) ? header["thumbnail"] : undefined),
    tracks: unique(tracks),
    albums: unique(albums),
  };
}

export async function upNext(videoId: string): Promise<MusicNext> {
  const yt = await getClient();
  const panel = await yt.music.getUpNext(videoId);
  const contents: unknown[] = Array.isArray(panel.contents) ? panel.contents : [];
  return {
    tracks: unique(
      contents.flatMap((item) => {
        const track = trackFromPanelVideo(item);
        return track ? [track] : [];
      }),
    ),
  };
}

export async function lyrics(
  videoId: string,
  meta?: { title: string; artist: string; duration?: number | undefined },
): Promise<MusicLyrics> {
  if (meta?.title) {
    const found = await fetchLrclib(meta.title, meta.artist, meta.duration);
    if (found?.synced.length) {
      return { text: found.plain, synced: found.synced, source: "Synced by LRCLIB" };
    }
    if (found?.plain) return { text: found.plain, source: "Lyrics from LRCLIB" };
  }
  const yt = await getClient();
  const shelf = await yt.music.getLyrics(videoId);
  const text = shelf ? readText(shelf.description).trim() : "";
  const footer = shelf ? readText(shelf.footer).trim() : "";
  return { text: text || null, source: footer || undefined };
}
