import { useEffect, useState } from "react";
import { watchlistCreateSchema } from "./api-validation";
import {
  getLocalActiveProfile,
  initializeLocalDatabase,
  listLocalHistory,
  listLocalMyList,
  listLocalLiveFavorites,
  removeLocalHistory,
  removeLocalMyList,
  removeLocalLiveFavorite,
  clearLocalHistory,
  saveLocalHistory,
  saveLocalMyList,
  saveLocalLiveFavorite,
  setLocalActiveProfile,
} from "./local-db";

export type MediaKind = "movie" | "tv";

export type LibraryEntry = {
  mediaId: string;
  mediaType: MediaKind;
  title: string;
  posterPath?: string | null | undefined;
  progress?: number;
};

export type LiveFavoriteEntry = {
  channelId: string;
  channelName: string;
  channelLogo?: string | undefined;
  channelUrl: string;
  channelCategories: string[];
  channelCountry?: string | undefined;
};

export type WatchlistState = { status: "ready"; items: LibraryEntry[] } | { status: "error" };

export type LiveFavoritesState =
  { status: "ready"; items: LiveFavoriteEntry[] } | { status: "error" };

/* =========================================================
   18+ PIN AGE GATE
   ---------------------------------------------------------
   PINs are hashed with SHA-256 (hex digest) before storage.
   A brief success unlock token ("temporaryBypass") is kept
   in sessionStorage so the user does not re-enter the PIN
   on every click while browsing in a single session.
   ========================================================= */

const PIN_HASH_KEY = "streamplus:adultPin:hash";
const PIN_BYPASS_KEY = "streamplus:adultPin:bypass";
const PIN_ATTEMPTS_KEY = "streamplus:parentalPin:attempts";
const PIN_LOCK_KEY = "streamplus:parentalPin:locked-until";
const BYPASS_TTL_MS = 1000 * 60 * 15; // 15 minutes
const PIN_LOCKOUT_MS = 1000 * 30;

/** Reported back to the UI so a failed save can say what actually went wrong. */
export type PinSaveResult = { ok: true } | { ok: false; reason: string };

const PIN_SAVE_STORAGE_ERROR =
  "Couldn't save your PIN — this browser is blocking storage. Turn off private browsing and try again.";

/* localStorage/sessionStorage throw in more situations than people expect:
   Safari private mode, quota exhaustion, and WebViews with DOM storage turned
   off. An unguarded write here used to reject the caller's promise, and since
   the PIN sheet had no catch clause the save failed with zero feedback — the
   button simply did nothing. Every access goes through these helpers so a
   storage failure becomes a value the caller can report instead of a throw. */

function safeGet(storage: "local" | "session", key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return storage === "local"
      ? window.localStorage.getItem(key)
      : window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(storage: "local" | "session", key: string, value: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (storage === "local") window.localStorage.setItem(key, value);
    else window.sessionStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function safeRemove(storage: "local" | "session", key: string): void {
  if (typeof window === "undefined") return;
  try {
    if (storage === "local") window.localStorage.removeItem(key);
    else window.sessionStorage.removeItem(key);
  } catch {
    /* nothing to clean up if storage is unavailable */
  }
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/**
 * Pure-JS SHA-256, used when WebCrypto is unavailable.
 *
 * `crypto.subtle` only exists in a secure context, so it is `undefined` when the
 * app is opened over plain http:// (a LAN address, a non-TLS deployment, a
 * captive portal). Hashing threw a TypeError there and took the whole save down
 * with it. Keeping the fallback means the digest is identical in every
 * environment, so a PIN created on https:// still verifies over http://.
 */
function sha256Sync(bytes: Uint8Array): string {
  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);

  // One 0x80 byte plus an 8-byte length tail, rounded up to a 64-byte block.
  const padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const bitLen = bytes.length * 8;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000));
  view.setUint32(padded.length - 4, bitLen >>> 0);

  const w = new Uint32Array(64);
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15]!;
      const y = w[i - 2]!;
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }

    let a = h[0]!;
    let b = h[1]!;
    let c = h[2]!;
    let d = h[3]!;
    let e = h[4]!;
    let f = h[5]!;
    let g = h[6]!;
    let hh = h[7]!;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + SHA256_K[i]! + w[i]!) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;

      hh = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }

    h[0] = (h[0]! + a) >>> 0;
    h[1] = (h[1]! + b) >>> 0;
    h[2] = (h[2]! + c) >>> 0;
    h[3] = (h[3]! + d) >>> 0;
    h[4] = (h[4]! + e) >>> 0;
    h[5] = (h[5]! + f) >>> 0;
    h[6] = (h[6]! + g) >>> 0;
    h[7] = (h[7]! + hh) >>> 0;
  }

  let out = "";
  for (let i = 0; i < 8; i++) out += h[i]!.toString(16).padStart(8, "0");
  return out;
}

