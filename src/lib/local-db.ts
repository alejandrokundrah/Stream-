export type LocalProfileRecord = {
  id: string;
  name: string;
  avatar: string;
  isKids: boolean;
  /** Preference saved from the Create Profile screen. There is no Group Watch feature behind it yet. */
  groupWatch?: boolean;
  createdAt: number;
  lastActiveAt: number;
};

export type LocalHistoryRecord = {
  id: string;
  profileId: string;
  contentId: string;
  mediaType: "movie" | "tv";
  title: string;
  posterPath?: string;
  progress: number;
  updatedAt: number;
};

export type LocalMyListRecord = {
  id: string;
  profileId: string;
  contentId: string;
  mediaType: "movie" | "tv";
  title: string;
  posterPath?: string;
  addedAt: number;
};

export type ProfileSettingsRecord = {
  profileId: string;
  autoplayNextEpisode: boolean;
  autoplayPreviews: boolean;
  skipIntro: boolean;
  skipRecap: boolean;
  videoQuality: "auto" | "low" | "medium" | "high";
  wifiOnlyStreaming: boolean;
  dataSaver: boolean;
  playbackSpeed: number;
  subtitles: "off" | "auto" | "always";
  subtitleLanguage: string;
  audioLanguage: string;
  interfaceLanguage: string;
  contentLanguage: string;
  subtitleSize: "S" | "M" | "L" | "XL";
  subtitleColor: "white" | "yellow" | "cyan";
  subtitleBackground: "none" | "box" | "shadow";
  subtitleEdge: "none" | "outline" | "raised";
  audioDescription: boolean;
  maturityLevel: "kids" | "teens" | "adults";
  requirePinToSwitch: boolean;
  profileLocked: boolean;
  blockedTitles: string[];
  theme: "dark" | "light" | "system" | "spectrum";
  accent: "red" | "blue" | "purple" | "green" | "orange";
  reduceMotion: boolean;
  gridDensity: "comfortable" | "compact";
  notifyNewReleases: boolean;
  notifyRecommendations: boolean;
  notifyContinueWatching: boolean;
  downloadQuality: "standard" | "high";
  downloadWifiOnly: boolean;
  hiddenContinueWatching: string[];
  matureContent: boolean;
  /** Name shown in the Home greeting. Empty means use the generic greeting. */
  displayName: string;
  updatedAt: number;
};

export type AppSettingsRecord = {
  key: "app";
  theme: "dark" | "light" | "system" | "spectrum";
  accent: "red" | "blue" | "purple" | "green" | "orange";
  storageDownloads: number;
  storageCache: number;
  updatedAt: number;
};

export type LiveFavoritesRecord = {
  id: string;
  profileId: string;
  channelId: string;
  channelName: string;
  channelLogo?: string;
  channelUrl: string;
  channelCategories: string[];
  channelCountry?: string;
  addedAt: number;
};

type MetaRecord = { key: string; value: unknown };

const DB_NAME = "streamplus-local";
const DB_VERSION = 3;
const PROFILE_STORE = "profiles";
const HISTORY_STORE = "watch_history";
const MY_LIST_STORE = "my_list";
const LIVE_FAVORITES_STORE = "live_favorites";
const META_STORE = "meta";
const PROFILE_SETTINGS_STORE = "profile_settings";
const APP_SETTINGS_STORE = "app_settings";

let databasePromise: Promise<IDBDatabase> | null = null;

const makeId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const requestResult = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });

const transactionDone = (transaction: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error("IndexedDB transaction failed"));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error("IndexedDB transaction aborted"));
  });

