/**
 * The add-on source a title was last played from, so "Continue watching" can start it again by
 * itself instead of asking for a source every time. Per title (and episode), kept on this device.
 */
export type LastSource = {
  addonId: string;
  url: string;
  title: string;
  detail?: string;
  /** Where playback stopped, in seconds; 0 when it was (nearly) finished. */
  position: number;
};

const key = (tmdbId: string, mediaType: string, season?: number, episode?: number) =>
  `streamplus:last-source:${mediaType}:${tmdbId}${season !== undefined ? `:${season}:${episode ?? 0}` : ""}`;

export function loadLastSource(
  tmdbId: string,
  mediaType: string,
  season?: number,
  episode?: number,
): LastSource | null {
  try {
    const raw = localStorage.getItem(key(tmdbId, mediaType, season, episode));
    return raw ? (JSON.parse(raw) as LastSource) : null;
  } catch {
    return null;
  }
}

export function saveLastSource(
  tmdbId: string,
  mediaType: string,
  season: number | undefined,
  episode: number | undefined,
  source: LastSource,
) {
  try {
    localStorage.setItem(key(tmdbId, mediaType, season, episode), JSON.stringify(source));
  } catch {
    // Not saved; the picker is simply shown next time.
  }
}