async function sha256(input: string): Promise<string> {
  const enc = new TextEncoder().encode(input);
  const subtle = globalThis.crypto?.subtle;
  if (!subtle?.digest) return sha256Sync(enc);
  const buf = await subtle.digest("SHA-256", enc);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function hasAdultPin(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  return !!safeGet("local", PIN_HASH_KEY);
}

export function hasAdultPinSync(): boolean {
  if (typeof window === "undefined") return false;
  return !!safeGet("local", PIN_HASH_KEY);
}

export async function setAdultPin(pin: string): Promise<PinSaveResult> {
  if (typeof window === "undefined") return { ok: false, reason: PIN_SAVE_STORAGE_ERROR };
  if (!/^\d{4,8}$/.test(pin)) {
    return { ok: false, reason: "PIN must be 4–8 digits." };
  }

  let hash: string;
  try {
    hash = await sha256(pin);
  } catch {
    return { ok: false, reason: PIN_SAVE_STORAGE_ERROR };
  }

  if (!safeSet("local", PIN_HASH_KEY, hash)) {
    return { ok: false, reason: PIN_SAVE_STORAGE_ERROR };
  }

  safeRemove("local", PIN_ATTEMPTS_KEY);
  safeRemove("local", PIN_LOCK_KEY);

  // The caller just typed the PIN twice, so ownership is proven — grant the
  // same unlock window a verify would, otherwise creating a PIN would leave
  // the user locked out of the content they just enabled. A sessionStorage
  // failure here must not invalidate the PIN we just persisted, so it is
  // intentionally not fatal.
  grantAdultBypass();
  notifyLibraryChanged();
  return { ok: true };
}

export async function verifyAdultPin(pin: string): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const stored = safeGet("local", PIN_HASH_KEY);
  if (!stored) return false;
  const lockedUntil = Number(safeGet("local", PIN_LOCK_KEY) ?? 0);
  if (lockedUntil > Date.now()) return false;
  const ok = (await sha256(pin)) === stored;
  if (ok) {
    safeRemove("local", PIN_ATTEMPTS_KEY);
    safeRemove("local", PIN_LOCK_KEY);
    grantAdultBypass();
  } else {
    const attempts = Number(safeGet("local", PIN_ATTEMPTS_KEY) ?? 0) + 1;
    if (attempts >= 5) {
      safeSet("local", PIN_LOCK_KEY, String(Date.now() + PIN_LOCKOUT_MS));
      safeRemove("local", PIN_ATTEMPTS_KEY);
    } else safeSet("local", PIN_ATTEMPTS_KEY, String(attempts));
  }
  return ok;
}

export function getAdultPinLockRemaining(): number {
  const until = Number(safeGet("local", PIN_LOCK_KEY) ?? 0);
  return Math.max(0, until - Date.now());
}

export function removeAdultPin(): boolean {
  if (typeof window === "undefined") return false;
  safeRemove("local", PIN_HASH_KEY);
  clearAdultBypass();
  notifyLibraryChanged();
  return true;
}

export function grantAdultBypass(): void {
  if (typeof window === "undefined") return;
  safeSet("session", PIN_BYPASS_KEY, JSON.stringify({ until: Date.now() + BYPASS_TTL_MS }));
  notifyLibraryChanged();
}

export function clearAdultBypass(): void {
  if (typeof window === "undefined") return;
  safeRemove("session", PIN_BYPASS_KEY);
  notifyLibraryChanged();
}

export function isAdultBypassed(): boolean {
  if (typeof window === "undefined") return false;
  const raw = safeGet("session", PIN_BYPASS_KEY);
  if (!raw) return false;
  try {
    const { until } = JSON.parse(raw) as { until: number };
    if (Date.now() > until) {
      safeRemove("session", PIN_BYPASS_KEY);
      return false;
    }
    return true;
  } catch {
    safeRemove("session", PIN_BYPASS_KEY);
    return false;
  }
}

/**
 * true  → content CAN render (PIN set + bypassed, OR no PIN set)
 * false → block the content and show the PIN gate
 * Note: when no PIN is configured we fall through because the
 * content toggle is the only gate.  Once a PIN is configured
 * both gate AND bypass are required.
 */
