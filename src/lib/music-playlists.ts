import type { MusicTrack } from "./music-types";

export type MusicPlaylist = {
  id: string;
  profileId: string;
  name: string;
  description: string;
  coverUrl?: string;
  trackIds: string[];
  /** Full track snapshots stored alongside the playlist so the list renders
   *  without a network round-trip for every track id. */
  tracks: MusicTrack[];
  createdAt: number;
  updatedAt: number;
};

const DB_NAME = "streamplus-music-playlists";
const DB_VERSION = 1;
const PLAYLIST_STORE = "playlists";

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
        if (!db.objectStoreNames.contains(PLAYLIST_STORE)) {
          const store = db.createObjectStore(PLAYLIST_STORE, { keyPath: "id" });
          store.createIndex("profileId", "profileId");
          store.createIndex("updatedAt", "updatedAt");
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("Unable to open IndexedDB"));
    });
  }

  return databasePromise;
};

export const listPlaylists = async (profileId: string): Promise<MusicPlaylist[]> => {
  const db = await openDatabase();
  const rows = await requestResult<MusicPlaylist[]>(
    db
      .transaction(PLAYLIST_STORE, "readonly")
      .objectStore(PLAYLIST_STORE)
      .index("profileId")
      .getAll(profileId),
  );
  return rows.sort((a, b) => b.updatedAt - a.updatedAt);
};

export const getPlaylist = async (id: string): Promise<MusicPlaylist | undefined> => {
  const db = await openDatabase();
  return requestResult<MusicPlaylist | undefined>(
    db.transaction(PLAYLIST_STORE, "readonly").objectStore(PLAYLIST_STORE).get(id),
  );
};

export const createPlaylist = async (
  profileId: string,
  name: string,
  description = "",
  coverUrl?: string,
): Promise<MusicPlaylist> => {
  const now = Date.now();
  const playlist: MusicPlaylist = {
    id: makeId(),
    profileId,
    name: name.trim().slice(0, 60) || "My Playlist",
    description: description.slice(0, 300),
    trackIds: [],
    tracks: [],
    createdAt: now,
    updatedAt: now,
    ...(coverUrl ? { coverUrl } : {}),
  };
  const db = await openDatabase();
  const transaction = db.transaction(PLAYLIST_STORE, "readwrite");
  transaction.objectStore(PLAYLIST_STORE).put(playlist);
  await transactionDone(transaction);
  return playlist;
};

export const updatePlaylist = async (
  id: string,
  patch: Partial<Pick<MusicPlaylist, "name" | "description" | "coverUrl">>,
): Promise<MusicPlaylist | undefined> => {
  const db = await openDatabase();
  const transaction = db.transaction(PLAYLIST_STORE, "readwrite");
  const store = transaction.objectStore(PLAYLIST_STORE);
  const existing = await requestResult<MusicPlaylist | undefined>(store.get(id));
  if (!existing) return undefined;
  const updated: MusicPlaylist = {
    ...existing,
    ...patch,
    name:
      patch.name !== undefined ? patch.name.trim().slice(0, 60) || existing.name : existing.name,
    description:
      patch.description !== undefined ? patch.description.slice(0, 300) : existing.description,
    updatedAt: Date.now(),
  };
  store.put(updated);
  await transactionDone(transaction);
  return updated;
};

export const deletePlaylist = async (id: string): Promise<void> => {
  const db = await openDatabase();
  const transaction = db.transaction(PLAYLIST_STORE, "readwrite");
  transaction.objectStore(PLAYLIST_STORE).delete(id);
  await transactionDone(transaction);
};

export const addTracksToPlaylist = async (
  id: string,
  tracks: MusicTrack[],
): Promise<MusicPlaylist | undefined> => {
  if (tracks.length === 0) return getPlaylist(id);
  const db = await openDatabase();
  const transaction = db.transaction(PLAYLIST_STORE, "readwrite");
  const store = transaction.objectStore(PLAYLIST_STORE);
  const existing = await requestResult<MusicPlaylist | undefined>(store.get(id));
  if (!existing) return undefined;
  const known = new Set(existing.trackIds);
  const fresh = tracks.filter((track) => !known.has(track.id));
  if (fresh.length === 0) return existing;
  const updated: MusicPlaylist = {
    ...existing,
    trackIds: [...existing.trackIds, ...fresh.map((t) => t.id)],
    tracks: [...existing.tracks, ...fresh],
    updatedAt: Date.now(),
  };
  store.put(updated);
  await transactionDone(transaction);
  return updated;
};

export const removeTrackFromPlaylist = async (
  id: string,
  trackId: string,
): Promise<MusicPlaylist | undefined> => {
  const db = await openDatabase();
  const transaction = db.transaction(PLAYLIST_STORE, "readwrite");
  const store = transaction.objectStore(PLAYLIST_STORE);
  const existing = await requestResult<MusicPlaylist | undefined>(store.get(id));
  if (!existing) return undefined;
  const index = existing.trackIds.indexOf(trackId);
  if (index === -1) return existing;
  const updated: MusicPlaylist = {
    ...existing,
    trackIds: existing.trackIds.filter((tid) => tid !== trackId),
    tracks: existing.tracks.filter((track) => track.id !== trackId),
    updatedAt: Date.now(),
  };
  store.put(updated);
  await transactionDone(transaction);
  return updated;
};

export const moveTrackInPlaylist = async (
  id: string,
  fromIndex: number,
  toIndex: number,
): Promise<MusicPlaylist | undefined> => {
  const db = await openDatabase();
  const transaction = db.transaction(PLAYLIST_STORE, "readwrite");
  const store = transaction.objectStore(PLAYLIST_STORE);
  const existing = await requestResult<MusicPlaylist | undefined>(store.get(id));
  if (!existing) return undefined;
  const { trackIds, tracks } = existing;
  if (fromIndex < 0 || fromIndex >= trackIds.length) return existing;
  const clampedTo = Math.max(0, Math.min(toIndex, trackIds.length - 1));
  if (fromIndex === clampedTo) return existing;
  const nextTrackIds = [...trackIds];
  const nextTracks = [...tracks];
  const [movedId] = nextTrackIds.splice(fromIndex, 1);
  const [movedTrack] = nextTracks.splice(fromIndex, 1);
  nextTrackIds.splice(clampedTo, 0, movedId!);
  nextTracks.splice(clampedTo, 0, movedTrack!);
  const updated: MusicPlaylist = {
    ...existing,
    trackIds: nextTrackIds,
    tracks: nextTracks,
    updatedAt: Date.now(),
  };
  store.put(updated);
  await transactionDone(transaction);
  return updated;
};
