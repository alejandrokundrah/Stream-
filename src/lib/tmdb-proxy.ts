/**
 * Query-string rules for the /api/tmdb proxy. Pure and dependency-free so it can be unit tested.
 *
 * The proxy used to copy every caller-supplied parameter onto the TMDB request, after setting
 * `include_adult=false`, so a caller could simply send `include_adult=true` (or `language`, or
 * their own `api_key`) and override it. Now only the parameters the app really sends are
 * forwarded, each value must look the way the app sends it, and the proxy's own values are set
 * last so nothing from the caller can replace them.
 */

const GENRES = /^\d{1,6}(?:[,|]\d{1,6}){0,9}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const APPEND_TO_RESPONSE = new Set(["credits", "recommendations", "similar", "videos", "images"]);

/** Every parameter name the app sends, and what a valid value looks like. */
const PARAM_RULES = new Map<string, (value: string) => boolean>([
  ["query", (v) => v.trim().length >= 1 && v.length <= 100],
  ["page", (v) => /^\d{1,3}$/.test(v) && Number(v) >= 1 && Number(v) <= 500],
  ["sort_by", (v) => /^[a-z_]{1,40}\.(?:asc|desc)$/.test(v)],
  ["with_genres", (v) => GENRES.test(v)],
  ["with_original_language", (v) => /^[a-z]{2,3}$/.test(v)],
  ["vote_count", (v) => /^\d{1,6}$/.test(v)],
  ["vote_count.gte", (v) => /^\d{1,6}$/.test(v)],
  ["primary_release_date.gte", (v) => DATE.test(v)],
  ["primary_release_date.lte", (v) => DATE.test(v)],
  ["first_air_date.gte", (v) => DATE.test(v)],
  ["first_air_date.lte", (v) => DATE.test(v)],
  ["include_video", (v) => v === "true" || v === "false"],
  ["append_to_response", (v) => v.split(",").every((part) => APPEND_TO_RESPONSE.has(part))],
]);

export type TmdbParamsResult = { ok: true; params: URLSearchParams } | { ok: false; error: string };

export function buildTmdbParams(source: URLSearchParams, apiKey: string): TmdbParamsResult {
  // Set first, and never present in PARAM_RULES, so a caller cannot change them.
  const params = new URLSearchParams({
    api_key: apiKey,
    language: "en-US",
    include_adult: "false",
  });

  for (const [key, value] of source) {
    const isValid = PARAM_RULES.get(key);
    if (!isValid) continue; // `resource`, `api_key`, `include_adult`, anything unknown
    if (!isValid(value)) return { ok: false, error: `Invalid value for "${key}"` };
    params.set(key, value);
  }

  return { ok: true, params };
}
