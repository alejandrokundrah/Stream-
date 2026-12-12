import { syncPlanWithPlayback } from "./watch-plan";
import { useEffect, useState, useCallback } from "react";
import {
  getWatchlist,
  addToWatchlist as addToWatchlistDb,
  removeFromWatchlist as removeFromWatchlistDb,
  getViewingHistory,
  getContinueWatching,
  upsertViewingHistory,
  removeFromViewingHistory,
  clearViewingHistory,
  getLiveFavorites,
  addLiveFavorite as addLiveFavoriteDb,
  removeLiveFavorite as removeLiveFavoriteDb,
  getAdultPin,
  setAdultPin as setAdultPinDb,
  removeAdultPin as removeAdultPinDb,
  getProfilePin,
  setProfilePin as setProfilePinDb,
  incrementProfilePinAttempts,
  resetProfilePinAttempts,
  removeProfilePin as removeProfilePinDb,
  getNotifications,
  addNotification as addNotificationDb,
  markNotificationRead as markNotificationReadDb,
  markAllNotificationsRead as markAllNotificationsReadDb,
  clearAllNotifications,
  getUnreadNotificationCount,
  getRecentSearches,
  addRecentSearch as addRecentSearchDb,
  removeRecentSearch,
  clearRecentSearches,
  type WatchlistItem,
  type ViewingHistory,
  type LiveFavorite,
  type Notification,
  type RecentSearch,
} from "./supabase-repository";
import { sendSecurityAlert } from "./security-alerts";
import { supabase } from "./supabase";
import { sha256 } from "./library";
import { getProfiles } from "./supabase-repository";

export type MediaKind = "movie" | "tv";

export type LibraryEntry = {
  mediaId: string;
  mediaType: MediaKind;
  title: string;
  posterPath?: string | null | undefined;
  progress?: number;
  /** For series: the episode last opened, so it can be offered again next time. */
  season?: number | undefined;
  episode?: number | undefined;
};

export type LiveFavoriteEntry = {
  channelId: string;
  channelName: string;
  channelLogo?: string | undefined;
  channelUrl: string;
  channelCategories: string[];
  channelCountry?: string | undefined;
};

export type WatchlistState =
  | { status: "ready"; items: LibraryEntry[] }
  | { status: "signed-out" }
  | { status: "loading" }
  | { status: "error" };

export type LiveFavoritesState =
  { status: "ready"; items: LiveFavoriteEntry[] } | { status: "error" };

// ============================================================================
// ADULT PIN (18+ access)
// ============================================================================

const BYPASS_TTL_MS = 1000 * 60 * 15; // 15 minutes
const PIN_BYPASS_KEY = "streamplus:adultPin:bypass";
const PIN_ATTEMPTS_KEY = "streamplus:adultPin:attempts";
const PIN_MAX_ATTEMPTS = 5;
const PIN_LOCK_MS = 30_000;
let cachedAdultPinPresent = false;

