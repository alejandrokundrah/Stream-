import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { supabase } from "./supabase";
import { useProfiles } from "./profiles-supabase";

/**
 * Collections are lists the viewer builds themselves ("Horror", "Date night"…) out of movies and
 * series. They belong to the active profile. They are cached on this device and mirrored to the
 * `collections` table, so they follow the person to their other devices. Every sync step swallows
 * its errors, so collections keep working offline, signed out, or before the table exists.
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
  /** Last change, in ms. The newer copy wins when devices sync. */
  updatedAt: number;
  /** True once this collection has reached the account (so a missing remote copy means "deleted elsewhere"). */
  synced?: boolean | undefined;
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
  const before = readCollections(profileId);
  // Anything the change touched is new work for the account until it has been pushed.
  const after = change(before).map((c) => (before.includes(c) ? c : { ...c, synced: false }));
  writeCollections(profileId, after);
  for (const c of after) if (!before.includes(c)) void pushCollection(profileId, c);
  for (const c of before) {
    if (!after.some((x) => x.id === c.id)) void removeRemote(profileId, c.id);
  }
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
    synced: false,
  };
  writeCollections(profileId, [created, ...list]);
  void pushCollection(profileId, created);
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

// ---- account sync --------------------------------------------------------

const isProfileUuid = (id: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

type Row = {
  collection_id: string;
  name: string;
  items: CollectionItem[];
  created_at_ms: number;
  updated_at_ms: number;
};

const toRow = (profileId: string, c: Collection) => ({
  profile_id: profileId,
  collection_id: c.id,
  name: c.name,
  items: c.items,
  created_at_ms: c.createdAt,
  updated_at_ms: c.updatedAt,
});

const fromRow = (r: Row): Collection => ({
  id: r.collection_id,
  name: r.name,
  items: Array.isArray(r.items) ? r.items : [],
  createdAt: Number(r.created_at_ms),
  updatedAt: Number(r.updated_at_ms),
  synced: true,
});

/** The profile id when it is a real account profile and someone is signed in, otherwise null. */
async function accountProfile(profileId: string): Promise<string | null> {
  if (!isProfileUuid(profileId)) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session ? profileId : null;
  } catch {
    return null;
  }
}

async function pushCollection(profileId: string, collection: Collection) {
  try {
    const account = await accountProfile(profileId);
    if (!account) return;
    const { error } = await supabase
      .from("collections")
      .upsert(toRow(account, collection), { onConflict: "profile_id,collection_id" });
    if (error) return;
    // Remember it reached the account, as long as it has not been changed again meanwhile.
    const current = readCollections(profileId);
    const mine = current.find((c) => c.id === collection.id);
    if (mine && !mine.synced && mine.updatedAt === collection.updatedAt) {
      writeCollections(
        profileId,
        current.map((c) => (c.id === collection.id ? { ...c, synced: true } : c)),
      );
    }
  } catch {
    // Offline or table missing: it stays on this device and is pushed on the next sync.
  }
}

async function removeRemote(profileId: string, collectionId: string) {
  try {
    const account = await accountProfile(profileId);
    if (!account) return;
    await supabase
      .from("collections")
      .delete()
      .eq("profile_id", account)
      .eq("collection_id", collectionId);
  } catch {
    // Ignored: see pushCollection.
  }
}

const inFlight = new Map<string, Promise<void>>();
const lastSync = new Map<string, number>();
const SYNC_EVERY_MS = 30_000;

/** Pulls the account's collections, merges them with this device's, and pushes what is newer or new. */
export function syncCollections(profileId: string, force = false): Promise<void> {
  const running = inFlight.get(profileId);
  if (running) return running;
  if (!force && Date.now() - (lastSync.get(profileId) ?? 0) < SYNC_EVERY_MS) {
    return Promise.resolve();
  }
  const job = (async () => {
    try {
      const account = await accountProfile(profileId);
      if (!account) return;
      const { data, error } = await supabase.from("collections").select().eq("profile_id", account);
      if (error || !data) return;
      lastSync.set(profileId, Date.now());

      const remote = new Map((data as Row[]).map((r) => [r.collection_id, fromRow(r)]));
      // Read after the request, so a change made while it was running is merged, not lost.
      const local = readCollections(profileId);
      const merged: Collection[] = [];
      const toPush: Collection[] = [];

      for (const mine of local) {
        const theirs = remote.get(mine.id);
        remote.delete(mine.id);
        if (!theirs) {
          // Never uploaded: upload it. Uploaded before but gone now: deleted on another device.
          if (!mine.synced) {
            merged.push(mine);
            toPush.push(mine);
          }
          continue;
        }
        if (mine.updatedAt > theirs.updatedAt) {
          merged.push(mine);
          toPush.push(mine);
        } else {
          merged.push(theirs);
        }
      }
      merged.push(...remote.values());
      merged.sort((a, b) => b.createdAt - a.createdAt);

      if (JSON.stringify(merged) !== JSON.stringify(local)) writeCollections(profileId, merged);
      await Promise.all(toPush.map((c) => pushCollection(profileId, c)));
    } catch {
      // Ignored: the device copy is still correct.
    } finally {
      inFlight.delete(profileId);
    }
  })();
  inFlight.set(profileId, job);
  return job;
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

  useEffect(() => {
    void syncCollections(profileId);
  }, [profileId]);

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
