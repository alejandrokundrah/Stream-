/**
 * Time-synced lyrics from LRCLIB (server only).
 *
 * Ported from the Weav Pro desktop player: sanitise the YouTube title/artist,
 * ask LRCLIB for an exact match, then fall back to its search and prefer a
 * result that has timestamps. Uses fetch so it also runs on the worker target.
 */
import type { LyricLine } from "./music-types";

const LRCLIB = "https://lrclib.net/api";
const HEADERS = { "User-Agent": "STREAM+ (https://github.com/alejandrokundrah/Stream-)" };

type LrclibItem = {
  trackName?: string;
  artistName?: string;
  duration?: number;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
};

/** Strip the decoration YouTube adds to titles so LRCLIB can match them. */
export function cleanTitle(title: string): string {
  return title
    .replace(/\[.*?\]|\(.*?\)/g, " ")
    .replace(
      /\b(official\s*(music\s*)?(video|audio)|lyrics?|lyric\s*video|hd|4k|remaster(ed)?|visuali[sz]er|clip\s*officiel|video\s*clip)\b/gi,
      " ",
    )
    .replace(/\b(ft|feat)\b\.?.*$/i, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** YouTube Music lists "A, B & C": LRCLIB indexes the primary artist. */
export function cleanArtist(artists: string): string {
  const first = artists.split(/,|&|\bx\b|\bfeat\b\.?|\bft\b\.?/i)[0] ?? artists;
  return first
    .replace(/\[.*?\]|\(.*?\)/g, " ")
    .replace(/\s*-\s*topic\b|\bvevo\b|\brecords\b|\bofficial\b/gi, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** `[mm:ss.xx] text` lines → sorted `{ time, text }`. Untimed lines are dropped. */
export function parseLrc(lrc: string): LyricLine[] {
  const out: LyricLine[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (stamps.length === 0) continue;
    const text = raw.replace(/\[[^\]]*\]/g, "").trim();
    if (!text) continue;
    for (const stamp of stamps) {
      out.push({ time: Number(stamp[1]) * 60 + Number(stamp[2]), text });
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(5000) });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export type LrclibLyrics = { plain: string | null; synced: LyricLine[] };

export async function fetchLrclib(
  title: string,
  artists: string,
  duration?: number,
): Promise<LrclibLyrics | null> {
  const track = cleanTitle(title);
  const artist = cleanArtist(artists);
  if (!track) return null;

  const pick = (item: LrclibItem | undefined): LrclibLyrics | null => {
    if (!item) return null;
    const synced = item.syncedLyrics ? parseLrc(item.syncedLyrics) : [];
    const plain = item.plainLyrics?.trim() || null;
    return synced.length > 0 || plain ? { plain, synced } : null;
  };

  const exact = new URLSearchParams({ track_name: track, artist_name: artist });
  if (duration && Number.isFinite(duration)) exact.set("duration", String(Math.round(duration)));
  const direct = pick((await getJson<LrclibItem>(`${LRCLIB}/get?${exact}`)) ?? undefined);
  if (direct) return direct;

  const list = await getJson<LrclibItem[]>(
    `${LRCLIB}/search?${new URLSearchParams({ q: `${artist} ${track}`.trim() })}`,
  );
  if (!Array.isArray(list) || list.length === 0) return null;
  // Prefer a synced result whose length is close to the song's, then any synced, then any.
  const near = (item: LrclibItem) =>
    !duration || !item.duration || Math.abs(item.duration - duration) <= 5;
  return pick(
    list.find((item) => item.syncedLyrics && near(item)) ??
      list.find((item) => item.syncedLyrics) ??
      list.find((item) => item.plainLyrics),
  );
}
