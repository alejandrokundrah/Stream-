/**
 * Eporner API v2 contract + normalisation.
 *
 * https://github.com/eporner/API — https://www.eporner.com/api/v2/
 *
 * Deliberately free of `window` / Capacitor references so the client fetcher and
 * the /api/mature server route can share one definition of the payload shape.
 */

export const EPORNER_SEARCH_ENDPOINT = "https://www.eporner.com/api/v2/video/search/";
export const EPORNER_VIDEO_ENDPOINT = "https://www.eporner.com/api/v2/video/id/";

export const MATURE_SORTS = ["latest", "top-rated", "most-viewed", "longest"] as const;
export type MatureSort = (typeof MATURE_SORTS)[number];

export const MATURE_PERIODS = ["day", "week", "month", "all-time"] as const;
export type MaturePeriod = (typeof MATURE_PERIODS)[number];

/**
 * The provider ranks with a single `order` parameter, not a sort/period pair:
 * latest | longest | shortest | top-rated | most-popular | top-weekly |
 * top-monthly. Sending `sort`/`period` (as this client used to) is silently
 * ignored, so every chip fell back to `latest`.
 */
const PROVIDER_ORDERS = [
  "latest",
  "longest",
  "shortest",
  "top-rated",
  "most-popular",
  "top-weekly",
  "top-monthly",
] as const;
type ProviderOrder = (typeof PROVIDER_ORDERS)[number];

const ORDER_BY_SORT: Record<MatureSort, Record<MaturePeriod, ProviderOrder>> = {
  latest: { day: "latest", week: "latest", month: "latest", "all-time": "latest" },
  longest: { day: "longest", week: "longest", month: "longest", "all-time": "longest" },
  // The provider has no "top rated this week/month", so every period maps to it.
  "top-rated": { day: "top-rated", week: "top-rated", month: "top-rated", "all-time": "top-rated" },
  "most-viewed": {
    day: "most-popular",
    week: "top-weekly",
    month: "top-monthly",
    "all-time": "most-popular",
  },
};

export function resolveProviderOrder(sort: MatureSort, period: MaturePeriod): ProviderOrder {
  return ORDER_BY_SORT[sort][period];
}

/** Mobile pages stay small; the provider accepts far more. */
export const MATURE_PER_PAGE = 50;
/** The provider caps paging at 1000 pages per query. */
export const MATURE_MAX_PAGE = 1000;
/** Cards render well under 430px wide, and medium halves the payload of the
 *  15-entry `thumbs` array the provider ships with every row. */
const MATURE_THUMBSIZE = "medium";
/** Eporner ids are short opaque slugs (e.g. "TLvT2BAvnui"). */
const VIDEO_ID_PATTERN = /^[a-zA-Z0-9]{6,20}$/;
const MAX_QUERY_LENGTH = 100;

/* ------------------------------- categories --------------------------------- */

export type MatureCategory = {
  slug: string;
  label: string;
  /** Phrase sent to the provider; empty means the whole catalog. */
  query: string;
  /** The provider excludes gay content unless asked for it. */
  gay?: 1 | 2;
};

export const ALL_CATEGORY_SLUG = "all";

/** Unfiltered browse, and the fallback for an unknown slug. */
export const ALL_CATEGORY: MatureCategory = { slug: ALL_CATEGORY_SLUG, label: "All", query: "" };

/**
 * The provider exposes no category endpoint — its categories are keyword
 * phrases, so browsing by category is a search with a curated phrase. Slugs and
 * labels mirror the provider's own public category taxonomy.
 */
