/* STREAM+ service worker.
 *
 * Scope is deliberately small and safe:
 *  - Navigations go to the network. HTML is never cached (pages are server-rendered); if the
 *    network is unreachable we answer with the precached /offline.html instead of the browser's
 *    error page.
 *  - /assets/* (hashed build output), static files, TMDB images and Google Fonts are cached so
 *    repeat visits are fast and posters survive a flaky connection.
 *  - /api/tmdb (public catalogue data) is network-first with a cached fallback.
 *  - Everything else is left alone: other /api/* routes (auth, watchlist, history, the 18+
 *    catalogue, music, sports), non-GET requests, Range requests, audio/video and any
 *    third-party player or stream traffic.
 *
 * Bump VERSION to drop every cache on the next activation.
 */
const VERSION = "v1";
const CORE_CACHE = `stream-core-${VERSION}`;
const ASSET_CACHE = `stream-assets-${VERSION}`;
const IMAGE_CACHE = `stream-images-${VERSION}`;
const FONT_CACHE = `stream-fonts-${VERSION}`;
const DATA_CACHE = `stream-tmdb-${VERSION}`;
const ALL_CACHES = [CORE_CACHE, ASSET_CACHE, IMAGE_CACHE, FONT_CACHE, DATA_CACHE];

const OFFLINE_URL = "/offline.html";
const CORE_FILES = [OFFLINE_URL, "/icons/icon-192.png", "/site.webmanifest"];

// Oldest entries are evicted first once a cache grows past its limit.
const LIMITS = {
  [ASSET_CACHE]: 200,
  [IMAGE_CACHE]: 160,
  [DATA_CACHE]: 120,
  [FONT_CACHE]: 30,
};

// Same-origin static files that are safe to serve stale while revalidating.
const STATIC_FILE = /^\/(?:icons\/[\w.-]+|[\w.-]+\.(?:png|svg|ico|webp|jpg|webmanifest))$/;

const DATA_TIMEOUT_MS = 6000;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CORE_CACHE)
      .then((cache) =>
        cache.addAll(CORE_FILES.map((file) => new Request(file, { cache: "reload" }))),
      ),
  );
  // No skipWaiting() here: the page asks for it (SKIP_WAITING) so people are never switched to a
  // new version in the middle of watching something.
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith("stream-") && !ALL_CACHES.includes(name))
          .map((name) => caches.delete(name)),
      );
      if (self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable().catch(() => undefined);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  if (request.headers.has("range")) return;
  if (request.destination === "video" || request.destination === "audio") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return;

  if (url.origin === self.location.origin) {
    handleSameOrigin(event, request, url);
    return;
  }

  // Immutable by path, so cache-first with no revalidation.
  if (url.hostname === "image.tmdb.org") {
    event.respondWith(crossOriginCached(event, url, IMAGE_CACHE, false));
  } else if (url.hostname === "fonts.gstatic.com") {
    event.respondWith(crossOriginCached(event, url, FONT_CACHE, false));
  } else if (url.hostname === "fonts.googleapis.com") {
    event.respondWith(crossOriginCached(event, url, FONT_CACHE, true));
  }
  // Anything else (players, streams, other APIs) is not ours to touch.
});

function handleSameOrigin(event, request, url) {
  const path = url.pathname;

  if (request.mode === "navigate") {
    // Auth callbacks and other API navigations must reach the server untouched.
    if (path.startsWith("/api/")) return;
    event.respondWith(navigationResponse(event));
    return;
  }

  if (path === "/api/tmdb") {
    event.respondWith(networkFirst(event, request, DATA_CACHE, DATA_TIMEOUT_MS));
    return;
  }
  if (path.startsWith("/api/")) return;

  if (path.startsWith("/assets/")) {
    event.respondWith(cacheFirst(event, request, ASSET_CACHE));
    return;
  }
  if (STATIC_FILE.test(path)) {
    event.respondWith(staleWhileRevalidate(event, request, CORE_CACHE));
  }
}

async function navigationResponse(event) {
  try {
    const preload = await event.preloadResponse;
    if (preload) return preload;
    return await fetch(event.request);
  } catch {
    // Only a network failure lands here; a 404/500 from the server is returned as-is above.
    const cache = await caches.open(CORE_CACHE);
    return (await cache.match(OFFLINE_URL)) || Response.error();
  }
}

async function cacheFirst(event, request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request, { ignoreVary: true });
  if (hit) return hit;

  const response = await fetch(request);
  if (response.ok && response.status === 200) {
    event.waitUntil(put(cache, request, response.clone(), cacheName));
  }
  return response;
}

async function staleWhileRevalidate(event, request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request, { ignoreVary: true });

  const refresh = fetch(request).then((response) => {
    if (response.ok && response.status === 200) {
      return put(cache, request, response.clone(), cacheName).then(() => response);
    }
    return response;
  });

  if (hit) {
    event.waitUntil(refresh.catch(() => undefined));
    return hit;
  }
  return refresh;
}

async function networkFirst(event, request, cacheName, timeoutMs) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request, { ignoreVary: true });

  const network = fetch(request).then((response) => {
    if (response.ok) event.waitUntil(put(cache, request, response.clone(), cacheName));
    return response;
  });

  // Nothing saved yet: behave exactly like there is no service worker.
  if (!cached) return network;

  // Prefer fresh data, but fall back to the saved copy on failure, a bad status or a slow link.
  const fallback = network.then(
    (response) => (response.ok ? response : cached),
    () => cached,
  );
  const timeout = new Promise((resolve) => setTimeout(() => resolve(cached), timeoutMs));
  return Promise.race([fallback, timeout]);
}

// Cross-origin requests from <img> and <link> are no-cors, which gives opaque responses that
// count for a huge amount of storage quota each. Fetch them with CORS instead; if an origin does
// not allow that, stop trying for it and let the request pass through uncached.
const corsBlocked = new Set();

async function crossOriginCached(event, url, cacheName, revalidate) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(url.href, { ignoreVary: true });

  const refresh = async () => {
    const response = await fetch(url.href, { mode: "cors", credentials: "omit" });
    if (response.ok && response.status === 200) {
      await put(cache, url.href, response.clone(), cacheName);
    }
    return response;
  };

  if (hit) {
    if (revalidate) event.waitUntil(refresh().catch(() => undefined));
    return hit;
  }

  if (corsBlocked.has(url.origin)) return fetch(event.request);

  try {
    return await refresh();
  } catch {
    // Offline looks the same as "CORS refused", so only blame the origin while we are online.
    if (self.navigator.onLine !== false) corsBlocked.add(url.origin);
    return fetch(event.request);
  }
}

async function put(cache, request, response, cacheName) {
  try {
    await cache.put(request, response);
    await trim(cache, cacheName);
  } catch {
    // Quota exceeded or an uncacheable response: caching is best-effort.
  }
}

async function trim(cache, cacheName) {
  const limit = LIMITS[cacheName];
  if (!limit) return;
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - limit; i += 1) {
    await cache.delete(keys[i]);
  }
}
