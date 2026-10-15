import { tmdbFetch } from "./tmdb-client";
import { filterMatureContent, type LibraryEntry } from "./library-supabase";
import { KIDS_GENRE_IDS } from "./tmdb-browse";

export type NotificationKind = "season-live" | "season-soon" | "new-arrival" | "coming-soon";

/** One entry in the Notifications list. */
export type SmartNotification = {
  /** Stable across refreshes, so "read" survives reloads. */
  id: string;
  kind: NotificationKind;
  heading: string;
  body: string;
  /** "25 Sep" for things that already happened, "Arrives 25 Oct" for upcoming ones. */
  dateLabel: string;
  /** yyyy-mm-dd used for ordering. */
  date: string;
  mediaId: number;
  mediaType: "movie" | "tv";
  image: string | null;
  name: string;
  overview: string;
  genreIds: number[];
  rating?: string | undefined;
};

type ListRow = {
  id: number;
  title?: string;
  name?: string;
  overview?: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  genre_ids?: number[];
};

type TvDetail = {
  id: number;
  name: string;
  overview?: string;
  poster_path: string | null;
  backdrop_path: string | null;
  vote_average?: number;
  genres?: { id: number }[];
  seasons?: { season_number: number; air_date: string | null; episode_count: number }[];
};

const DAY = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A new season counts as "available" for this many days after it starts. */
const SEASON_FRESH_DAYS = 45;
/** Titles released in this many days count as new arrivals. */
const ARRIVAL_DAYS = 30;
/** Upcoming titles are shown when they arrive within this many days. */
const UPCOMING_DAYS = 90;
const MAX_WATCHED_SHOWS = 10;
const MAX_ARRIVALS = 8;
const MAX_UPCOMING = 6;

const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

/** "25 Sep", the way the list shows dates. */
function shortDate(iso: string): string {
  const [, month, day] = iso.split("-");
  const monthName = MONTHS[Number(month) - 1];
  return monthName && day ? `${Number(day)} ${monthName}` : iso;
}

function artwork(backdrop: string | null, poster: string | null): string | null {
  if (backdrop) return `https://image.tmdb.org/t/p/w500${backdrop}`;
  if (poster) return `https://image.tmdb.org/t/p/w342${poster}`;
  return null;
}

async function discover(
  media: "movie" | "tv",
  params: Record<string, string | number>,
): Promise<ListRow[]> {
  try {
    const data = await tmdbFetch<{ results: ListRow[] }>(`discover/${media}`, {
      sort_by: "popularity.desc",
      ...params,
    });
    return data.results.filter((row) => row.backdrop_path || row.poster_path);
  } catch {
    // One list failing shouldn't empty the whole notification centre.
    return [];
  }
}

function fromRow(
  row: ListRow,
  type: "movie" | "tv",
  kind: "new-arrival" | "coming-soon",
): SmartNotification | null {
  const date = (type === "movie" ? row.release_date : row.first_air_date) ?? "";
  if (!date) return null;
  const upcoming = kind === "coming-soon";
  const name = row.title ?? row.name ?? "Untitled";
  return {
    id: `${kind}:${type}:${row.id}`,
    kind,
    heading: upcoming ? "Coming soon" : "New arrival",
    body: name,
    dateLabel: upcoming ? `Arrives ${shortDate(date)}` : shortDate(date),
    date,
    mediaId: row.id,
    mediaType: type,
    image: artwork(row.backdrop_path, row.poster_path),
    name,
    overview: row.overview ?? "",
    genreIds: row.genre_ids ?? [],
    rating: row.vote_average && row.vote_average > 0 ? row.vote_average.toFixed(1) : undefined,
  };
}

/** Season premieres for shows the person has watched. */
async function seasonNotifications(
  history: LibraryEntry[],
  today: number,
): Promise<SmartNotification[]> {
  const shows = [
    ...new Map(
      history.filter((entry) => entry.mediaType === "tv").map((entry) => [entry.mediaId, entry]),
    ).values(),
  ].slice(0, MAX_WATCHED_SHOWS);

  const details = await Promise.all(
    shows.map((show) => tmdbFetch<TvDetail>(`tv/${show.mediaId}`).catch(() => null)),
  );

  const todayIso = isoDay(today);
  const freshFrom = isoDay(today - SEASON_FRESH_DAYS * DAY);
  const results: SmartNotification[] = [];

  for (const detail of details) {
    if (!detail?.seasons) continue;
    // Season 1 is the show's debut, not a "new season"; season 0 is specials.
    const candidates = detail.seasons.filter(
      (season) => season.season_number >= 2 && season.air_date,
    );

    const live = candidates
      .filter((season) => season.air_date! <= todayIso && season.air_date! >= freshFrom)
      .sort((a, b) => b.season_number - a.season_number)[0];
    const soon = candidates
      .filter((season) => season.air_date! > todayIso)
      .sort((a, b) => a.season_number - b.season_number)[0];

    const base = {
      mediaId: detail.id,
      mediaType: "tv" as const,
      image: artwork(detail.backdrop_path, detail.poster_path),
      name: detail.name,
      overview: detail.overview ?? "",
      genreIds: (detail.genres ?? []).map((genre) => genre.id),
      rating:
        detail.vote_average && detail.vote_average > 0 ? detail.vote_average.toFixed(1) : undefined,
    };

    if (live?.air_date) {
      results.push({
        ...base,
        id: `season-live:tv:${detail.id}:s${live.season_number}`,
        kind: "season-live",
        heading: "New season available",
        body: `${detail.name} • Season ${live.season_number}`,
        dateLabel: shortDate(live.air_date),
        date: live.air_date,
      });
    }
    if (soon?.air_date) {
      results.push({
        ...base,
        id: `season-soon:tv:${detail.id}:s${soon.season_number}`,
        kind: "season-soon",
        heading: "New season coming soon",
        body: `${detail.name} • Season ${soon.season_number}`,
        dateLabel: `Arrives ${shortDate(soon.air_date)}`,
        date: soon.air_date,
      });
    }
  }
  return results;
}

