import { Capacitor } from "@capacitor/core";

/* ----------------------------- Types ----------------------------- */

export type YtVideo = {
  id: string;
  title: string;
  channelId: string;
  channelTitle: string;
  thumbnail: string;
  publishedAt: string;
  views?: number | undefined;
  likes?: number | undefined;
  description?: string | undefined;
  /** Duration in seconds; 0 for live streams. */
  durationSeconds: number;
  live: boolean;
};

export type YtChannel = {
  id: string;
  title: string;
  avatar: string | null;
  subscribers?: number | undefined;
};

export type YtPage = { videos: YtVideo[]; nextPageToken: string | undefined };

export class YoutubeError extends Error {
  constructor(
    message: string,
    readonly code: "not_configured" | "quota" | "failed",
  ) {
    super(message);
  }
}

type Thumbs = Record<string, { url: string } | undefined>;
type Snippet = {
  title: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string;
  description?: string;
  liveBroadcastContent?: string;
  thumbnails?: Thumbs;
};
type VideoItem = {
  id: string;
  snippet: Snippet;
  statistics?: { viewCount?: string; likeCount?: string };
  contentDetails?: { duration?: string };
  liveStreamingDetails?: { actualStartTime?: string; actualEndTime?: string };
};
type SearchItem = { id: { videoId?: string } };
type ChannelItem = {
  id: string;
  snippet: { title: string; thumbnails?: Thumbs };
  statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean };
};

/* --------------------------- Transport --------------------------- */

const ORIGIN = (import.meta.env.VITE_SECURITY_API_ORIGIN ?? "").replace(/\/+$/, "");

/**
 * Calls the app's own /api/youtube proxy, which holds the API key. A bundled Android build has
 * no server of its own, so it reaches the deployed one through VITE_SECURITY_API_ORIGIN.
 */
async function ytFetch<T>(resource: string, params: Record<string, string | number>): Promise<T> {
  const query = new URLSearchParams({ resource });
  for (const [key, value] of Object.entries(params)) query.set(key, String(value));

  const base = Capacitor.isNativePlatform() ? ORIGIN : ORIGIN || "";
  let response: Response;
  try {
    response = await fetch(`${base}/api/youtube?${query.toString()}`);
  } catch {
    throw new YoutubeError("Videos couldn’t be loaded. Check your connection.", "failed");
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: string;
      code?: string;
    } | null;
    const code = body?.code === "quota" || body?.code === "not_configured" ? body.code : "failed";
    throw new YoutubeError(body?.error ?? "Videos couldn’t be loaded.", code);
  }
  return (await response.json()) as T;
}

/* --------------------------- Mapping ----------------------------- */

function bestThumb(thumbs?: Thumbs): string {
  return (
    thumbs?.["medium"]?.url ??
    thumbs?.["high"]?.url ??
    thumbs?.["default"]?.url ??
    thumbs?.["standard"]?.url ??
    ""
  );
}

/** ISO-8601 duration ("PT1H2M3S") to seconds. */
export function parseDuration(iso: string | undefined): number {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso ?? "");
  if (!match) return 0;
  const [, d = "0", h = "0", m = "0", s = "0"] = match;
  return Number(d) * 86_400 + Number(h) * 3600 + Number(m) * 60 + Number(s);
}

function toVideo(item: VideoItem): YtVideo {
  const live =
    item.snippet.liveBroadcastContent === "live" ||
    Boolean(item.liveStreamingDetails?.actualStartTime && !item.liveStreamingDetails.actualEndTime);
  return {
    id: item.id,
    title: item.snippet.title,
    channelId: item.snippet.channelId,
    channelTitle: item.snippet.channelTitle,
    thumbnail: bestThumb(item.snippet.thumbnails),
    publishedAt: item.snippet.publishedAt,
    views: item.statistics?.viewCount ? Number(item.statistics.viewCount) : undefined,
    likes: item.statistics?.likeCount ? Number(item.statistics.likeCount) : undefined,
    description: item.snippet.description || undefined,
    durationSeconds: live ? 0 : parseDuration(item.contentDetails?.duration),
    live,
  };
}

/** YouTube Shorts are up to 3 minutes; the Videos feed leaves them out. */
const isRegularVideo = (video: YtVideo) => video.live || video.durationSeconds > 180;

/* ---------------------------- Queries ---------------------------- */

export type YtCategory = "trending" | "music" | "gaming" | "learning" | "news" | "sports";

export const YT_CATEGORIES: {
  id: YtCategory;
  label: string;
  categoryId: string | null;
  query?: string;
}[] = [
  { id: "trending", label: "Trend", categoryId: null },
  { id: "music", label: "Music", categoryId: "10" },
  { id: "gaming", label: "Gaming", categoryId: "20" },
  { id: "learning", label: "Learning", categoryId: "27" },
  { id: "news", label: "News", categoryId: "25" },
  { id: "sports", label: "Sports", categoryId: "17" },
];

export type YtSort = "viewCount" | "date" | "relevance" | "rating";
export type YtDate = "any" | "today" | "week" | "month" | "year";

export const YT_SORTS: { id: YtSort; label: string }[] = [
  { id: "relevance", label: "Relevance" },
  { id: "date", label: "Newest" },
  { id: "viewCount", label: "Most views" },
  { id: "rating", label: "Top rated" },
];

export const YT_DATES: { id: YtDate; label: string }[] = [
  { id: "any", label: "Any time" },
  { id: "today", label: "Today" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "year", label: "This year" },
];

