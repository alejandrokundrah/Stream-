import { tmdbFetch } from "./tmdb-client";
import { filterMatureContent } from "./library-supabase";

export type TmdbRow = {
  id: number;
  title?: string;
  name?: string;
  poster_path: string | null;
  backdrop_path: string | null;
  media_type?: string;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  genre_ids?: number[];
};

export type BrowseTitle = {
  id: number;
  name: string;
  type: "movie" | "tv";
  year: string;
  rating?: string | undefined;
  genreIds: number[];
  genres: string[];
  poster: string | null;
  backdrop: string | null;
};

export const KIDS_GENRE_IDS = [16, 10751, 10762];

const GENRE_NAMES: Record<number, string> = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  14: "Fantasy",
  36: "History",
  27: "Horror",
  10402: "Music",
  9648: "Mystery",
  10749: "Romance",
  878: "Sci-Fi",
  10770: "TV Movie",
  53: "Thriller",
  10752: "War",
  37: "Western",
  10759: "Action",
  10762: "Kids",
  10765: "Sci-Fi",
  10768: "War",
};

/** Genre chips on the Explore screen. `id` is TMDB's genre id. */
export const CATEGORIES = [
  { label: "Comedy", id: 35 },
  { label: "Animation", id: 16 },
  { label: "Documentary", id: 99 },
  { label: "Action", id: 28 },
  { label: "Sci-Fi", id: 878 },
  { label: "Horror", id: 27 },
  { label: "Romance", id: 10749 },
  { label: "Drama", id: 18 },
  { label: "Thriller", id: 53 },
] as const;

/** De-duplicated display names for TMDB genre ids ("Action", "Sci-Fi", …). */
export function genreLabels(genreIds: number[], t?: (text: string) => string): string[] {
  const genres: string[] = [];
  for (const id of genreIds) {
    const raw = GENRE_NAMES[id];
    const name = raw && t ? t(raw) : raw;
    if (name && !genres.includes(name)) genres.push(name);
  }
  return genres;
}

function toTitle(row: TmdbRow, type: "movie" | "tv"): BrowseTitle {
  const genreIds = row.genre_ids ?? [];
  const genres = genreLabels(genreIds);
  return {
    id: row.id,
    name: row.title ?? row.name ?? "Untitled",
    type,
    year: (row.release_date ?? row.first_air_date ?? "").slice(0, 4),
    rating: row.vote_average && row.vote_average > 0 ? row.vote_average.toFixed(1) : undefined,
    genreIds,
    genres,
    poster: row.poster_path ? `https://image.tmdb.org/t/p/w500${row.poster_path}` : null,
    backdrop: row.backdrop_path ? `https://image.tmdb.org/t/p/w780${row.backdrop_path}` : null,
  };
}

/** Rows from a single-media list (e.g. a title's recommendations) that have a poster. */
export function titlesFromRows(rows: TmdbRow[], type: "movie" | "tv"): BrowseTitle[] {
  return rows.filter((row) => row.poster_path).map((row) => toTitle(row, type));
}

function fromMixed(rows: TmdbRow[]): BrowseTitle[] {
  return rows.flatMap((row) =>
    row.media_type === "movie" || row.media_type === "tv" ? [toTitle(row, row.media_type)] : [],
  );
}

export async function searchTitles(query: string): Promise<BrowseTitle[]> {
  const data = await tmdbFetch<{ results: TmdbRow[] }>("search/multi", { query });
  return fromMixed(data.results)
    .filter((title) => title.poster)
    .slice(0, 30);
}

export async function trendingTitles(): Promise<BrowseTitle[]> {
  const data = await tmdbFetch<{ results: TmdbRow[] }>("trending/all/week");
  return fromMixed(data.results);
}

export async function discoverTitles(
  media: "movie" | "tv",
  params: string,
  kidsOnly = false,
): Promise<BrowseTitle[]> {
  const data = await tmdbFetch<{ results: TmdbRow[] }>(`discover/${media}`, {
    ...Object.fromEntries(new URLSearchParams(kidsOnly ? "with_genres=16|10751|10762" : params)),
    vote_count: "80",
  });
  return data.results.map((row) => toTitle(row, media));
}

/** Hides adult titles unless allowed, and limits Kids Mode to child-friendly genres. */
export function applyBrowseFilters(
  items: BrowseTitle[],
  { allowMature, kidsOnly }: { allowMature: boolean; kidsOnly: boolean },
): BrowseTitle[] {
  return filterMatureContent(
    items,
    (t) => ({ name: t.name, rating: t.rating }),
    allowMature,
  ).filter((title) => !kidsOnly || title.genreIds.some((id) => KIDS_GENRE_IDS.includes(id)));
}

/** "Drama, Romance" style line, falling back to the year and type. */
export function genreLine(title: BrowseTitle, t?: (text: string) => string): string {
  const tr = t ?? ((text: string) => text);
  return (
    (t ? genreLabels(title.genreIds, t) : title.genres).slice(0, 2).join(", ") ||
    [title.year, title.type === "tv" ? tr("Series") : tr("Movie")].filter(Boolean).join(" • ")
  );
}

/** Props for a router Link to a title's detail page. */
export function titleLinkProps(title: BrowseTitle) {
  return { to: "/title/$id/$type" as const, params: { id: String(title.id), type: title.type } };
}

/** Full image URL for a stored poster, which may be a TMDB path or already a URL. */
export function posterUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return path.startsWith("http") ? path : `https://image.tmdb.org/t/p/w500${path}`;
}