function getSessionStorage(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function setSessionStorage(key: string, value: string): boolean {
  try {
    window.sessionStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function removeSessionStorage(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    /* nothing to clean up if storage is unavailable */
  }
}

let pinCheckedAt = 0;
/** Forget the cached answer (the PIN changed or another account signed in). */
export function invalidateAdultPinCache() {
  pinCheckedAt = 0;
}
let pinCheck: Promise<boolean> | null = null;
const PIN_RECHECK_MS = 5 * 60 * 1000;

/** Whether a parental PIN is set. Re-read from the server at most every few minutes. */
export function hasAdultPin(force = false): Promise<boolean> {
  if (pinCheck) return pinCheck;
  if (!force && pinCheckedAt && Date.now() - pinCheckedAt < PIN_RECHECK_MS)
    return Promise.resolve(cachedAdultPinPresent);
  pinCheck = readAdultPin().finally(() => {
    pinCheck = null;
    pinCheckedAt = Date.now();
  });
  return pinCheck;
}

async function readAdultPin(): Promise<boolean> {
  // The stored session already knows the user; no round trip to the auth server.
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const user = session?.user;
  if (!user) {
    const changed = cachedAdultPinPresent;
    cachedAdultPinPresent = false;
    if (changed) notifyLibraryChanged();
    return false;
  }
  const pin = await getAdultPin(user.id);
  const next = Boolean(pin);
  const changed = cachedAdultPinPresent !== next;
  cachedAdultPinPresent = next;
  if (changed) notifyLibraryChanged();
  return cachedAdultPinPresent;
}

export function hasAdultPinSync(): boolean {
  return cachedAdultPinPresent;
}

export async function setAdultPin(
  pin: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, reason: "You must be signed in." };
  if (!/^\d{4,8}$/.test(pin)) {
    return { ok: false, reason: "PIN must be 4–8 digits." };
  }

  const existingPin = await getAdultPin(user.id);
  const hash = await sha256(pin);
  await setAdultPinDb(user.id, hash);
  invalidateAdultPinCache();
  clearAdultPinAttempts();
  cachedAdultPinPresent = true;
  void sendSecurityAlert(existingPin ? "parental_pin_changed" : "parental_pin_created");

  // Grant bypass
  grantAdultBypass();
  notifyLibraryChanged();
  return { ok: true };
}

export async function verifyAdultPin(pin: string): Promise<boolean> {
  if (getAdultPinLockRemaining() > 0) return false;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  const stored = await getAdultPin(user.id);
  if (!stored) return false;
  const ok = (await sha256(pin)) === stored.pin_hash;
  if (ok) {
    clearAdultPinAttempts();
    grantAdultBypass();
  } else {
    recordAdultPinFailure();
  }
  return ok;
}

export async function removeAdultPin(): Promise<boolean> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  const existingPin = await getAdultPin(user.id);
  await removeAdultPinDb(user.id);
  invalidateAdultPinCache();
  clearAdultPinAttempts();
  cachedAdultPinPresent = false;
  if (existingPin) void sendSecurityAlert("parental_pin_removed");
  clearAdultBypass();
  notifyLibraryChanged();
  return true;
}

function grantAdultBypass(): void {
  if (typeof window === "undefined") return;
  setSessionStorage(PIN_BYPASS_KEY, JSON.stringify({ until: Date.now() + BYPASS_TTL_MS }));
  notifyLibraryChanged();
}

function clearAdultBypass(): void {
  if (typeof window === "undefined") return;
  removeSessionStorage(PIN_BYPASS_KEY);
  notifyLibraryChanged();
}

export function isAdultBypassed(): boolean {
  if (typeof window === "undefined") return false;
  const raw = getSessionStorage(PIN_BYPASS_KEY);
  if (!raw) return false;
  try {
    const { until } = JSON.parse(raw) as { until: number };
    if (Date.now() > until) {
      removeSessionStorage(PIN_BYPASS_KEY);
      return false;
    }
    return true;
  } catch {
    removeSessionStorage(PIN_BYPASS_KEY);
    return false;
  }
}

export function getAdultPinLockRemaining(): number {
  if (typeof window === "undefined") return 0;
  const raw = getSessionStorage(PIN_ATTEMPTS_KEY);
  if (!raw) return 0;
  try {
    const { lockedUntil } = JSON.parse(raw) as { lockedUntil?: number };
    const remaining = Math.max(0, (lockedUntil ?? 0) - Date.now());
    if (remaining === 0) clearAdultPinAttempts();
    return remaining;
  } catch {
    clearAdultPinAttempts();
    return 0;
  }
}