const KIND_ORDER: Record<NotificationKind, number> = {
  "season-live": 0,
  "season-soon": 1,
  "new-arrival": 2,
  "coming-soon": 3,
};

/**
 * Builds the notification list from TMDB:
 *  - a new season of a show the person has watched (out now, or on its way),
 *  - new arrivals: movies and shows released in the last month,
 *  - coming soon: movies and shows arriving in the next three months.
 */
export async function fetchNotifications({
  history,
  kidsOnly,
  allowMature,
  includeReleases,
  includeSeasons,
}: {
  history: LibraryEntry[];
  kidsOnly: boolean;
  allowMature: boolean;
  includeReleases: boolean;
  includeSeasons: boolean;
}): Promise<SmartNotification[]> {
  const today = Date.now();
  const todayIso = isoDay(today);
  const tomorrowIso = isoDay(today + DAY);
  const recentIso = isoDay(today - ARRIVAL_DAYS * DAY);
  const horizonIso = isoDay(today + UPCOMING_DAYS * DAY);
  const kids = kidsOnly ? { with_genres: KIDS_GENRE_IDS.join("|") } : {};

  const [seasons, newMovies, newShows, upcomingMovies, upcomingShows] = await Promise.all([
    includeSeasons ? seasonNotifications(history, today) : Promise.resolve([]),
    includeReleases
      ? discover("movie", {
          ...kids,
          "primary_release_date.gte": recentIso,
          "primary_release_date.lte": todayIso,
          "vote_count.gte": 5,
        })
      : Promise.resolve([]),
    includeReleases
      ? discover("tv", { ...kids, "first_air_date.gte": recentIso, "first_air_date.lte": todayIso })
      : Promise.resolve([]),
    includeReleases
      ? discover("movie", {
          ...kids,
          "primary_release_date.gte": tomorrowIso,
          "primary_release_date.lte": horizonIso,
        })
      : Promise.resolve([]),
    includeReleases
      ? discover("tv", {
          ...kids,
          "first_air_date.gte": tomorrowIso,
          "first_air_date.lte": horizonIso,
        })
      : Promise.resolve([]),
  ]);

  const pick = (
    rows: ListRow[],
    type: "movie" | "tv",
    kind: "new-arrival" | "coming-soon",
  ): SmartNotification[] =>
    rows.flatMap((row) => {
      const item = fromRow(row, type, kind);
      return item ? [item] : [];
    });

  const arrivals = [
    ...pick(newMovies, "movie", "new-arrival"),
    ...pick(newShows, "tv", "new-arrival"),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MAX_ARRIVALS);
  const upcoming = [
    ...pick(upcomingMovies, "movie", "coming-soon"),
    ...pick(upcomingShows, "tv", "coming-soon"),
  ]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, MAX_UPCOMING);

  const all = [...seasons, ...arrivals, ...upcoming].filter(
    (item) =>
      !kidsOnly ||
      item.kind.startsWith("season") ||
      item.genreIds.some((id) => KIDS_GENRE_IDS.includes(id)),
  );

  const visible = filterMatureContent(
    all,
    (item) => ({
      name: item.name,
      overview: item.overview,
      rating: item.rating,
    }),
    allowMature,
  );

  // A watched show can also be new or upcoming; its season entry already covers that, so the
  // plain "new arrival" / "coming soon" copy is dropped. Season entries are never merged.
  const isSeason = (item: SmartNotification) => item.kind.startsWith("season");
  const titleKey = (item: SmartNotification) => `${item.mediaType}:${item.mediaId}`;
  const seasonTitles = new Set(visible.filter(isSeason).map(titleKey));
  const seen = new Set<string>();
  return visible
    .filter((item) => {
      if (isSeason(item)) return true;
      const key = titleKey(item);
      if (seasonTitles.has(key) || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => {
      const byKind = KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
      if (byKind !== 0) return byKind;
      return a.kind === "season-soon" || a.kind === "coming-soon"
        ? a.date.localeCompare(b.date)
        : b.date.localeCompare(a.date);
    });
}