export function canAccessAdultContent(): boolean {
  if (!hasAdultPinSync()) return true;
  return isAdultBypassed();
}

export function useAdultPinGate() {
  const [hasPin, setHasPin] = useState<boolean>(() => hasAdultPinSync());
  const [bypassed, setBypassed] = useState<boolean>(() => isAdultBypassed());

  useEffect(() => {
    const onChange = () => {
      setHasPin(hasAdultPinSync());
      setBypassed(isAdultBypassed());
    };
    window.addEventListener("streamplus:library-changed", onChange);
    const iv = window.setInterval(onChange, 30_000);
    return () => {
      window.removeEventListener("streamplus:library-changed", onChange);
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

/* ================== end PIN gate ======================== */

export type NotificationPrefs = {
  newReleases: boolean;
  watchlistUpdates: boolean;
  recommendations: boolean;
  promotional: boolean;
  marketingEmails: boolean;
};

export type NotificationType =
  | "new_release"
  | "new_episode"
  | "passcode_changed"
  | "profile_switched"
  | "download_complete"
  | "recommendation";

export interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  timestamp: number;
  read: boolean;
  data?: Record<string, unknown>;
}

const NOTIFICATIONS_STORAGE_KEY = "streamplus:notifications:list";
const MAX_NOTIFICATIONS = 50;

function readNotifications(): Notification[] {
  try {
    const raw = window.localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Notification[]) : [];
  } catch {
    return [];
  }
}

function writeNotifications(notifications: Notification[]): void {
  try {
    window.localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(notifications));
  } catch {
    /* noop */
  }
}

export function loadNotificationsList(): Notification[] {
  return readNotifications();
}

export function saveNotificationsList(notifications: Notification[]): void {
  writeNotifications(notifications);
  notifyLibraryChanged();
}

export function addNotification(
  notification: Omit<Notification, "id" | "timestamp" | "read">,
): Notification {
  const notifications = readNotifications();
  const newNotification: Notification = {
    ...notification,
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: Date.now(),
    read: false,
  };
  const updated = [newNotification, ...notifications].slice(0, MAX_NOTIFICATIONS);
  writeNotifications(updated);
  notifyLibraryChanged();
  return newNotification;
}

export function markNotificationRead(id: string): void {
  const notifications = readNotifications();
  const updated = notifications.map((n) => (n.id === id ? { ...n, read: true } : n));
  writeNotifications(updated);
  notifyLibraryChanged();
}

export function markAllNotificationsRead(): void {
  const notifications = readNotifications();
  const updated = notifications.map((n) => ({ ...n, read: true }));
  writeNotifications(updated);
  notifyLibraryChanged();
}

export function clearAllNotifications(): void {
  writeNotifications([]);
  notifyLibraryChanged();
}

export function getUnreadNotificationCount(): number {
  return readNotifications().filter((n) => !n.read).length;
}

export function useNotifications() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setNotifications(readNotifications());
    const onChange = () => setNotifications(readNotifications());
    window.addEventListener("streamplus:library-changed", onChange);
    return () => window.removeEventListener("streamplus:library-changed", onChange);
  }, []);

  return { notifications, mounted };
}

export type AppSettings = {
  darkMode: boolean;
  autoPlay: boolean;
  hdQuality: boolean;
  wifiOnlyDownloads: boolean;
  subtitlesOn: boolean;
};

export type AllSettings = {
  notifications: NotificationPrefs;
  app: AppSettings;
};

const WATCHLIST_KEY = "streamplus:watchlist";
const HISTORY_KEY = "streamplus:history";
const NOTIFICATIONS_KEY = "streamplus:notifications";
const SETTINGS_KEY = "streamplus:settings";
const HISTORY_LIMIT = 50;

const DEFAULT_NOTIFICATIONS: NotificationPrefs = {
  newReleases: true,
  watchlistUpdates: true,
  recommendations: false,
  promotional: false,
  marketingEmails: false,
};

const DEFAULT_SETTINGS: AppSettings = {
  darkMode: true,
  autoPlay: true,
  hdQuality: true,
  wifiOnlyDownloads: false,
  subtitlesOn: false,
};

export function toMediaKind(value: string): MediaKind {
  return value === "tv" ? "tv" : "movie";
}

export function usesDeviceLibrary(): boolean {
  return typeof window !== "undefined";
}

function notifyLibraryChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("streamplus:library-changed"));
}