function recordAdultPinFailure(): void {
  if (typeof window === "undefined") return;
  const raw = getSessionStorage(PIN_ATTEMPTS_KEY);
  let attempts = 0;
  if (raw) {
    try {
      attempts = (JSON.parse(raw) as { attempts?: number }).attempts ?? 0;
    } catch {
      attempts = 0;
    }
  }
  const nextAttempts = attempts + 1;
  setSessionStorage(
    PIN_ATTEMPTS_KEY,
    JSON.stringify({
      attempts: nextAttempts >= PIN_MAX_ATTEMPTS ? 0 : nextAttempts,
      lockedUntil: nextAttempts >= PIN_MAX_ATTEMPTS ? Date.now() + PIN_LOCK_MS : 0,
    }),
  );
}

function clearAdultPinAttempts(): void {
  if (typeof window !== "undefined") removeSessionStorage(PIN_ATTEMPTS_KEY);
}

export function canAccessAdultContent(): boolean {
  if (!hasAdultPinSync()) return true;
  return isAdultBypassed();
}

export function useAdultPinGate() {
  const [hasPin, setHasPin] = useState<boolean>(false);
  const [bypassed, setBypassed] = useState<boolean>(() => isAdultBypassed());

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void hasAdultPin()
        .then((value) => {
          if (active) setHasPin(value);
        })
        .catch((error: unknown) => {
          console.error("Could not load parental PIN state:", error);
        });
    };
    refresh();
    // Changes made in the app arrive as events and update the saved value, so reading it here
    // costs no request. The server is asked once on start and when the sign-in changes; the old
    // 30-second check asked it again every time, for every screen that used this.
    const onChange = () => {
      setHasPin(hasAdultPinSync());
      setBypassed(isAdultBypassed());
    };
    window.addEventListener("streamplus:library-changed", onChange);
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        invalidateAdultPinCache();
      }
      refresh();
    });
    // The temporary unlock expires with time, so that part is still re-read locally.
    const iv = window.setInterval(() => setBypassed(isAdultBypassed()), 30_000);
    return () => {
      active = false;
      window.removeEventListener("streamplus:library-changed", onChange);
      subscription.unsubscribe();
      window.clearInterval(iv);
    };
  }, []);

  return {
    hasPin,
    bypassed,
    locked: hasPin && !bypassed,
    verify: verifyAdultPin,
    set: setAdultPin,
    remove: removeAdultPin,
    lock: clearAdultBypass,
    unlock: grantAdultBypass,
  };
}

// ============================================================================
// NOTIFICATIONS
// ============================================================================

export type NotificationType =
  | "new_release"
  | "new_episode"
  | "passcode_changed"
  | "profile_switched"
  | "download_complete"
  | "recommendation";

export interface NotificationExtended {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  timestamp: number;
  read: boolean;
  data?: Record<string, unknown> | undefined;
}

function toNotificationExtended(notif: Notification): NotificationExtended {
  return {
    id: notif.id,
    type: notif.type as NotificationType,
    title: notif.title,
    message: notif.message,
    timestamp: new Date(notif.timestamp).getTime(),
    read: notif.read,
    data: (notif.data as Record<string, unknown> | null) ?? undefined,
  };
}

export async function loadNotificationsList(): Promise<NotificationExtended[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];
  const notifications = await getNotifications(user.id);
  return notifications.map(toNotificationExtended);
}

export async function saveNotificationsList(notifications: NotificationExtended[]): Promise<void> {
  // This would require a bulk update - for now, individual operations
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  // Clear and re-add
  await clearAllNotifications(user.id);
  for (const notif of notifications) {
    await addNotificationDb(user.id, {
      type: notif.type,
      title: notif.title,
      message: notif.message,
      data: notif.data ?? null,
    });
  }
  notifyLibraryChanged();
}

export async function addNotification(
  notification: Omit<NotificationExtended, "id" | "timestamp" | "read">,
): Promise<NotificationExtended> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  const notif = await addNotificationDb(user.id, {
    type: notification.type,
    title: notification.title,
    message: notification.message,
    data: notification.data ?? (null as Record<string, unknown> | null),
  });
  notifyLibraryChanged();
  return toNotificationExtended(notif);
}

