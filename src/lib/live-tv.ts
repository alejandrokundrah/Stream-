/**
 * Live TV catalogue: M3U parsing, normalisation and de-duplication.
 *
 * Sources are plain playlists. Four curated ones ship with the app under
 * `/playlists/*.m3u`; two community ones are fetched live from GitHub.
 * Everything runs client-side — no account or persistence layer is needed.
 */

export type LiveSourceId =
  "general" | "kids" | "sports" | "spain" | "iptv-org" | "free-tv" | "imported";

export type LiveSource = {
  id: LiveSourceId;
  label: string;
  url: string;
  /** Bundled lists are required; remote ones are best-effort. */
  remote: boolean;
};

export const LIVE_SOURCES: LiveSource[] = [
  { id: "general", label: "Popular", url: "/playlists/general.m3u", remote: false },
  { id: "sports", label: "Sports", url: "/playlists/sports.m3u", remote: false },
  { id: "kids", label: "Kids", url: "/playlists/kids.m3u", remote: false },
  { id: "spain", label: "Spain", url: "/playlists/spain.m3u", remote: false },
  {
    id: "free-tv",
    label: "Free-TV",
    url: "https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8",
    remote: true,
  },
  {
    id: "iptv-org",
    label: "IPTV-org",
    url: "https://iptv-org.github.io/iptv/index.m3u",
    remote: true,
  },
];

export type ChannelKind =
  /** Plays inside the app through hls.js / native HLS. */
  | "hls"
  /** A page (YouTube, Twitch…) that has to be opened in the browser. */
  | "external";

export type Channel = {
  id: string;
  name: string;
  url: string;
  logo?: string;
  /** Canonical categories, e.g. ["News", "Public"]. Never empty. */
  categories: string[];
  /** ISO 3166-1 alpha-2, upper-case, when known. */
  country?: string;
  /** e.g. "1080p" */
  quality?: string;
  kind: ChannelKind;
  source: LiveSourceId;
};

const KNOWN_CATEGORIES = [
  "Animation",
  "Auto",
  "Business",
  "Classic",
  "Comedy",
  "Cooking",
  "Culture",
  "Documentary",
  "Education",
  "Entertainment",
  "Family",
  "General",
  "Interactive",
  "Kids",
  "Legislative",
  "Lifestyle",
  "Movies",
  "Music",
  "News",
  "Outdoor",
  "Public",
  "Relax",
  "Religious",
  "Science",
  "Series",
  "Shop",
  "Sports",
  "Travel",
  "Weather",
] as const;

const CATEGORY_LOOKUP = new Map<string, string>(
  KNOWN_CATEGORIES.map((category) => [category.toLowerCase(), category]),
);

/** Categories shown to Kids profiles. */
export const KIDS_CATEGORIES = new Set(["Kids", "Animation", "Family"]);

/** Never surfaced in the app. */
const BLOCKED_GROUP = /\b(xxx|adult|porn|erotic)\b/i;

const ATTRIBUTE = /([\w-]+)="([^"]*)"/g;
/** Circled letters used by some lists as availability markers (Ⓖ, Ⓢ, Ⓣ…). */
const MARKER_SYMBOLS = /[Ⓐ-ⓩ①-⑳]/g;

type RawEntry = {
  attributes: Record<string, string>;
  name: string;
  url: string;
  /** True when the entry needs request headers a browser cannot send. */
  needsHeaders: boolean;
};

function parseExtinf(line: string): { attributes: Record<string, string>; name: string } {
  const body = line.replace(/^#EXTINF:[^\s,]*\s*/, "");
  const attributes: Record<string, string> = {};
  let lastEnd = 0;
  ATTRIBUTE.lastIndex = 0;
  for (let match = ATTRIBUTE.exec(body); match; match = ATTRIBUTE.exec(body)) {
    const key = match[1]!.toLowerCase();
    // First value wins: some lists leak a second, duplicated attribute run.
    if (!(key in attributes)) attributes[key] = match[2] ?? "";
    lastEnd = match.index + match[0].length;
  }
  // The display name follows the comma after the last attribute.
  const rest = body.slice(lastEnd);
  const comma = rest.indexOf(",");
  const name = (comma >= 0 ? rest.slice(comma + 1) : rest).trim();
  return { attributes, name };
}

/** Splits an M3U playlist into raw entries. Tolerant of malformed lines. */
function parseEntries(text: string): RawEntry[] {
  const entries: RawEntry[] = [];
  let pending: { attributes: Record<string, string>; name: string } | null = null;
  let needsHeaders = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("#EXTINF")) {
      pending = parseExtinf(line);
      needsHeaders = false;
    } else if (line.startsWith("#EXTVLCOPT") || line.startsWith("#EXTHTTP")) {
      if (/referrer|referer|user-agent|cookie|authorization/i.test(line)) needsHeaders = true;
    } else if (line.startsWith("#")) {
      continue;
    } else if (pending) {
      entries.push({ ...pending, url: line, needsHeaders });
      pending = null;
    }
  }
  return entries;
}

