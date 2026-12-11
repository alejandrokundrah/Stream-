import { createFileRoute } from "@tanstack/react-router";

/**
 * The app's repository is private, so its release files can't be linked to directly. This route
 * reads the releases with a server-side token (GITHUB_TOKEN, set in the site's environment) and
 * sends the visitor to a short-lived download address, so the file itself never passes through
 * this server and the token never reaches the browser.
 *
 *   /api/download?p=android | windows-installer | windows-portable   -> redirects to the file
 *   /api/download?info=1                                               -> sizes and dates (JSON)
 */
const REPO = process.env["GITHUB_REPO"] ?? "alejandrokundrah/Stream-";

const FILES = {
  android: { tag: "android-latest", match: /\.apk$/i, name: "STREAM-Plus.apk" },
  "windows-installer": { tag: "windows-latest", match: /Setup-.*\.exe$/i, name: "STREAM-Plus-Setup.exe" },
  "windows-portable": { tag: "windows-latest", match: /Portable-.*\.exe$/i, name: "STREAM-Plus-Portable.exe" },
} as const;
type FileKey = keyof typeof FILES;

type Asset = { id: number; name: string; size: number; updated_at: string };
type Release = { published_at: string | null; body: string | null; assets: Asset[] };

function github(path: string, accept = "application/vnd.github+json", init: RequestInit = {}) {
  const token = process.env["GITHUB_TOKEN"];
  return fetch(`https://api.github.com/repos/${REPO}/${path}`, {
    ...init,
    headers: {
      Accept: accept,
      "User-Agent": "stream-plus-download-page",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
}

async function release(tag: string): Promise<Release | null> {
  const response = await github(`releases/tags/${tag}`);
  return response.ok ? ((await response.json()) as Release) : null;
}

export const Route = createFileRoute("/api/download")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const params = new URL(request.url).searchParams;
        if (!process.env["GITHUB_TOKEN"])
          return Response.json(
            { error: "not configured" },
            { status: 503, headers: { "Access-Control-Allow-Origin": "*" } },
          );

        if (params.get("info")) {
          const result: Record<string, { size: number; updated: string; build: number } | null> = {};
          const cache = new Map<string, Release | null>();
          for (const [key, file] of Object.entries(FILES)) {
            if (!cache.has(file.tag)) cache.set(file.tag, await release(file.tag).catch(() => null));
            const asset = cache.get(file.tag)?.assets.find((a) => file.match.test(a.name));
            const build = Number(/build=(\d+)/.exec(cache.get(file.tag)?.body ?? "")?.[1] ?? 0);
            result[key] = asset ? { size: asset.size, updated: asset.updated_at, build } : null;
          }
          // The apps read this from another origin (Android's https://localhost, Windows' app://).
          return Response.json(result, {
            headers: {
              "Cache-Control": "public, max-age=300, s-maxage=300",
              "Access-Control-Allow-Origin": "*",
            },
          });
        }

        const key = params.get("p") as FileKey | null;
        const file = key ? FILES[key] : undefined;
        if (!file) return Response.json({ error: "unknown file" }, { status: 400 });
        const rel = await release(file.tag).catch(() => null);
        const asset = rel?.assets.find((a) => file.match.test(a.name));
        if (!asset) return Response.json({ error: "not available yet" }, { status: 404 });

        // GitHub answers this with a redirect to a signed address that works without the token.
        const direct = await github(`releases/assets/${asset.id}`, "application/octet-stream", {
          redirect: "manual",
        });
        const location = direct.headers.get("location");
        if (!location) return Response.json({ error: "unavailable" }, { status: 502 });
        return new Response(null, {
          status: 302,
          headers: { Location: location, "Cache-Control": "no-store" },
        });
      },
    },
  },
});