export async function markNotificationRead(id: string): Promise<void> {
  await markNotificationReadDb(id);
  notifyLibraryChanged();
}

export async function markAllNotificationsRead(): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  await markAllNotificationsReadDb(user.id);
  notifyLibraryChanged();
}

export async function clearAllNotificationsFn(): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  await clearAllNotifications(user.id);
  notifyLibraryChanged();
}

export async function getUnreadNotificationCountFn(): Promise<number> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return 0;
  return getUnreadNotificationCount(user.id);
}

export function useNotifications() {
  const [notifications, setNotifications] = useState<NotificationExtended[]>([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    void loadNotificationsList().then(setNotifications);
    const onChange = () => void loadNotificationsList().then(setNotifications);
    window.addEventListener("streamplus:library-changed", onChange);
    return () => {
      window.removeEventListener("streamplus:library-changed", onChange);
    };
  }, []);

  return { notifications, mounted };
}

// ============================================================================
// WATCHLIST
// ============================================================================

const toContentId = (entry: Pick<LibraryEntry, "mediaId" | "mediaType">) =>
  `${entry.mediaType}:${entry.mediaId}`;

async function getActiveProfileId(): Promise<string | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const profiles = await getProfiles(user.id);
  if (!profiles.length) return null;

  let activeId: string | null = null;
  try {
    activeId = localStorage.getItem("streamplus:active-profile");
  } catch (error) {
    console.error("Could not read active profile:", error);
  }
  const selected = profiles.find((profile) => profile.id === activeId) ?? profiles[0];
  if (!selected) return null;
  if (selected.id !== activeId) {
    try {
      localStorage.setItem("streamplus:active-profile", selected.id);
    } catch (error) {
      console.error("Could not save active profile:", error);
    }
  }
  return selected.id;
}

export async function loadWatchlist(): Promise<WatchlistState> {
  const profileId = await getActiveProfileId();
  if (!profileId) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return user ? { status: "ready", items: [] } : { status: "signed-out" };
  }
  const rows = await getWatchlist(profileId);
  return {
    status: "ready",
    items: rows.map((row) => ({
      mediaId: row.content_id.split(":").slice(1).join(":"),
      mediaType: row.media_type,
      title: row.title,
      posterPath: row.poster_path,
    })),
  };
}

export async function addToWatchlist(entry: LibraryEntry): Promise<boolean> {
  const profileId = await getActiveProfileId();
  if (!profileId) return false;
  await addToWatchlistDb(profileId, {
    content_id: toContentId(entry),
    media_type: entry.mediaType,
    title: entry.title,
    poster_path: entry.posterPath ?? null,
  });
  notifyLibraryChanged();
  return true;
}

export async function removeFromWatchlist(
  entry: Pick<LibraryEntry, "mediaId" | "mediaType">,
): Promise<boolean> {
  const profileId = await getActiveProfileId();
  if (!profileId) return false;
  await removeFromWatchlistDb(profileId, toContentId(entry), entry.mediaType);
  notifyLibraryChanged();
  return true;
}

export function useWatchlist() {
  const [items, setItems] = useState<LibraryEntry[]>([]);
  const [status, setStatus] = useState<WatchlistState["status"]>("loading");

  const refresh = useCallback(async () => {
    try {
      const result = await loadWatchlist();
      setStatus(result.status);
      setItems(result.status === "ready" ? result.items : []);
    } catch (error) {
      console.error("Could not load the watchlist:", error);
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    void refresh();
    window.addEventListener("streamplus:library-changed", refresh);
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      void refresh();
    });
    return () => {
      window.removeEventListener("streamplus:library-changed", refresh);
      subscription.unsubscribe();
    };
  }, [refresh]);

  return { items, status, refresh };
}

// ============================================================================
// VIEWING HISTORY
// ============================================================================