const openDatabase = () => {
  if (typeof window === "undefined" || !window.indexedDB) {
    return Promise.reject(new Error("IndexedDB is not available in this browser"));
  }

  if (!databasePromise) {
    databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        const profiles = db.objectStoreNames.contains(PROFILE_STORE)
          ? request.transaction!.objectStore(PROFILE_STORE)
          : db.createObjectStore(PROFILE_STORE, { keyPath: "id" });
        if (!profiles.indexNames.contains("createdAt"))
          profiles.createIndex("createdAt", "createdAt");
        if (!profiles.indexNames.contains("lastActiveAt"))
          profiles.createIndex("lastActiveAt", "lastActiveAt");

        const history = db.objectStoreNames.contains(HISTORY_STORE)
          ? request.transaction!.objectStore(HISTORY_STORE)
          : db.createObjectStore(HISTORY_STORE, { keyPath: "id" });
        if (!history.indexNames.contains("profileId"))
          history.createIndex("profileId", "profileId");
        if (!history.indexNames.contains("profileContent"))
          history.createIndex("profileContent", ["profileId", "contentId"], { unique: true });

        const myList = db.objectStoreNames.contains(MY_LIST_STORE)
          ? request.transaction!.objectStore(MY_LIST_STORE)
          : db.createObjectStore(MY_LIST_STORE, { keyPath: "id" });
        if (!myList.indexNames.contains("profileId")) myList.createIndex("profileId", "profileId");
        if (!myList.indexNames.contains("profileContent"))
          myList.createIndex("profileContent", ["profileId", "contentId"], { unique: true });

        if (!db.objectStoreNames.contains(LIVE_FAVORITES_STORE)) {
          const liveFavorites = db.createObjectStore(LIVE_FAVORITES_STORE, { keyPath: "id" });
          if (!liveFavorites.indexNames.contains("profileId"))
            liveFavorites.createIndex("profileId", "profileId");
          if (!liveFavorites.indexNames.contains("profileChannel"))
            liveFavorites.createIndex("profileChannel", ["profileId", "channelId"], {
              unique: true,
            });
        }

        if (!db.objectStoreNames.contains(META_STORE))
          db.createObjectStore(META_STORE, { keyPath: "key" });
        if (!db.objectStoreNames.contains(PROFILE_SETTINGS_STORE)) {
          const settings = db.createObjectStore(PROFILE_SETTINGS_STORE, { keyPath: "profileId" });
          settings.createIndex("updatedAt", "updatedAt");
        }
        if (!db.objectStoreNames.contains(APP_SETTINGS_STORE))
          db.createObjectStore(APP_SETTINGS_STORE, { keyPath: "key" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("Unable to open IndexedDB"));
    });
  }

  return databasePromise;
};

const readAll = async <T>(storeName: string) => {
  const db = await openDatabase();
  return requestResult<T[]>(db.transaction(storeName, "readonly").objectStore(storeName).getAll());
};

const getMeta = async <T>(key: string, fallback: T): Promise<T> => {
  const db = await openDatabase();
  const record = await requestResult<MetaRecord | undefined>(
    db.transaction(META_STORE, "readonly").objectStore(META_STORE).get(key),
  );
  return (record?.value as T | undefined) ?? fallback;
};

const setMeta = async (key: string, value: unknown) => {
  const db = await openDatabase();
  const transaction = db.transaction(META_STORE, "readwrite");
  transaction.objectStore(META_STORE).put({ key, value } satisfies MetaRecord);
  await transactionDone(transaction);
};

