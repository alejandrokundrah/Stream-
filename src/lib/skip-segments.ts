import { useSyncExternalStore } from "react";

/**
 * Skip-intro data (intro, recap, credits) for the add-on player, from the community IntroDB
 * service, looked up by IMDb id. The service is optional: if it does not answer, the player just
 * has no skip button.
 */
export type SkipSegment = {
  type: "intro" | "recap" | "outro" | "post_credits";
  start: number;
  end: number;
};

const INTRODB_URL = "https://api.introdb.app";

type RawSegment = {
  start_sec?: number | null;
  end_sec?: number | null;
  start_ms?: number | null;
  end_ms?: number | null;
};

function toSegment(
  type: SkipSegment["type"],
  raw: RawSegment | null | undefined,
): SkipSegment | null {
  if (!raw) return null;
  const start = raw.start_sec ?? (raw.start_ms != null ? raw.start_ms / 1000 : null);
  const end = raw.end_sec ?? (raw.end_ms != null ? raw.end_ms / 1000 : null);
  if (start == null || end == null || !Number.isFinite(start) || !Number.isFinite(end)) return null;
  if (start < 0 || end <= start) return null;
  return { type, start, end };
}

export async function fetchSkipSegments(
  imdbId: string,
  mediaType: "movie" | "tv",
  season?: number,
  episode?: number,
): Promise<SkipSegment[]> {
  try {
    const query =
      mediaType === "movie"
        ? `imdb_id=${imdbId}&is_movie=true`
        : `imdb_id=${imdbId}&season=${season ?? 1}&episode=${episode ?? 1}`;
    const response = await fetch(`${INTRODB_URL}/segments?${query}`, {
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return [];
    const body = (await response.json()) as Record<string, RawSegment | null | undefined>;
    return [
      toSegment("recap", body["recap"]),
      toSegment("intro", body["intro"]),
      toSegment("outro", body["outro"]),
      toSegment("post_credits", body["post_credits"]),
    ].filter((segment): segment is SkipSegment => segment !== null);
  } catch {
    return [];
  }
}

export function skipLabel(type: SkipSegment["type"]): string {
  if (type === "recap") return "Skip recap";
  if (type === "intro") return "Skip intro";
  return "Skip credits";
}

/* Per-device player preferences. */
export type PlayerPrefs = { autoSkip: boolean; nextCard: boolean; subtitleLang: string | null };
const KEY = "streamplus:player-prefs";
const EVENT = "streamplus:player-prefs-changed";
const DEFAULTS: PlayerPrefs = { autoSkip: false, nextCard: true, subtitleLang: null };
let cache: PlayerPrefs | null = null;

export function getPlayerPrefs(): PlayerPrefs {
  if (cache) return cache;
  try {
    cache = {
      ...DEFAULTS,
      ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<PlayerPrefs>),
    };
  } catch {
    cache = DEFAULTS;
  }
  return cache;
}

export function setPlayerPrefs(patch: Partial<PlayerPrefs>) {
  cache = { ...getPlayerPrefs(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // Not saved; lasts until the app closes.
  }
  window.dispatchEvent(new Event(EVENT));
}

export function usePlayerPrefs(): PlayerPrefs {
  return useSyncExternalStore(
    (callback) => {
      window.addEventListener(EVENT, callback);
      return () => window.removeEventListener(EVENT, callback);
    },
    getPlayerPrefs,
    () => DEFAULTS,
  );
}