function readEntries<T>(key: string): T[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeEntries<T>(key: string, entries: T[]): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(entries));
    return true;
  } catch {
    return false;
  }
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      return { ...fallback, ...(parsed as Partial<T>) };
    }
    return fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* noop */
  }
}

export function loadNotifications(): NotificationPrefs {
  return readJson(NOTIFICATIONS_KEY, DEFAULT_NOTIFICATIONS);
}

export function saveNotifications(value: NotificationPrefs): void {
  writeJson(NOTIFICATIONS_KEY, value);
  notifyLibraryChanged();
}

export function loadAppSettings(): AppSettings {
  return readJson(SETTINGS_KEY, DEFAULT_SETTINGS);
}

export function saveAppSettings(value: AppSettings): void {
  writeJson(SETTINGS_KEY, value);
  notifyLibraryChanged();
}

export function useSettings(): AllSettings & {
  setNotificationPrefs: (value: NotificationPrefs) => void;
  setAppSettings: (value: AppSettings) => void;
  setAppSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  setNotification: <K extends keyof NotificationPrefs>(key: K, value: NotificationPrefs[K]) => void;
} {
  const [notifications, setNotificationsState] = useState<NotificationPrefs>(DEFAULT_NOTIFICATIONS);
  const [app, setAppState] = useState<AppSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    setNotificationsState(loadNotifications());
    const loaded = loadAppSettings();
    setAppState(loaded);

    const onChange = () => {
      setNotificationsState(loadNotifications());
      const latest = loadAppSettings();
      setAppState(latest);
    };
    window.addEventListener("streamplus:library-changed", onChange);
    return () => window.removeEventListener("streamplus:library-changed", onChange);
  }, []);

  return {
    notifications,
    app,
    setNotificationPrefs: (value) => {
      saveNotifications(value);
      setNotificationsState(value);
    },
    setAppSettings: (value) => {
      saveAppSettings(value);
      setAppState(value);
    },
    setAppSetting: (key, value) => {
      setAppState((prev) => {
        const next = { ...prev, [key]: value };
        saveAppSettings(next);
        return next;
      });
    },
    setNotification: (key, value) => {
      setNotificationsState((prev) => {
        const next = { ...prev, [key]: value };
        saveNotifications(next);
        return next;
      });
    },
  };
}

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

function isStoredEntry(value: unknown): value is LibraryEntry {
  return watchlistCreateSchema.safeParse(value).success;
}

function sameEntry(entry: Pick<LibraryEntry, "mediaId" | "mediaType">, other: LibraryEntry) {
  return entry.mediaId === other.mediaId && entry.mediaType === other.mediaType;
}

function localWatchlist(): LibraryEntry[] {
  return readEntries<LibraryEntry>(WATCHLIST_KEY).filter(isStoredEntry);
}

function localAdd(entry: LibraryEntry): boolean {
  const current = localWatchlist().filter((item) => !sameEntry(entry, item));
  const saved = writeEntries(WATCHLIST_KEY, [entry, ...current]);
  if (saved) notifyLibraryChanged();
  return saved;
}

function localRemove(entry: Pick<LibraryEntry, "mediaId" | "mediaType">): boolean {
  const current = localWatchlist();
  const next = current.filter((item) => !sameEntry(entry, item));
  if (next.length === current.length) return true;
  const saved = writeEntries(WATCHLIST_KEY, next);
  if (saved) notifyLibraryChanged();
  return saved;
}

function localRecordWatch(entry: LibraryEntry): void {
  const current = readEntries<LibraryEntry>(HISTORY_KEY).filter(isStoredEntry);
  const next = [entry, ...current.filter((item) => !sameEntry(entry, item))].slice(
    0,
    HISTORY_LIMIT,
  );
  if (writeEntries(HISTORY_KEY, next)) notifyLibraryChanged();
}

async function activeProfileId() {
  await initializeLocalDatabase();
  // Use session mode from localStorage to determine active profile
  // This matches the behavior of useProfiles() hook
  if (typeof window !== "undefined") {
    const mode = window.localStorage.getItem("streamplus:session-mode");
    if (mode === "kids") return "kids-session";
  }
  const profileId = await getLocalActiveProfile();
  if (profileId) return profileId;
  // No active profile set yet - default to standard-session
  await setLocalActiveProfile("standard-session");
  return "standard-session";
}

const toContentId = (entry: Pick<LibraryEntry, "mediaId" | "mediaType">) =>
  `${entry.mediaType}:${entry.mediaId}`;