const readJson = <T>(key: string, fallback: T): T => {
  try {
    const value = window.localStorage.getItem(key);
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
};

const migrateLegacyStorage = async () => {
  if (
    (await getMeta("legacyMigrationComplete", false)) &&
    (await getMeta("appSettingsMigrationComplete", false))
  )
    return;

  const existingProfiles = await readAll<LocalProfileRecord>(PROFILE_STORE);
  let profiles = existingProfiles;
  if (!profiles.length) {
    type LegacyProfile = { id?: string; name?: string; image?: string; isKids?: boolean };
    const legacyState = readJson<LegacyProfile[] | { profiles?: LegacyProfile[] }>(
      "streamplus:profiles",
      [],
    );
    const legacyProfiles = Array.isArray(legacyState) ? legacyState : (legacyState.profiles ?? []);
    const legacyIdentity = readJson<LegacyProfile | null>("streamplus:profile:identity", null);
    const now = Date.now();
    const sourceProfiles: LegacyProfile[] = legacyProfiles.length
      ? legacyProfiles
      : legacyIdentity
        ? [legacyIdentity]
        : [];
    profiles = sourceProfiles.map((profile, index) => ({
      id: profile.id ?? makeId(),
      name: (profile.name ?? `Profile ${index + 1}`).trim().slice(0, 20) || `Profile ${index + 1}`,
      avatar: profile.image ?? "avatar-blue",
      isKids: Boolean(profile.isKids),
      createdAt: now + index,
      lastActiveAt: now,
    }));

    if (profiles.length) {
      const db = await openDatabase();
      const transaction = db.transaction(PROFILE_STORE, "readwrite");
      profiles.forEach((profile) => transaction.objectStore(PROFILE_STORE).put(profile));
      await transactionDone(transaction);
    }
  }

  const activeId =
    window.localStorage.getItem("streamplus:active-profile") ?? profiles[0]?.id ?? null;
  if (activeId) await setMeta("activeProfileId", activeId);

  const targetProfileId = activeId ?? profiles[0]?.id;
  if (targetProfileId) {
    const legacyHistory = readJson<
      Array<{ mediaId?: string; mediaType?: "movie" | "tv"; title?: string; posterPath?: string }>
    >("streamplus:history", []);
    const legacyList = readJson<
      Array<{ mediaId?: string; mediaType?: "movie" | "tv"; title?: string; posterPath?: string }>
    >("streamplus:watchlist", []);
    const db = await openDatabase();
    const transaction = db.transaction([HISTORY_STORE, MY_LIST_STORE], "readwrite");
    legacyHistory.forEach((entry) => {
      if (!entry.mediaId || !entry.mediaType || !entry.title) return;
      transaction.objectStore(HISTORY_STORE).put({
        id: makeId(),
        profileId: targetProfileId,
        contentId: `${entry.mediaType}:${entry.mediaId}`,
        mediaType: entry.mediaType,
        title: entry.title,
        ...(entry.posterPath ? { posterPath: entry.posterPath } : {}),
        progress: 0,
        updatedAt: Date.now(),
      } satisfies LocalHistoryRecord);
    });
    legacyList.forEach((entry) => {
      if (!entry.mediaId || !entry.mediaType || !entry.title) return;
      transaction.objectStore(MY_LIST_STORE).put({
        id: makeId(),
        profileId: targetProfileId,
        contentId: `${entry.mediaType}:${entry.mediaId}`,
        mediaType: entry.mediaType,
        title: entry.title,
        ...(entry.posterPath ? { posterPath: entry.posterPath } : {}),
        addedAt: Date.now(),
      } satisfies LocalMyListRecord);
    });
    await transactionDone(transaction);
  }

  const legacyApp = readJson<{ darkMode?: boolean }>("streamplus:settings", {});
  const appDatabase = await openDatabase();
  const appTransaction = appDatabase.transaction(APP_SETTINGS_STORE, "readwrite");
  const existingApp = await requestResult<AppSettingsRecord | undefined>(
    appTransaction.objectStore(APP_SETTINGS_STORE).get("app"),
  );
  if (!existingApp) {
    appTransaction.objectStore(APP_SETTINGS_STORE).put({
      key: "app",
      theme: legacyApp.darkMode === false ? "light" : "dark",
      accent: "red",
      storageDownloads: 0,
      storageCache: 0,
      updatedAt: Date.now(),
    } satisfies AppSettingsRecord);
  }
  await transactionDone(appTransaction);
  await setMeta("appSettingsMigrationComplete", true);

  await setMeta("legacyMigrationComplete", true);
};

/**
 * The app used to have exactly two fixed profiles and recreated them on every start. Profiles can
 * now be added, renamed and deleted, so the two starter profiles are only created when the device
 * has none at all. Anything the person deleted stays deleted.
 */
async function ensureStarterProfiles() {
  const db = await openDatabase();
  const existingProfiles = await requestResult<LocalProfileRecord[]>(
    db.transaction(PROFILE_STORE, "readonly").objectStore(PROFILE_STORE).getAll(),
  );
  if (existingProfiles.length > 0) return;
  const now = Date.now();
  const starterProfiles: LocalProfileRecord[] = [
    {
      id: "standard-session",
      name: "Standard",
      avatar: "avatar-blue",
      isKids: false,
      createdAt: now,
      lastActiveAt: now,
    },
    {
      id: "kids-session",
      name: "Kids Mode",
      avatar: "avatar-kids",
      isKids: true,
      createdAt: now + 1,
      lastActiveAt: now + 1,
    },
  ];
  const transaction = db.transaction(PROFILE_STORE, "readwrite");
  starterProfiles.forEach((profile) => transaction.objectStore(PROFILE_STORE).put(profile));
  await transactionDone(transaction);
}

const ACTIVE_PROFILE_KEY = "streamplus:active-profile";
const SESSION_MODE_KEY = "streamplus:session-mode";
const PROFILE_MODEL_KEY = "streamplus:profile-model";

/**
 * Before profiles were selectable, "Kids Mode" was a flag in localStorage (`session-mode`) and the
 * profile id was derived from it. Carry that choice over once, then stop reading the old flag so a
 * stale "kids" can never override the profile the person picks later.
 */
function migrateSessionMode() {
  if (typeof window === "undefined") return;
  try {
    if (window.localStorage.getItem(PROFILE_MODEL_KEY) === "2") return;
    if (window.localStorage.getItem(SESSION_MODE_KEY) === "kids") {
      window.localStorage.setItem(ACTIVE_PROFILE_KEY, "kids-session");
    }
    window.localStorage.removeItem(SESSION_MODE_KEY);
    window.localStorage.setItem(PROFILE_MODEL_KEY, "2");
  } catch {
    // Storage disabled: the app starts on the default profile.
  }
}

export const initializeLocalDatabase = async () => {
  await openDatabase();
  await migrateLegacyStorage();
  await ensureStarterProfiles();
  migrateSessionMode();
};

export const listLocalProfiles = () => readAll<LocalProfileRecord>(PROFILE_STORE);

export const saveLocalProfile = async (profile: LocalProfileRecord) => {
  const db = await openDatabase();
  const transaction = db.transaction(PROFILE_STORE, "readwrite");
  transaction.objectStore(PROFILE_STORE).put(profile);
  await transactionDone(transaction);
};

export const setLocalActiveProfile = async (profileId: string) => {
  try {
    window.localStorage.setItem(ACTIVE_PROFILE_KEY, profileId);
  } catch {
    // The IndexedDB copy below still records the choice.
  }
  await setMeta("activeProfileId", profileId);
};

export const getLocalActiveProfile = () => getMeta<string | null>("activeProfileId", null);

/**
 * The profile everything is saved under. localStorage is read first because it is what the
 * profile switcher writes synchronously; IndexedDB is the fallback. A stored id that no longer
 * exists (the profile was deleted) falls back to the first non-Kids profile.
 */
export const resolveActiveProfileId = async (): Promise<string> => {
  const profiles = await listLocalProfiles();
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(ACTIVE_PROFILE_KEY);
  } catch {
    stored = null;
  }
  const metaId = stored ? null : await getLocalActiveProfile();
  const wanted = stored ?? metaId;
  const match =
    profiles.find((profile) => profile.id === wanted) ??
    [...profiles].sort((a, b) => a.createdAt - b.createdAt).find((profile) => !profile.isKids) ??
    profiles[0];
  return match?.id ?? "standard-session";
};