export async function recordWatch(entry: LibraryEntry, progress = 0): Promise<void> {
  const profileId = await getActiveProfileId();
  if (!profileId) return;
  await upsertViewingHistory(profileId, {
    content_id: toContentId(entry),
    media_type: entry.mediaType,
    title: entry.title,
    poster_path: entry.posterPath ?? null,
    progress_seconds: progress,
    duration_seconds: null,
    season_number: entry.season ?? null,
    episode_number: entry.episode ?? null,
  });
  if (entry.mediaType === "tv" && entry.season && entry.episode) {
    rememberLastEpisode(profileId, entry.mediaId, entry.season, entry.episode);
    syncPlanWithPlayback(profileId, entry.mediaId, entry.season, entry.episode, progress);
  }
  notifyLibraryChanged();
}

export type LastEpisode = { season: number; episode: number };

const lastEpisodeKey = (profileId: string, mediaId: string) =>
  `streamplus:last-episode:${profileId}:${mediaId}`;

/** Kept on the device too, so the title page can restore it instantly, even offline. */
function rememberLastEpisode(profileId: string, mediaId: string, season: number, episode: number) {
  try {
    localStorage.setItem(lastEpisodeKey(profileId, mediaId), JSON.stringify({ season, episode }));
  } catch {
    // Storage unavailable: the saved history still remembers it.
  }
}

/** The season and episode this profile opened last for a series, or null if none yet. */
export async function getLastEpisode(mediaId: string): Promise<LastEpisode | null> {
  const profileId = await getActiveProfileId();
  if (!profileId) return null;
  try {
    const raw = localStorage.getItem(lastEpisodeKey(profileId, mediaId));
    if (raw) {
      const value = JSON.parse(raw) as Partial<LastEpisode>;
      if (value.season && value.episode) return { season: value.season, episode: value.episode };
    }
  } catch {
    // Fall through to the saved history.
  }
  const rows = await getViewingHistory(profileId);
  const row = rows.find((item) => item.content_id === `tv:${mediaId}`);
  return row?.season_number && row.episode_number
    ? { season: row.season_number, episode: row.episode_number }
    : null;
}

export async function loadHistory(): Promise<LibraryEntry[]> {
  const profileId = await getActiveProfileId();
  if (!profileId) return [];
  const rows = await getViewingHistory(profileId);
  return rows.map((row) => ({
    mediaId: row.content_id.split(":").slice(1).join(":"),
    mediaType: row.media_type,
    title: row.title,
    posterPath: row.poster_path,
    progress: row.progress_seconds,
    season: row.season_number ?? undefined,
    episode: row.episode_number ?? undefined,
  }));
}

export async function loadResumeWatching(): Promise<LibraryEntry[]> {
  const profileId = await getActiveProfileId();
  if (!profileId) return [];
  const rows = await getContinueWatching(profileId);
  return rows.map((row) => ({
    mediaId: row.content_id.split(":").slice(1).join(":"),
    mediaType: row.media_type,
    title: row.title,
    posterPath: row.poster_path,
    progress: row.progress_seconds,
    season: row.season_number ?? undefined,
    episode: row.episode_number ?? undefined,
  }));
}

export async function removeFromHistory(mediaId: string, mediaType: MediaKind): Promise<boolean> {
  const profileId = await getActiveProfileId();
  if (!profileId) return false;
  await removeFromViewingHistory(profileId, `${mediaType}:${mediaId}`, mediaType);
  notifyLibraryChanged();
  return true;
}

export async function clearHistory(): Promise<boolean> {
  const profileId = await getActiveProfileId();
  if (!profileId) return false;
  await clearViewingHistory(profileId);
  notifyLibraryChanged();
  return true;
}

// ============================================================================
// LIVE FAVORITES
// ============================================================================