export async function loadWatchlist(): Promise<WatchlistState> {
  const profileId = await activeProfileId();
  if (!profileId) return { status: "ready", items: [] };
  const rows = await listLocalMyList(profileId);
  return {
    status: "ready",
    items: rows.map((row) => ({
      mediaId: row.contentId.split(":").slice(1).join(":"),
      mediaType: row.mediaType,
      title: row.title,
      posterPath: row.posterPath,
    })),
  };
}

export async function addToWatchlist(entry: LibraryEntry): Promise<boolean> {
  const profileId = await activeProfileId();
  if (!profileId) return false;
  await saveLocalMyList({
    profileId,
    contentId: toContentId(entry),
    mediaType: entry.mediaType,
    title: entry.title,
    ...(entry.posterPath ? { posterPath: entry.posterPath } : {}),
    addedAt: Date.now(),
  });
  notifyLibraryChanged();
  return true;
}

export async function removeFromWatchlist(
  entry: Pick<LibraryEntry, "mediaId" | "mediaType">,
): Promise<boolean> {
  const profileId = await activeProfileId();
  if (!profileId) return false;
  await removeLocalMyList(profileId, toContentId(entry));
  notifyLibraryChanged();
  return true;
}

export async function recordWatch(entry: LibraryEntry, progress = 0): Promise<void> {
  const profileId = await activeProfileId();
  if (!profileId) return;
  await saveLocalHistory({
    profileId,
    contentId: toContentId(entry),
    mediaType: entry.mediaType,
    title: entry.title,
    ...(entry.posterPath ? { posterPath: entry.posterPath } : {}),
    progress,
    updatedAt: Date.now(),
  });
  notifyLibraryChanged();
}

export async function loadHistory(): Promise<LibraryEntry[]> {
  const profileId = await activeProfileId();
  if (!profileId) return [];
  const rows = await listLocalHistory(profileId);
  return rows.map((row) => ({
    mediaId: row.contentId.split(":").slice(1).join(":"),
    mediaType: row.mediaType,
    title: row.title,
    posterPath: row.posterPath,
    progress: row.progress,
  }));
}

export async function loadResumeWatching(): Promise<LibraryEntry[]> {
  const profileId = await activeProfileId();
  if (!profileId) return [];
  const rows = await listLocalHistory(profileId);
  return rows
    .filter((row) => (row.progress ?? 0) >= 10)
    .slice(0, 12)
    .map((row) => ({
      mediaId: row.contentId.split(":").slice(1).join(":"),
      mediaType: row.mediaType,
      title: row.title,
      posterPath: row.posterPath,
      progress: row.progress,
    }));
}

export async function removeFromHistory(mediaId: string, mediaType: MediaKind): Promise<boolean> {
  const profileId = await activeProfileId();
  if (!profileId) return false;
  await removeLocalHistory(profileId, `${mediaType}:${mediaId}`);
  notifyLibraryChanged();
  return true;
}

export async function clearHistory(): Promise<boolean> {
  const profileId = await activeProfileId();
  if (!profileId) return false;
  await clearLocalHistory(profileId);
  notifyLibraryChanged();
  return true;
}

export async function loadLiveFavorites(): Promise<LiveFavoritesState> {
  const profileId = await activeProfileId();
  if (!profileId) return { status: "ready", items: [] };
  const rows = await listLocalLiveFavorites(profileId);
  return {
    status: "ready",
    items: rows.map((row) => ({
      channelId: row.channelId,
      channelName: row.channelName,
      channelLogo: row.channelLogo,
      channelUrl: row.channelUrl,
      channelCategories: row.channelCategories,
      channelCountry: row.channelCountry,
    })),
  };
}

export async function addToLiveFavorites(entry: LiveFavoriteEntry): Promise<boolean> {
  const profileId = await activeProfileId();
  if (!profileId) return false;
  await saveLocalLiveFavorite({
    profileId,
    channelId: entry.channelId,
    channelName: entry.channelName,
    ...(entry.channelLogo ? { channelLogo: entry.channelLogo } : {}),
    channelUrl: entry.channelUrl,
    channelCategories: entry.channelCategories,
    ...(entry.channelCountry ? { channelCountry: entry.channelCountry } : {}),
    addedAt: Date.now(),
  });
  notifyLibraryChanged();
  return true;
}

export async function removeFromLiveFavorites(channelId: string): Promise<boolean> {
  const profileId = await activeProfileId();
  if (!profileId) return false;
  await removeLocalLiveFavorite(profileId, channelId);
  notifyLibraryChanged();
  return true;
}
