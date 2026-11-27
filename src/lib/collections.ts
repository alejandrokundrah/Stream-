import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useProfiles } from "./profiles-supabase";

/**
 * Collections are lists the viewer builds themselves ("Horror", "Date night"…) out of movies and
 * series. They belong to the active profile and are kept on this device, like the music playlists.
 */

export type CollectionItem = {
  mediaId: string;
  mediaType: "movie" | "tv";
  title: string;
  /** A TMDB poster path or a full image URL. */
  posterPath: string | null;
};

export type Collection = {
  id: string;
  name: string;
  items: CollectionItem[];
  createdAt: number;
  updatedAt: number;
};

export const MAX_COLLECTION_NAME = 30;
export const MAX_COLLECTIONS = 30;

const CHANGED_EVENT = "streamplus:collections-changed";
const EMPTY: Collection[] = [];
const storageKey = (profileId: string) => `streamplus:collections:${profileId}`;

/** Used when browser storage is unavailable, so collections still work until the app closes. */
const memory = new Map<string, Collection[]>();
/** Parsed lists by profile, so an unchanged value keeps the same identity between renders. */
const parsed = new Map<string, { raw: string; value: Collection[] }>();

const makeId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const itemKey = (item: Pick<CollectionItem, "mediaId" | "mediaType">) =>
  `${item.mediaType}:${item.mediaId}`;

function isCollection(value: unknown): value is Collection {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<Collection>;
  return typeof row.id === "string" && typeof row.name === "string" && Array.isArray(row.items);
}

function readCollections(profileId: string): Collection[] {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(storageKey(profileId));
  } catch {
    return memory.get(profileId) ?? EMPTY;
  }
  if (!raw) return memory.get(profileId) ?? EMPTY;
  const hit = parsed.get(profileId);
  if (hit && hit.raw === raw) return hit.value;
  let value = EMPTY;
  try {
    const data: unknown = JSON.parse(raw);
    if (Array.isArray(data)) value = data.filter(isCollection);
  } catch {
    // A damaged value is treated as "no collections" rather than breaking the screen.
  }
  parsed.set(profileId, { raw, value });
  return value;
}

function writeCollections(profileId: string, list: Collection[]) {
  memory.set(profileId, list);
  try {
    window.localStorage.setItem(storageKey(profileId), JSON.stringify(list));
  } catch {
    // Kept in memory only.
  }
  window.dispatchEvent(new Event(CHANGED_EVENT));
}

function update(profileId: string, change: (list: Collection[]) => Collection[]) {
  writeCollections(profileId, change(readCollections(profileId)));
}

function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, " ").slice(0, MAX_COLLECTION_NAME);
}

export function createCollection(profileId: string, name: string): Collection | null {
  const clean = cleanName(name);
  const list = readCollections(profileId);
  if (!clean || list.length >= MAX_COLLECTIONS) return null;
  const now = Date.now();
  const created: Collection = {
    id: makeId(),
    name: clean,
    items: [],
    createdAt: now,
    updatedAt: now,
  };
  writeCollections(profileId, [created, ...list]);
  return created;
}

export function renameCollection(profileId: string, id: string, name: string): boolean {
  const clean = cleanName(name);
  if (!clean) return false;
  update(profileId, (list) =>
    list.map((c) => (c.id === id ? { ...c, name: clean, updatedAt: Date.now() } : c)),
  );
  return true;
}

export function deleteCollection(profileId: string, id: string) {
  update(profileId, (list) => list.filter((c) => c.id !== id));
}

export function addToCollection(profileId: string, id: string, item: CollectionItem) {
  update(profileId, (list) =>
    list.map((c) =>
      c.id !== id || c.items.some((i) => itemKey(i) === itemKey(item))
        ? c
        : { ...c, items: [item, ...c.items], updatedAt: Date.now() },
    ),
  );
}

export function removeFromCollection(
  profileId: string,
  id: string,
  item: Pick<CollectionItem, "mediaId" | "mediaType">,
) {
  update(profileId, (list) =>
    list.map((c) =>
      c.id === id
        ? {
            ...c,
            items: c.items.filter((i) => itemKey(i) !== itemKey(item)),
            updatedAt: Date.now(),
          }
        : c,
    ),
  );
}

export function collectionHas(
  collection: Collection,
  item: Pick<CollectionItem, "mediaId" | "mediaType">,
): boolean {
  return collection.items.some((i) => itemKey(i) === itemKey(item));
}

/** The active profile's collections, newest first, with the actions that change them. */
export function useCollections() {
  const { activeProfile } = useProfiles();
  const profileId = activeProfile.id;

  const subscribe = useCallback((notify: () => void) => {
    window.addEventListener(CHANGED_EVENT, notify);
    window.addEventListener("storage", notify);
    return () => {
      window.removeEventListener(CHANGED_EVENT, notify);
      window.removeEventListener("storage", notify);
    };
  }, []);

  const collections = useSyncExternalStore(
    subscribe,
    () => readCollections(profileId),
    () => EMPTY,
  );

  const actions = useMemo(
    () => ({
      create: (name: string) => createCollection(profileId, name),
      rename: (id: string, name: string) => renameCollection(profileId, id, name),
      remove: (id: string) => deleteCollection(profileId, id),
      add: (id: string, item: CollectionItem) => addToCollection(profileId, id, item),
      removeItem: (id: string, item: Pick<CollectionItem, "mediaId" | "mediaType">) =>
        removeFromCollection(profileId, id, item),
      toggle: (id: string, item: CollectionItem) => {
        const target = readCollections(profileId).find((c) => c.id === id);
        if (!target) return;
        if (collectionHas(target, item)) removeFromCollection(profileId, id, item);
        else addToCollection(profileId, id, item);
      },
    }),
    [profileId],
  );

  return { collections, canCreate: collections.length < MAX_COLLECTIONS, ...actions };
}
