import { Capacitor } from "@capacitor/core";
import { loadHistory, loadWatchlist } from "./library-supabase";
import { tmdbFetch } from "./tmdb-client";

/**
 * New-episode alerts for the Android app: for series the viewer watches or has saved, a local
 * notification is scheduled for the morning an episode airs. Everything is worked out on the
 * device (no push server), so the schedule is refreshed each time the app opens.
 */
type TvDetail = {
  name?: string;
  genres?: { id: number }[];
  next_episode_to_air?: {
    air_date?: string | null;
    season_number: number;
    episode_number: number;
    name?: string;
  } | null;
};

const KIDS_GENRES = [16, 10751, 10762];
const MAX_SHOWS = 40;
const ALERT_HOUR = 9;
const LAST_SYNC_KEY = "streamplus:episode-alerts-sync";
const MIN_GAP_MS = 6 * 60 * 60 * 1000;

export const isEpisodeAlertsAvailable = () => Capacitor.isNativePlatform();

export async function syncEpisodeAlerts(options: { kidsOnly: boolean; force?: boolean }) {
  if (!isEpisodeAlertsAvailable()) return;
  try {
    const last = Number(localStorage.getItem(LAST_SYNC_KEY) ?? 0);
    if (!options.force && Date.now() - last < MIN_GAP_MS) return;
  } catch {
    // Storage unavailable: just sync.
  }
  const { LocalNotifications } = await import("@capacitor/local-notifications");

  let permission = await LocalNotifications.checkPermissions();
  if (permission.display === "prompt" || permission.display === "prompt-with-rationale") {
    permission = await LocalNotifications.requestPermissions();
  }
  if (permission.display !== "granted") return;

  const [history, watchlist] = await Promise.all([
    loadHistory().catch(() => []),
    loadWatchlist().catch(() => ({ status: "ready" as const, items: [] })),
  ]);
  const saved = watchlist.status === "ready" ? watchlist.items : [];
  const shows = new Map<string, string>();
  for (const entry of [...history, ...saved]) {
    if (entry.mediaType === "tv" && !shows.has(entry.mediaId))
      shows.set(entry.mediaId, entry.title);
  }

  const now = Date.now();
  const horizon = now + 60 * 24 * 60 * 60 * 1000;
  const notifications: {
    id: number;
    title: string;
    body: string;
    schedule: { at: Date; allowWhileIdle: boolean };
    extra: { mediaId: string };
  }[] = [];

  await Promise.all(
    [...shows.entries()].slice(0, MAX_SHOWS).map(async ([mediaId, fallbackName]) => {
      try {
        const detail = await tmdbFetch<TvDetail>(`tv/${mediaId}`);
        const next = detail.next_episode_to_air;
        if (!next?.air_date) return;
        if (
          options.kidsOnly &&
          !(detail.genres ?? []).some((genre) => KIDS_GENRES.includes(genre.id))
        )
          return;
        const [year, month, day] = next.air_date.split("-").map(Number);
        if (!year || !month || !day) return;
        const at = new Date(year, month - 1, day, ALERT_HOUR, 0, 0);
        if (at.getTime() <= now || at.getTime() > horizon) return;
        const id = Number(mediaId);
        if (!Number.isInteger(id) || id <= 0 || id > 2_000_000_000) return;
        const label = `S${next.season_number}E${next.episode_number}`;
        notifications.push({
          id,
          title: detail.name ?? fallbackName,
          body: next.name ? `${label} · ${next.name} is out today` : `${label} is out today`,
          schedule: { at, allowWhileIdle: true },
          extra: { mediaId },
        });
      } catch {
        // One show failing must not stop the others.
      }
    }),
  );

  // Replace the whole schedule so removed or changed shows do not leave stale alerts behind.
  const pending = await LocalNotifications.getPending();
  if (pending.notifications.length > 0) {
    await LocalNotifications.cancel({
      notifications: pending.notifications.map((n) => ({ id: n.id })),
    });
  }
  if (notifications.length > 0) await LocalNotifications.schedule({ notifications });
  try {
    localStorage.setItem(LAST_SYNC_KEY, String(Date.now()));
  } catch {
    // Not recorded; the next open syncs again.
  }
}

export async function clearEpisodeAlerts() {
  if (!isEpisodeAlertsAvailable()) return;
  const { LocalNotifications } = await import("@capacitor/local-notifications");
  const pending = await LocalNotifications.getPending();
  if (pending.notifications.length > 0) {
    await LocalNotifications.cancel({
      notifications: pending.notifications.map((n) => ({ id: n.id })),
    });
  }
  try {
    localStorage.removeItem(LAST_SYNC_KEY);
  } catch {
    // Nothing to clear.
  }
}