function canonicalCategory(raw: string): string | null {
  const cleaned = raw
    .replace(/\(.*?\)/g, "")
    .trim()
    .toLowerCase();
  return CATEGORY_LOOKUP.get(cleaned) ?? null;
}

function countryFromId(tvgId: string | undefined): string | undefined {
  // "TF1.fr@SD" -> FR
  const match = tvgId?.match(/\.([a-z]{2})(?:@|$)/i);
  return match ? match[1]!.toUpperCase() : undefined;
}

function classify(url: string): ChannelKind | null {
  if (!/^https?:\/\//i.test(url)) return null; // rtmp, rtsp, placeholders
  let host = "";
  let path = "";
  try {
    const parsed = new URL(url);
    host = parsed.hostname.replace(/^www\./, "");
    path = parsed.pathname.toLowerCase();
  } catch {
    return null;
  }
  if (/(^|\.)(youtube\.com|youtu\.be|twitch\.tv|facebook\.com|dailymotion\.com)$/.test(host)) {
    return "external";
  }
  // DASH / progressive files are not handled by the HLS player.
  if (path.endsWith(".mpd") || path.endsWith(".mp4") || path.endsWith(".mkv")) return null;
  return "hls";
}

function hash(value: string): string {
  let h = 5381;
  for (let i = 0; i < value.length; i += 1) h = ((h << 5) + h + value.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function normalise(entry: RawEntry, source: LiveSourceId): Channel | null {
  if (entry.needsHeaders) return null;
  const kind = classify(entry.url);
  if (!kind) return null;

  const groupRaw = entry.attributes["group-title"] ?? "";
  if (BLOCKED_GROUP.test(groupRaw) || BLOCKED_GROUP.test(entry.name)) return null;
  // Video-on-demand folders are not live channels.
  if (/^vod\b/i.test(groupRaw.trim())) return null;

  const categories: string[] = [];
  for (const part of groupRaw.split(";")) {
    const category = canonicalCategory(part);
    if (category && !categories.includes(category)) categories.push(category);
  }
  if (categories.length === 0) categories.push("General");

  const quality = entry.name.match(/\((\d{3,4}p)\)/i)?.[1]?.toLowerCase();
  const name = entry.name
    .replace(/\s*\(\d{3,4}p\)/gi, "")
    .replace(MARKER_SYMBOLS, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!name) return null;

  const countryAttr = entry.attributes["tvg-country"]?.split(/[;,]/)[0]?.trim().toUpperCase();
  const country =
    (countryAttr && /^[A-Z]{2}$/.test(countryAttr) ? countryAttr : undefined) ??
    countryFromId(entry.attributes["tvg-id"]);

  const logo = entry.attributes["tvg-logo"];

  return {
    id: `${source}-${hash(entry.url)}`,
    name,
    url: entry.url,
    ...(logo && /^https?:\/\//i.test(logo) ? { logo } : {}),
    categories,
    ...(country ? { country } : {}),
    ...(quality ? { quality } : {}),
    kind,
    source,
  };
}

export function parsePlaylist(text: string, source: LiveSourceId): Channel[] {
  const channels: Channel[] = [];
  for (const entry of parseEntries(text)) {
    const channel = normalise(entry, source);
    if (channel) channels.push(channel);
  }
  return channels;
}

export async function fetchPlaylist(source: LiveSource, signal?: AbortSignal): Promise<Channel[]> {
  const response = await fetch(source.url, signal ? { signal } : undefined);
  if (!response.ok) throw new Error(`${source.label} playlist is unavailable.`);
  return parsePlaylist(await response.text(), source.id);
}

/** Browsers block plain-http media on https pages (and in the Android app). */
export function canPlayInsecure(): boolean {
  try {
    if (typeof window !== "undefined" && (window as any).__CAPACITOR__) return true;
  } catch {}
  return typeof window === "undefined" ? true : window.location.protocol !== "https:";
}

/** Merges lists in priority order, dropping repeats of the same stream URL. */
export function mergeChannels(lists: Channel[][]): Channel[] {
  const seen = new Set<string>();
  const insecureOk = canPlayInsecure();
  const merged: Channel[] = [];
  for (const list of lists) {
    for (const channel of list) {
      if (!insecureOk && channel.url.startsWith("http://")) continue;
      const key = channel.url.replace(/^https?:\/\//i, "").toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(channel);
    }
  }
  return merged;
}

export function isKidsChannel(channel: Channel): boolean {
  return channel.categories.some((category) => KIDS_CATEGORIES.has(category));
}

let regionNames: Intl.DisplayNames | null | undefined;
export function countryName(code: string): string {
  if (regionNames === undefined) {
    try {
      regionNames = new Intl.DisplayNames(["en"], { type: "region" });
    } catch {
      regionNames = null;
    }
  }
  try {
    return regionNames?.of(code) ?? code;
  } catch {
    return code;
  }
}

/** Lower-cased, accent-free text for forgiving search. */
export function foldText(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}
