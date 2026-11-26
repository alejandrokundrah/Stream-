import { tmdbFetch } from "./tmdb-client";
import {
  applyBrowseFilters,
  titlesFromRows,
  type BrowseTitle,
  type TmdbRow,
} from "./tmdb-browse";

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

const KIDS_GENRES = "16|10751|10762";

type Filters = { allowMature: boolean; kidsOnly: boolean };

export async function fetchKidsNetwork(rail: KidsNetworkRail): Promise<BrowseTitle[]> {
  const data = await tmdbFetch<{ results: TmdbRow[] }>(`discover/${rail.media}`, {
    sort_by: "popularity.desc",
    [rail.media === "tv" ? "with_networks" : "with_companies"]: rail.filter,
  });
  return titlesFromRows(data.results, rail.media);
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

/** Kids Top Searches: same source as the Top Searches page for Kids profiles. */
export async function fetchKidsTopSearches(filters: Filters): Promise<BrowseTitle[]> {
  const data = await tmdbFetch<{ results: TmdbRow[] }>("discover/movie", {
    with_genres: KIDS_GENRES,
    vote_count: "80",
  });
  return applyBrowseFilters(titlesFromRows(data.results, "movie"), filters).slice(0, 20);
}
