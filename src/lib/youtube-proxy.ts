/**
 * Request rules for the /api/youtube proxy. Pure and dependency-free so it can be unit tested.
 *
 * The browser never sees the API key and never picks the `part`, `type` or `safeSearch` values:
 * the proxy sets those itself, per resource, and forwards only the parameters the app really
 * sends, each checked against the shape the app sends it in.
 */

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const RFC3339 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

type Rule = (value: string) => boolean;

const idList =
  (pattern: RegExp): Rule =>
  (value) => {
    const parts = value.split(",");
    return parts.length >= 1 && parts.length <= 50 && parts.every((part) => pattern.test(part));
  };

const COMMON: [string, Rule][] = [
  ["maxResults", (v) => /^\d{1,2}$/.test(v) && Number(v) >= 1 && Number(v) <= 50],
  ["pageToken", (v) => /^[A-Za-z0-9_-]{1,100}$/.test(v)],
];

type ResourceRules = {
  endpoint: string;
  /** Values the caller can't change. */
  fixed: Record<string, string>;
  params: Map<string, Rule>;
};

const RESOURCES = new Map<string, ResourceRules>([
  [
    "videos",
    {
      endpoint: "videos",
      fixed: { part: "snippet,statistics,contentDetails,liveStreamingDetails" },
      params: new Map<string, Rule>([
        ...COMMON,
        ["chart", (v) => v === "mostPopular"],
        ["id", idList(VIDEO_ID)],
        ["videoCategoryId", (v) => /^\d{1,3}$/.test(v)],
        ["regionCode", (v) => /^[A-Z]{2}$/.test(v)],
      ]),
    },
  ],
  [
    "search",
    {
      endpoint: "search",
      fixed: { part: "snippet", type: "video" },
      params: new Map<string, Rule>([
        ...COMMON,
        ["q", (v) => v.trim().length >= 1 && v.length <= 100],
        ["order", (v) => ["relevance", "date", "viewCount", "rating"].includes(v)],
        ["publishedAfter", (v) => RFC3339.test(v)],
        ["regionCode", (v) => /^[A-Z]{2}$/.test(v)],
        ["videoCategoryId", (v) => /^\d{1,3}$/.test(v)],
        ["channelId", (v) => CHANNEL_ID.test(v)],
        // "none" is deliberately not accepted.
        ["safeSearch", (v) => v === "strict" || v === "moderate"],
      ]),
    },
  ],
  [
    "channels",
    {
      endpoint: "channels",
      fixed: { part: "snippet,statistics" },
      params: new Map<string, Rule>([...COMMON, ["id", idList(CHANNEL_ID)]]),
    },
  ],
]);

export type YoutubeRequestResult = { ok: true; url: URL } | { ok: false; error: string };

export function buildYoutubeRequest(
  resource: string,
  source: URLSearchParams,
  apiKey: string,
): YoutubeRequestResult {
  const rules = RESOURCES.get(resource);
  if (!rules) return { ok: false, error: "Unsupported YouTube resource" };

  const url = new URL(`https://www.googleapis.com/youtube/v3/${rules.endpoint}`);
  for (const [key, value] of source) {
    if (key === "resource") continue;
    const isValid = rules.params.get(key);
    if (!isValid) continue; // `key`, `part`, anything unknown
    if (!isValid(value)) return { ok: false, error: `Invalid value for "${key}"` };
    url.searchParams.set(key, value);
  }

  // Set last so nothing from the caller can replace them.
  for (const [key, value] of Object.entries(rules.fixed)) url.searchParams.set(key, value);
  url.searchParams.set("key", apiKey);

  const hasSelector =
    url.searchParams.has("id") ||
    url.searchParams.has("chart") ||
    url.searchParams.has("q") ||
    url.searchParams.has("channelId");
  if (!hasSelector) return { ok: false, error: "Missing what to look up" };
  return { ok: true, url };
}
