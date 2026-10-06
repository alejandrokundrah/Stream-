import { Capacitor } from "@capacitor/core";
import {
  buildMatureProviderUrl,
  clampPage,
  normalizeMatureSearch,
  resolveCategory,
  sanitizeQuery,
  type MatureBrowseParams,
  type MaturePeriod,
  type MatureSearchPage,
  type MatureSort,
} from "./eporner";

/**
 * Eporner fetcher for the 18+ section.
 *
 * Mirrors tmdb-client: the browser goes through the local /api/mature proxy so
 * the provider is never called from page code, while SSR and the Capacitor
 * bundle (which have no local proxy) hit the provider directly.
 *
 * Both paths build their URL from `buildMatureProviderUrl`, so the proxy and
 * the bundled app cannot drift apart on parameter names.
 *
 * Nothing here is reachable until the page has cleared the 18+ PIN gate — the
 * page keeps its query disabled until the PIN exists and has been verified.
 */

function buildSearchUrl(page: number, params: MatureBrowseParams): { url: string; page: number } {
  const safePage = clampPage(page);
  const sort: MatureSort = params.sort ?? "latest";
  const period: MaturePeriod = params.period ?? "week";
  const category = resolveCategory(params.category).slug;

  const url = buildMatureProviderUrl({
    method: "search",
    // A category is a query, so an empty box must not blank out the browse.
    query: sanitizeQuery(params.query ?? "") || resolveCategory(category).query,
    category,
    page: safePage,
    sort,
    period,
  });

  return { url, page: safePage };
}

export async function fetchMatureVideos(
  page: number,
  params: MatureBrowseParams = {},
): Promise<MatureSearchPage> {
  const { url, page: safePage } = buildSearchUrl(page, params);

  const isServer = typeof window === "undefined";
  const isBundledApp = !isServer && Capacitor.isNativePlatform();

  if (isServer || isBundledApp) {
    const response = await fetch(url, { headers: { accept: "application/json" } });
    if (!response.ok) throw new Error(`Mature provider request failed: ${response.status}`);
    return normalizeMatureSearch(await response.json(), safePage);
  }

  const proxy = new URLSearchParams({
    method: "search",
    page: String(safePage),
    query: params.query?.trim() ?? "",
    category: params.category ?? "",
    sort: params.sort ?? "latest",
    period: params.period ?? "week",
  });

  try {
    const response = await fetch(`/api/mature?${proxy.toString()}`);
    if (response.ok) return normalizeMatureSearch(await response.json(), safePage);
  } catch {
    // No local proxy (static hosting) — fall through to the provider.
  }

  const direct = await fetch(url, { headers: { accept: "application/json" } });
  if (!direct.ok) throw new Error(`Mature provider request failed: ${direct.status}`);
  return normalizeMatureSearch(await direct.json(), safePage);
}