export async function loadLiveFavorites(): Promise<LiveFavoritesState> {
  const profileId = await getActiveProfileId();
  if (!profileId) return { status: "ready", items: [] };
  const rows = await getLiveFavorites(profileId);
  return {
    status: "ready",
    items: rows.map((row) => ({
      channelId: row.channel_id,
      channelName: row.channel_name,
      channelLogo: row.channel_logo ?? undefined,
      channelUrl: row.channel_url,
      channelCategories: row.channel_categories,
      channelCountry: row.channel_country ?? undefined,
    })),
  };
}

export async function addToLiveFavorites(entry: LiveFavoriteEntry): Promise<boolean> {
  const profileId = await getActiveProfileId();
  if (!profileId) return false;
  await addLiveFavoriteDb(profileId, {
    channel_id: entry.channelId,
    channel_name: entry.channelName,
    channel_logo: entry.channelLogo ?? null,
    channel_url: entry.channelUrl,
    channel_categories: entry.channelCategories,
    channel_country: entry.channelCountry ?? null,
  });
  notifyLibraryChanged();
  return true;
}

export async function removeFromLiveFavorites(channelId: string): Promise<boolean> {
  const profileId = await getActiveProfileId();
  if (!profileId) return false;
  await removeLiveFavoriteDb(profileId, channelId);
  notifyLibraryChanged();
  return true;
}

// ============================================================================
// RECENT SEARCHES
// ============================================================================

export function useRecentSearches() {
  const [items, setItems] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        const searches = await getRecentSearches(user.id);
        if (active) setItems(searches.map((s) => s.query));
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const add = useCallback(async (term: string) => {
    const clean = term.trim();
    if (clean.length < 2) return;
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    await addRecentSearchDb(user.id, clean);
    const searches = await getRecentSearches(user.id);
    const next = [
      clean,
      ...searches.map((s) => s.query).filter((q) => q.toLowerCase() !== clean.toLowerCase()),
    ].slice(0, 8);
    setItems(next);
  }, []);

  const remove = useCallback(async (term: string) => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    const searches = await getRecentSearches(user.id);
    const target = searches.find((s) => s.query === term);
    if (target) {
      await removeRecentSearch(target.id);
      const updated = searches.filter((s) => s.query !== term).map((s) => s.query);
      setItems(updated);
    }
  }, []);

  const clear = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    await clearRecentSearches(user.id);
    setItems([]);
  }, []);

  return { items, add, remove, clear };
}

// ============================================================================
// UTILITIES
// ============================================================================

function notifyLibraryChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("streamplus:library-changed"));
}

// ============================================================================
// MATURITY CONTENT FILTERING
// ============================================================================

const MATURE_KEYWORDS = [
  "erotic",
  "adult",
  "xxx",
  "nsfw",
  "sex",
  "nude",
  "naked",
  "porn",
  "horror",
  "cannibal",
  "torture",
  "gore",
  "explicit",
];

export function isMatureTitle(opts: {
  title?: string | undefined;
  name?: string | undefined;
  overview?: string | undefined;
  genres?: string[] | undefined;
  rating?: string | number | undefined;
  voteAverage?: number | undefined;
}): boolean {
  const text = [opts.title, opts.name, opts.overview, ...(opts.genres ?? [])]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  const numericRating =
    typeof opts.rating === "string" ? parseFloat(opts.rating) : (opts.rating ?? 0);
  const adultVote = opts.voteAverage != null && opts.voteAverage > 7.8 && numericRating >= 7.8;
  if (MATURE_KEYWORDS.some((k) => text.includes(k))) return true;
  if (numericRating >= 18) return true;
  return adultVote && numericRating >= 7.0;
}

export function filterMatureContent<T>(
  items: T[],
  extract: (item: T) => Parameters<typeof isMatureTitle>[0],
  allowMature: boolean,
): T[] {
  if (allowMature) return items;
  return items.filter((item) => !isMatureTitle(extract(item)));
}