export const deleteLocalProfile = async (profileId: string) => {
  const db = await openDatabase();
  const transaction = db.transaction(
    [PROFILE_STORE, HISTORY_STORE, MY_LIST_STORE, PROFILE_SETTINGS_STORE, LIVE_FAVORITES_STORE],
    "readwrite",
  );
  transaction.objectStore(PROFILE_STORE).delete(profileId);
  transaction.objectStore(PROFILE_SETTINGS_STORE).delete(profileId);
  const liveFavorites = transaction.objectStore(LIVE_FAVORITES_STORE);
  const liveRows = await requestResult<LiveFavoritesRecord[]>(
    liveFavorites.index("profileId").getAll(profileId),
  );
  liveRows.forEach((row) => liveFavorites.delete(row.id));
  const history = transaction.objectStore(HISTORY_STORE);
  const historyRows = await requestResult<LocalHistoryRecord[]>(
    history.index("profileId").getAll(profileId),
  );
  historyRows.forEach((row) => history.delete(row.id));
  const myList = transaction.objectStore(MY_LIST_STORE);
  const listRows = await requestResult<LocalMyListRecord[]>(
    myList.index("profileId").getAll(profileId),
  );
  listRows.forEach((row) => myList.delete(row.id));
  await transactionDone(transaction);
};

export const listLocalHistory = async (profileId: string) => {
  const db = await openDatabase();
  const rows = await requestResult<LocalHistoryRecord[]>(
    db
      .transaction(HISTORY_STORE, "readonly")
      .objectStore(HISTORY_STORE)
      .index("profileId")
      .getAll(profileId),
  );
  return rows.sort((a, b) => b.updatedAt - a.updatedAt);
};

export const saveLocalHistory = async (entry: Omit<LocalHistoryRecord, "id">) => {
  const db = await openDatabase();
  const transaction = db.transaction(HISTORY_STORE, "readwrite");
  const store = transaction.objectStore(HISTORY_STORE);
  const existing = await requestResult<LocalHistoryRecord | undefined>(
    store.index("profileContent").get([entry.profileId, entry.contentId]),
  );
  store.put({ ...entry, id: existing?.id ?? makeId() });
  await transactionDone(transaction);
};

export const removeLocalHistory = async (profileId: string, contentId: string) => {
  const db = await openDatabase();
  const transaction = db.transaction(HISTORY_STORE, "readwrite");
  const store = transaction.objectStore(HISTORY_STORE);
  const existing = await requestResult<LocalHistoryRecord | undefined>(
    store.index("profileContent").get([profileId, contentId]),
  );
  if (existing) store.delete(existing.id);
  await transactionDone(transaction);
};

