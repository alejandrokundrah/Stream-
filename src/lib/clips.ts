import { tmdbFetch } from "./tmdb-client";
import { filterMatureContent } from "./library-supabase";
import { genreLabels, KIDS_GENRE_IDS } from "./tmdb-browse";

export type ClipCategory = "trending" | "movies" | "tv" | "anime";

export const CLIP_CATEGORIES: { id: ClipCategory; label: string }[] = [
  { id: "trending", label: "Trending" },
  { id: "movies", label: "Movies" },
  { id: "tv", label: "TV Shows" },
  { id: "anime", label: "Anime" },
];

/** One trailer in the Clips feed. */
export type Clip = {
  id: number;
  type: "movie" | "tv";
  name: string;
  overview: string;
  genres: string[];
  genreIds: number[];
  year: string;
  rating?: string | undefined;
  poster: string | null;
  backdrop: string | null;
  /** YouTube video id of the trailer. */
  videoKey: string;
};

type ClipRow = {
  id: number;
  title?: string;
  name?: string;
  overview?: string;
  poster_path: string | null;
  backdrop_path: string | null;
  media_type?: string;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  genre_ids?: number[];
};

type VideoRow = {
  key: string;
  site: string;
  type: string;
  official?: boolean;
  published_at?: string;
};

export type ClipsPage = { clips: Clip[]; page: number; totalPages: number };

const KIDS_GENRES = KIDS_GENRE_IDS.join("|");

/** Best YouTube trailer for a title: official trailers first, then any trailer, then teasers. */
function pickTrailer(videos: VideoRow[]): string | null {
  const youtube = videos.filter((video) => video.site === "YouTube" && video.key);
  const rank = (video: VideoRow) =>
    (video.type === "Trailer" ? 0 : video.type === "Teaser" ? 4 : 8) + (video.official ? 0 : 2);
  const sorted = [...youtube]
    .filter((video) => video.type === "Trailer" || video.type === "Teaser")
    .sort(
      (a, b) => rank(a) - rank(b) || (b.published_at ?? "").localeCompare(a.published_at ?? ""),
    );
  return sorted[0]?.key ?? null;
}

async function trailerFor(id: number, type: "movie" | "tv"): Promise<string | null> {
  try {
    const data = await tmdbFetch<{ results: VideoRow[] }>(`${type}/${id}/videos`);
    return pickTrailer(data.results ?? []);
  } catch {
    // A title whose videos can't be loaded is simply left out of the feed.
    return null;
  }
}

function listRequest(
  category: ClipCategory,
  page: number,
  kidsOnly: boolean,
): { resource: string; params: Record<string, string | number>; forced?: "movie" | "tv" } {
  const base = { page, sort_by: "popularity.desc", "vote_count.gte": 150 };
  switch (category) {
    case "movies":
      return {
        resource: "discover/movie",
        params: { ...base, ...(kidsOnly ? { with_genres: KIDS_GENRES } : {}) },
        forced: "movie",
      };
    case "tv":
      return {
        resource: "discover/tv",
        params: { ...base, ...(kidsOnly ? { with_genres: KIDS_GENRES } : {}) },
        forced: "tv",
      };
    case "anime":
      return {
        resource: "discover/tv",
        params: { ...base, with_genres: "16", with_original_language: "ja" },
        forced: "tv",
      };
    case "trending":
    default:
      // Kids Mode can't use the mixed trending list (it has no genre filter).
      return kidsOnly
        ? {
            resource: "discover/movie",
            params: { ...base, with_genres: KIDS_GENRES },
            forced: "movie",
          }
        : { resource: "trending/all/week", params: { page } };
  }
}

/**
 * One page of trending titles for a category, each resolved to a playable trailer.
 * Titles without a YouTube trailer are dropped, so every clip in the feed plays.
 */
export async function fetchClipsPage(
  category: ClipCategory,
  page: number,
  { kidsOnly, allowMature }: { kidsOnly: boolean; allowMature: boolean },
): Promise<ClipsPage> {
  const request = listRequest(category, page, kidsOnly);
  const data = await tmdbFetch<{ results: ClipRow[]; page: number; total_pages: number }>(
    request.resource,
    request.params,
  );

  const candidates = data.results.flatMap((row) => {
    const type =
      request.forced ??
      (row.media_type === "tv" ? "tv" : row.media_type === "movie" ? "movie" : null);
    return type && (row.backdrop_path || row.poster_path) ? [{ row, type }] : [];
  });

  const resolved = await Promise.all(
    candidates.map(async ({ row, type }): Promise<Clip | null> => {
      const videoKey = await trailerFor(row.id, type);
      if (!videoKey) return null;
      const genreIds = row.genre_ids ?? [];
      return {
        id: row.id,
        type,
        name: row.title ?? row.name ?? "Untitled",
        overview: row.overview ?? "",
        genres: genreLabels(genreIds).slice(0, 4),
        genreIds,
        year: (row.release_date ?? row.first_air_date ?? "").slice(0, 4),
        rating: row.vote_average && row.vote_average > 0 ? row.vote_average.toFixed(1) : undefined,
        poster: row.poster_path ? `https://image.tmdb.org/t/p/w500${row.poster_path}` : null,
        backdrop: row.backdrop_path ? `https://image.tmdb.org/t/p/w780${row.backdrop_path}` : null,
        videoKey,
      };
    }),
  );

  const clips = resolved
    .filter((clip): clip is Clip => clip !== null)
    .filter((clip) => !kidsOnly || clip.genreIds.some((id) => KIDS_GENRE_IDS.includes(id)));

  return {
    clips: filterMatureContent(
      clips,
      (clip) => ({
        name: clip.name,
        overview: clip.overview,
        genres: clip.genres,
        rating: clip.rating,
      }),
      allowMature,
    ),
    page: data.page,
    totalPages: Math.min(data.total_pages, 500),
  };
}

/** m:ss for a number of seconds. */
export function formatClipTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}