function publishedAfter(date: YtDate): string | null {
  const days = { any: 0, today: 1, week: 7, month: 30, year: 365 }[date];
  if (!days) return null;
  return new Date(Date.now() - days * 86_400_000).toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** Full details (views, duration, live state) for a list of video ids, in the given order. */
export async function fetchVideosById(ids: string[]): Promise<YtVideo[]> {
  const unique = [...new Set(ids)].slice(0, 50);
  if (unique.length === 0) return [];
  const data = await ytFetch<{ items?: VideoItem[] }>("videos", { id: unique.join(",") });
  const byId = new Map((data.items ?? []).map((item) => [item.id, toVideo(item)]));
  return unique.flatMap((id) => {
    const video = byId.get(id);
    return video ? [video] : [];
  });
}

/** The most popular videos right now, optionally within a category (music, gaming…). */
export async function fetchPopular(
  category: YtCategory,
  pageToken: string | undefined,
  region: string,
): Promise<YtPage> {
  const categoryId = YT_CATEGORIES.find((entry) => entry.id === category)?.categoryId;
  try {
    const data = await ytFetch<{ items?: VideoItem[]; nextPageToken?: string }>("videos", {
      chart: "mostPopular",
      maxResults: 24,
      regionCode: region,
      ...(categoryId ? { videoCategoryId: categoryId } : {}),
      ...(pageToken ? { pageToken } : {}),
    });
    return {
      videos: (data.items ?? []).map(toVideo).filter(isRegularVideo),
      nextPageToken: data.nextPageToken,
    };
  } catch (error) {
    // YouTube has no "most popular" chart for some categories in some regions (Learning, for
    // one) and answers with an error. Fall back to the most viewed recent videos in the category.
    if (categoryId && error instanceof YoutubeError && error.code === "failed") {
      return searchVideos("", {
        sort: "viewCount",
        date: "month",
        pageToken,
        region,
        kids: false,
        category,
      });
    }
    throw error;
  }
}

/** Search, then load full details for the hits (search results alone carry no view counts). */
export async function searchVideos(
  query: string,
  {
    sort,
    date,
    pageToken,
    region,
    kids,
    category,
    channelId,
  }: {
    sort: YtSort;
    date: YtDate;
    pageToken: string | undefined;
    region: string;
    kids: boolean;
    category?: YtCategory | undefined;
    /** Limits the search to one channel; the query may then be empty. */
    channelId?: string | undefined;
  },
): Promise<YtPage> {
  const after = publishedAfter(date);
  const categoryId = YT_CATEGORIES.find((entry) => entry.id === category)?.categoryId;
  const data = await ytFetch<{ items?: SearchItem[]; nextPageToken?: string }>("search", {
    ...(query.trim() ? { q: query.trim() } : {}),
    ...(channelId ? { channelId } : {}),
    ...(categoryId ? { videoCategoryId: categoryId } : {}),
    maxResults: 24,
    order: sort,
    regionCode: region,
    safeSearch: kids ? "strict" : "moderate",
    ...(after ? { publishedAfter: after } : {}),
    ...(pageToken ? { pageToken } : {}),
  });
  const ids = (data.items ?? []).flatMap((item) => (item.id.videoId ? [item.id.videoId] : []));
  return {
    videos: (await fetchVideosById(ids)).filter(isRegularVideo),
    nextPageToken: data.nextPageToken,
  };
}

/** Videos related to the one being watched, found by searching on its title. */
export async function fetchRelated(video: YtVideo, region: string): Promise<YtVideo[]> {
  const page = await searchVideos(video.title, {
    sort: "relevance",
    date: "any",
    pageToken: undefined,
    region,
    kids: false,
  });
  return page.videos.filter((entry) => entry.id !== video.id).slice(0, 12);
}

/** Channel avatars and subscriber counts. */
export async function fetchChannels(ids: string[]): Promise<Map<string, YtChannel>> {
  const unique = [...new Set(ids)].slice(0, 50);
  const result = new Map<string, YtChannel>();
  if (unique.length === 0) return result;
  const data = await ytFetch<{ items?: ChannelItem[] }>("channels", { id: unique.join(",") });
  for (const item of data.items ?? []) {
    result.set(item.id, {
      id: item.id,
      title: item.snippet.title,
      avatar: bestThumb(item.snippet.thumbnails) || null,
      subscribers:
        item.statistics?.subscriberCount && !item.statistics.hiddenSubscriberCount
          ? Number(item.statistics.subscriberCount)
          : undefined,
    });
  }
  return result;
}

/* --------------------------- Formatting -------------------------- */

/** 8200000 -> "8.2 M", 1400 -> "1.4 K". */
export function compactNumber(value: number): string {
  if (value >= 1e9) return `${(value / 1e9).toFixed(1).replace(/\.0$/, "")} B`;
  if (value >= 1e6) return `${(value / 1e6).toFixed(1).replace(/\.0$/, "")} M`;
  if (value >= 1e3) return `${(value / 1e3).toFixed(1).replace(/\.0$/, "")} K`;
  return String(value);
}

export function formatViews(views: number | undefined): string {
  return views === undefined ? "" : `${compactNumber(views)} views`;
}

/** "5 months ago". */
export function timeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  const units: [number, string][] = [
    [31_536_000, "year"],
    [2_592_000, "month"],
    [604_800, "week"],
    [86_400, "day"],
    [3600, "hour"],
    [60, "minute"],
  ];
  for (const [size, name] of units) {
    if (seconds >= size) {
      const count = Math.floor(seconds / size);
      return `${count} ${name}${count === 1 ? "" : "s"} ago`;
    }
  }
  return "Just now";
}

/** 125 -> "2:05", 3725 -> "1:02:05". */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** A region code for the viewer, used so "popular" means popular where they are. */
export function viewerRegion(): string {
  try {
    const match = /-([A-Za-z]{2})$/.exec(navigator.language);
    return match?.[1]?.toUpperCase() ?? "US";
  } catch {
    return "US";
  }
}
