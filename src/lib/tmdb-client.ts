import { Capacitor } from "@capacitor/core";

export async function tmdbFetch<T>(
  resource: string,
  params: Record<string, string | number> = {},
): Promise<T> {
  const apiKey =
    import.meta.env.VITE_TMDB_API_KEY ||
    (typeof process !== "undefined" ? process.env?.VITE_TMDB_API_KEY : "") ||
    "c41190049b0e2e1e3433b7b44f9c3fdf";

  const directUrl = new URL(`https://api.themoviedb.org/3/${resource}`);
  directUrl.searchParams.set("api_key", apiKey);
  directUrl.searchParams.set("language", "en-US");
  directUrl.searchParams.set("include_adult", "false");
  Object.entries(params).forEach(([key, value]) =>
    directUrl.searchParams.set(key, String(value)),
  );

  const isServer = typeof window === "undefined";
  const isBundledApp = !isServer && Capacitor.isNativePlatform();

  // On the server (SSR) or native Capacitor, call TMDB directly with absolute URL
  if (isServer || isBundledApp) {
    const response = await fetch(directUrl.toString());
    if (!response.ok) throw new Error(`TMDB request failed: ${response.status}`);
    return response.json() as Promise<T>;
  }

  // In the browser, try the local proxy first with direct TMDB as fallback
  const query = new URLSearchParams({
    resource,
    ...Object.fromEntries(Object.entries(params).map(([key, value]) => [key, String(value)])),
  });

  try {
    const response = await fetch(`/api/tmdb?${query.toString()}`);
    if (response.ok) {
      return (await response.json()) as T;
    }
  } catch {
    // Proxy fetch failed; continue to direct fallback
  }

  const fallbackResponse = await fetch(directUrl.toString());
  if (!fallbackResponse.ok) throw new Error(`TMDB request failed: ${fallbackResponse.status}`);
  return fallbackResponse.json() as Promise<T>;
}