export const clearLocalHistory = async (profileId: string) => {
  const db = await openDatabase();
  const transaction = db.transaction(HISTORY_STORE, "readwrite");
  const store = transaction.objectStore(HISTORY_STORE);
  const rows = await requestResult<LocalHistoryRecord[]>(
    store.index("profileId").getAll(profileId),
  );
  rows.forEach((row) => store.delete(row.id));
  await transactionDone(transaction);
};

export const listLocalMyList = async (profileId: string) => {
  const db = await openDatabase();
  const rows = await requestResult<LocalMyListRecord[]>(
    db
      .transaction(MY_LIST_STORE, "readonly")
      .objectStore(MY_LIST_STORE)
      .index("profileId")
      .getAll(profileId),
  );
  return rows.sort((a, b) => b.addedAt - a.addedAt);
};

export const saveLocalMyList = async (entry: Omit<LocalMyListRecord, "id">) => {
  const db = await openDatabase();
  const transaction = db.transaction(MY_LIST_STORE, "readwrite");
  const store = transaction.objectStore(MY_LIST_STORE);
  const existing = await requestResult<LocalMyListRecord | undefined>(
    store.index("profileContent").get([entry.profileId, entry.contentId]),
  );
  store.put({ ...entry, id: existing?.id ?? makeId() });
  await transactionDone(transaction);
};

export const removeLocalMyList = async (profileId: string, contentId: string) => {
  const db = await openDatabase();
  const transaction = db.transaction(MY_LIST_STORE, "readwrite");
  const store = transaction.objectStore(MY_LIST_STORE);
  const existing = await requestResult<LocalMyListRecord | undefined>(
    store.index("profileContent").get([profileId, contentId]),
  );
  if (existing) store.delete(existing.id);
  await transactionDone(transaction);
};

export const listLocalLiveFavorites = async (profileId: string) => {
  const db = await openDatabase();
  const rows = await requestResult<LiveFavoritesRecord[]>(
    db
      .transaction(LIVE_FAVORITES_STORE, "readonly")
      .objectStore(LIVE_FAVORITES_STORE)
      .index("profileId")
      .getAll(profileId),
  );
  return rows.sort((a, b) => b.addedAt - a.addedAt);
};

export const saveLocalLiveFavorite = async (entry: Omit<LiveFavoritesRecord, "id">) => {
  const db = await openDatabase();
  const transaction = db.transaction(LIVE_FAVORITES_STORE, "readwrite");
  const store = transaction.objectStore(LIVE_FAVORITES_STORE);
  const existing = await requestResult<LiveFavoritesRecord | undefined>(
    store.index("profileChannel").get([entry.profileId, entry.channelId]),
  );
  store.put({ ...entry, id: existing?.id ?? makeId() });
  await transactionDone(transaction);
};

export const removeLocalLiveFavorite = async (profileId: string, channelId: string) => {
  const db = await openDatabase();
  const transaction = db.transaction(LIVE_FAVORITES_STORE, "readwrite");
  const store = transaction.objectStore(LIVE_FAVORITES_STORE);
  const existing = await requestResult<LiveFavoritesRecord | undefined>(
    store.index("profileChannel").get([profileId, channelId]),
  );
  if (existing) store.delete(existing.id);
  await transactionDone(transaction);
};

export const getLocalProfileSettings = async (profileId: string) => {
  const db = await openDatabase();
  return requestResult<ProfileSettingsRecord | undefined>(
    db
      .transaction(PROFILE_SETTINGS_STORE, "readonly")
      .objectStore(PROFILE_SETTINGS_STORE)
      .get(profileId),
  );
};

export const saveLocalProfileSettings = async (settings: ProfileSettingsRecord) => {
  const db = await openDatabase();
  const transaction = db.transaction(PROFILE_SETTINGS_STORE, "readwrite");
  transaction.objectStore(PROFILE_SETTINGS_STORE).put(settings);
  await transactionDone(transaction);
};

export const getLocalAppSettings = async () => {
  const db = await openDatabase();
  return requestResult<AppSettingsRecord | undefined>(
    db.transaction(APP_SETTINGS_STORE, "readonly").objectStore(APP_SETTINGS_STORE).get("app"),
  );
};

export const saveLocalAppSettings = async (settings: AppSettingsRecord) => {
  const db = await openDatabase();
  const transaction = db.transaction(APP_SETTINGS_STORE, "readwrite");
  transaction.objectStore(APP_SETTINGS_STORE).put(settings);
  await transactionDone(transaction);
};

export const getLocalSetting = getMeta;
export const setLocalSetting = setMeta;