export const MATURE_CATEGORIES: MatureCategory[] = [
  ALL_CATEGORY,
  { slug: "teens", label: "Teens", query: "teens" },
  { slug: "milf", label: "Milf", query: "milf" },
  { slug: "big-ass", label: "Big ass", query: "big ass" },
  { slug: "big-tits", label: "Big tits", query: "big tits" },
  { slug: "anal", label: "Anal", query: "anal" },
  { slug: "pov", label: "POV", query: "pov" },
  { slug: "threesome", label: "Threesome", query: "threesome" },
  { slug: "amateur", label: "Amateur", query: "amateur" },
  { slug: "asian", label: "Asian", query: "asian" },
  { slug: "japanese", label: "Japanese", query: "japanese" },
  { slug: "latina", label: "Latina", query: "latina" },
  { slug: "ebony", label: "Ebony", query: "ebony" },
  { slug: "lesbian", label: "Lesbian", query: "lesbian" },
  { slug: "interracial", label: "Interracial", query: "interracial" },
  { slug: "redhead", label: "Redhead", query: "redhead" },
  { slug: "mature", label: "Mature", query: "mature" },
  { slug: "hardcore", label: "Hardcore", query: "hardcore" },
  { slug: "group-sex", label: "Group sex", query: "group sex" },
  { slug: "orgy", label: "Orgy", query: "orgy" },
  { slug: "footjob", label: "Footjob", query: "footjob" },
  { slug: "homemade", label: "Homemade", query: "homemade" },
  { slug: "hentai", label: "Hentai", query: "hentai" },
  { slug: "vr-porn", label: "VR", query: "vr" },
  { slug: "swingers", label: "Swingers", query: "swingers" },
  { slug: "big-dick", label: "Big dick", query: "big dick" },
  { slug: "indian", label: "Indian", query: "indian" },
  { slug: "4k-porn", label: "4K", query: "4k" },
  // `gay=2` is "only gay content", which is what this category means. `gay=1`
  // would only add gay results to the mixed catalog.
  { slug: "gay", label: "Gay", query: "", gay: 2 },
];

export function resolveCategory(slug: string | null | undefined): MatureCategory {
  return MATURE_CATEGORIES.find((category) => category.slug === slug) ?? ALL_CATEGORY;
}

export type MatureVideo = {
  id: string;
  title: string;
  thumbnail: string;
  thumbnailWidth: number;
  thumbnailHeight: number;
  /** Vertical artwork needs a taller card slot. */
  portrait: boolean;
  duration: string;
  durationSeconds: number;
  views: number;
  rating: number;
  addedAt: string;
  keywords: string[];
  embedUrl: string;
  watchUrl: string;
};

export type MatureSearchPage = {
  videos: MatureVideo[];
  page: number;
  totalPages: number;
  totalCount: number;
};

export type MatureBrowseParams = {
  query?: string;
  category?: string;
  sort?: MatureSort;
  period?: MaturePeriod | null;
};

/* ----------------------------- request parsing ----------------------------- */

export type MatureRequest =
  | {
      method: "search";
      query: string;
      category: string;
      page: number;
      sort: MatureSort;
      period: MaturePeriod;
    }
  | { method: "id"; id: string };

export type MatureRequestError = { error: string };

/**
 * Validates an incoming /api/mature query string. The provider is proxied
 * rather than called directly, so every parameter is allow-listed here instead
 * of being forwarded verbatim.
 */
export function parseMatureRequest(url: URL): MatureRequest | MatureRequestError {
  const method = url.searchParams.get("method") ?? "search";

  if (method === "id") {
    const id = url.searchParams.get("id")?.trim() ?? "";
    if (!VIDEO_ID_PATTERN.test(id)) return { error: "Invalid video id" };
    return { method: "id", id };
  }

  if (method !== "search") return { error: "Unsupported mature resource" };

  const rawQuery = sanitizeQuery(url.searchParams.get("query") ?? "");
  if (rawQuery.length > MAX_QUERY_LENGTH) return { error: "Search query is too long" };

  const category = resolveCategory(url.searchParams.get("category")).slug;
  // A category is itself a query, so an empty search box must not blank out the
  // category browse — fall back to the category phrase.
  const query = rawQuery.length > 0 ? rawQuery : resolveCategory(category).query;

  const page = clampPage(url.searchParams.get("page"));
  const sortParam = url.searchParams.get("sort") ?? "latest";
  const sort = (MATURE_SORTS as readonly string[]).includes(sortParam)
    ? (sortParam as MatureSort)
    : "latest";

  // `period` only ranks top-rated / most-viewed / longest; the provider ignores it otherwise.
  const periodParam = url.searchParams.get("period") ?? "week";
  const period = (MATURE_PERIODS as readonly string[]).includes(periodParam)
    ? (periodParam as MaturePeriod)
    : "week";

  return { method: "search", query, category, page, sort, period };
}

export function buildMatureProviderUrl(request: MatureRequest): string {
  if (request.method === "id") {
    const url = new URL(EPORNER_VIDEO_ENDPOINT);
    url.searchParams.set("id", request.id);
    url.searchParams.set("format", "json");
    return url.toString();
  }

  const category = resolveCategory(request.category);
  const query = request.query || category.query;

  const url = new URL(EPORNER_SEARCH_ENDPOINT);
  url.searchParams.set("page", String(request.page));
  url.searchParams.set("per_page", String(MATURE_PER_PAGE));
  url.searchParams.set("order", resolveProviderOrder(request.sort, request.period));
  url.searchParams.set("thumbsize", MATURE_THUMBSIZE);
  url.searchParams.set("format", "json");
  if (query) url.searchParams.set("query", query);

  // Default is 0 (excluded); only the gay category opts in.
  if (category.gay) url.searchParams.set("gay", String(category.gay));

  return url.toString();
}

