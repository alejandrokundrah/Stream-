import { tmdbFetch } from "./tmdb-client";
import { applyBrowseFilters, titlesFromRows, type BrowseTitle, type TmdbRow } from "./tmdb-browse";

/**
 * Rails for the Kids profile Home: studios and channels children know. The ids are TMDB network
 * (TV) and company (movie) ids; every result still goes through the Kids genre filter.
 */
export type KidsNetworkRail = {
  key: string;
  label: string;
  media: "tv" | "movie";
  /** TMDB `with_networks` (TV) or `with_companies` (movies); "|" means "any of". */
  filter: string;
};

export const KIDS_NETWORK_RAILS: KidsNetworkRail[] = [
  { key: "disney", label: "Disney", media: "tv", filter: "54|44|281|2739" },
  { key: "nickelodeon", label: "Nickelodeon", media: "tv", filter: "13|35" },
  { key: "cartoon-network", label: "Cartoon Network", media: "tv", filter: "56" },
  { key: "pixar", label: "Pixar", media: "movie", filter: "3" },
  { key: "dreamworks", label: "DreamWorks Animation", media: "movie", filter: "521" },
  { key: "disney-movies", label: "Disney Movies", media: "movie", filter: "2" },
];

/** Streaming services and studios for adult profiles (TMDB network and company ids). */
export const ADULT_NETWORK_RAILS: KidsNetworkRail[] = [
  { key: "netflix", label: "Netflix", media: "tv", filter: "213" },
  { key: "prime", label: "Amazon Prime", media: "tv", filter: "1024" },
  { key: "disney-plus", label: "Disney+", media: "tv", filter: "2739" },
  { key: "hbo-max", label: "HBO Max", media: "tv", filter: "49|3186" },
  { key: "hulu", label: "Hulu", media: "tv", filter: "453" },
  { key: "apple-tv", label: "Apple TV+", media: "tv", filter: "2552" },
  { key: "starz", label: "Starz", media: "tv", filter: "318" },
  { key: "peacock", label: "Peacock", media: "tv", filter: "3353" },
  { key: "amc-plus", label: "AMC+", media: "tv", filter: "4661|174" },
  { key: "marvel", label: "Marvel Studios", media: "movie", filter: "420" },
  { key: "blumhouse", label: "Blumhouse", media: "movie", filter: "3172" },
  { key: "warner-bros", label: "Warner Bros.", media: "movie", filter: "174|17" },
  { key: "new-line-cinema", label: "New Line Cinema", media: "movie", filter: "12" },
  { key: "paramount", label: "Paramount", media: "movie", filter: "4" },
  { key: "lionsgate", label: "Lionsgate", media: "movie", filter: "1632" },
  { key: "legendary", label: "Legendary", media: "movie", filter: "923" },
  { key: "universal", label: "Universal Pictures", media: "movie", filter: "33" },
  { key: "twentieth-century", label: "20th Century Studios", media: "movie", filter: "25|127928" },
  { key: "a24", label: "A24", media: "movie", filter: "41077" },
  { key: "mgm", label: "MGM", media: "movie", filter: "21" },
  { key: "focus-features", label: "Focus Features", media: "movie", filter: "10146" },
  { key: "lucasfilm", label: "Lucasfilm", media: "movie", filter: "1" },
  { key: "dc-studios", label: "DC", media: "movie", filter: "9993|128064" },
  { key: "sony-pictures", label: "Sony Pictures", media: "movie", filter: "34|5" },
];

const KIDS_GENRES = "16|10751|10762";

type Filters = { allowMature: boolean; kidsOnly: boolean };

export async function fetchKidsNetwork(rail: KidsNetworkRail): Promise<BrowseTitle[]> {
  const data = await tmdbFetch<{ results: TmdbRow[] }>(`discover/${rail.media}`, {
    sort_by: "popularity.desc",
    [rail.media === "tv" ? "with_networks" : "with_companies"]: rail.filter,
  });
  return titlesFromRows(data.results, rail.media);
}

export const ALL_NETWORK_RAILS: KidsNetworkRail[] = [...KIDS_NETWORK_RAILS, ...ADULT_NETWORK_RAILS];

export function findNetworkRail(key: string | undefined): KidsNetworkRail | undefined {
  return ALL_NETWORK_RAILS.find((rail) => rail.key === key);
}

/** One page of a rail's full list, for its See All screen. */
export async function fetchNetworkPage(
  rail: KidsNetworkRail,
  page: number,
): Promise<{ titles: BrowseTitle[]; page: number; totalPages: number }> {
  const data = await tmdbFetch<{ results: TmdbRow[]; page: number; total_pages: number }>(
    `discover/${rail.media}`,
    {
      sort_by: "popularity.desc",
      [rail.media === "tv" ? "with_networks" : "with_companies"]: rail.filter,
      page,
    },
  );
  return {
    titles: titlesFromRows(data.results, rail.media),
    page: data.page,
    totalPages: Math.min(data.total_pages, 500),
  };
}

async function fetchKidsPopular(media: "tv" | "movie"): Promise<BrowseTitle[]> {
  const data = await tmdbFetch<{ results: TmdbRow[] }>(`discover/${media}`, {
    sort_by: "popularity.desc",
    with_genres: KIDS_GENRES,
    vote_count: "80",
  });
  return titlesFromRows(data.results, media);
}

/** Kids Top 10: the most popular children's series and films, alternating so both appear. */
export async function fetchKidsTopTen(filters: Filters): Promise<BrowseTitle[]> {
  const [shows, movies] = await Promise.all([fetchKidsPopular("tv"), fetchKidsPopular("movie")]);
  const tv = applyBrowseFilters(shows, filters);
  const film = applyBrowseFilters(movies, filters);
  const merged: BrowseTitle[] = [];
  for (let i = 0; merged.length < 10 && (i < tv.length || i < film.length); i++) {
    const a = tv[i];
    const b = film[i];
    if (a) merged.push(a);
    if (b && merged.length < 10) merged.push(b);
  }
  return merged;
}

/** Adult Top 10: this week's most trending titles. */
export async function fetchTrendingTopTen(filters: Filters): Promise<BrowseTitle[]> {
  const data = await tmdbFetch<{ results: TmdbRow[] }>("trending/all/week");
  const rows = data.results.filter(
    (row) => row.poster_path && (row.media_type === "movie" || row.media_type === "tv"),
  );
  const titles = rows.flatMap((row) =>
    titlesFromRows([row], row.media_type === "tv" ? "tv" : "movie"),
  );
  return applyBrowseFilters(titles, filters).slice(0, 10);
}

/** Adult Top Searches: the same trending list the Top Searches page uses. */
export async function fetchTrendingTopSearches(filters: Filters): Promise<BrowseTitle[]> {
  const data = await tmdbFetch<{ results: TmdbRow[] }>("trending/all/week");
  const titles = data.results.flatMap((row) =>
    row.media_type === "movie" || row.media_type === "tv"
      ? titlesFromRows([row], row.media_type)
      : [],
  );
  return applyBrowseFilters(titles, filters)
    .filter((title) => title.backdrop ?? title.poster)
    .slice(0, 20);
}

/** Kids Top Searches: same source as the Top Searches page for Kids profiles. */
export async function fetchKidsTopSearches(filters: Filters): Promise<BrowseTitle[]> {
  const data = await tmdbFetch<{ results: TmdbRow[] }>("discover/movie", {
    with_genres: KIDS_GENRES,
    vote_count: "80",
  });
  return applyBrowseFilters(titlesFromRows(data.results, "movie"), filters).slice(0, 20);
}