/* ------------------------------ normalisation ------------------------------ */

type RawThumb = { width?: unknown; height?: unknown; src?: unknown };
type RawVideo = {
  id?: unknown;
  title?: unknown;
  keywords?: unknown;
  views?: unknown;
  rate?: unknown;
  url?: unknown;
  added?: unknown;
  length_sec?: unknown;
  length_min?: unknown;
  embed?: unknown;
  default_thumb?: unknown;
  thumbs?: unknown;
};

type RawSearch = {
  videos?: unknown;
  page?: unknown;
  total_pages?: unknown;
  total_count?: unknown;
};

export function sanitizeQuery(value: string): string {
  return value
    .replace(/\p{Cc}/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function clampPage(value: string | number | null | undefined): number {
  const parsed = typeof value === "number" ? value : Number.parseInt(value ?? "", 10);
  if (!Number.isFinite(parsed)) return 1;
  return Math.min(Math.max(Math.trunc(parsed), 1), MATURE_MAX_PAGE);
}

function readString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  // Provider sends "1.2M" / "4.50" style values as strings.
  const parsed = Number.parseFloat(value.replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "—";
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${minutes}:${pad(secs)}`;
}

function resolveThumb(video: RawVideo): { src: string; width: number; height: number } {
  const gallery = Array.isArray(video.thumbs) ? (video.thumbs as unknown[]) : [];
  const candidates = [video.default_thumb, ...gallery];

  let fallback: { src: string; width: number; height: number } | null = null;
  for (const candidate of candidates) {
    if (typeof candidate !== "object" || candidate === null) continue;
    const row = candidate as RawThumb;
    const src = readString(row.src);
    if (!src) continue;
    const width = readNumber(row.width) ?? 0;
    const height = readNumber(row.height) ?? 0;
    // Prefer the provider's default frame, but only once we know its shape.
    if (width > 0 && height > 0) return { src, width, height };
    fallback ??= { src, width, height };
  }
  return fallback ?? { src: "", width: 0, height: 0 };
}

export function normalizeMatureVideo(payload: unknown): MatureVideo | null {
  if (typeof payload !== "object" || payload === null) return null;
  const row = payload as RawVideo;

  const id = readString(row.id);
  if (!id || !VIDEO_ID_PATTERN.test(id)) return null;

  const title = readString(row.title) ?? "Untitled";
  const thumb = resolveThumb(row);
  const durationSeconds = readNumber(row.length_sec) ?? 0;

  const keywords = [
    ...new Set(
      (readString(row.keywords) ?? "")
        .split(",")
        .map((keyword) => sanitizeQuery(keyword))
        .filter((keyword) => keyword.length > 0 && keyword.length < 40),
    ),
  ].slice(0, 24);

  return {
    id,
    title,
    thumbnail: thumb.src,
    thumbnailWidth: thumb.width,
    thumbnailHeight: thumb.height,
    portrait: thumb.height > thumb.width,
    duration: readString(row.length_min) ?? formatDuration(durationSeconds),
    durationSeconds,
    views: readNumber(row.views) ?? 0,
    rating: readNumber(row.rate) ?? 0,
    addedAt: readString(row.added) ?? "",
    keywords,
    embedUrl: readString(row.embed) ?? `https://www.eporner.com/embed/${id}/`,
    watchUrl: readString(row.url) ?? `https://www.eporner.com/hd-porn/${id}/`,
  };
}

export function normalizeMatureSearch(payload: unknown, requestedPage: number): MatureSearchPage {
  const row = (typeof payload === "object" && payload !== null ? payload : {}) as RawSearch;
  const rows = Array.isArray(row.videos) ? (row.videos as unknown[]) : [];

  return {
    videos: rows.flatMap((entry) => {
      const video = normalizeMatureVideo(entry);
      return video ? [video] : [];
    }),
    page: readNumber(row.page) ?? requestedPage,
    totalPages: readNumber(row.total_pages) ?? requestedPage,
    totalCount: readNumber(row.total_count) ?? 0,
  };
}

export function formatCount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(Math.round(value));
}

export function formatAddedAt(value: string): string {
  if (!value) return "";
  const parsed = new Date(value.replace(" ", "T"));
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
