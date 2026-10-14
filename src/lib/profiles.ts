import { useEffect, useSyncExternalStore } from "react";
import { hasAdultPinSync, verifyAdultPin } from "./library";
import {
  deleteLocalProfile,
  initializeLocalDatabase,
  listLocalProfiles,
  resolveActiveProfileId,
  saveLocalProfile,
  setLocalActiveProfile,
  type LocalProfileRecord,
} from "./local-db";
import { getProfileSettings, updateProfileSettings } from "./settings";
import { hasProfilePin, removeProfilePin, verifyProfilePin } from "./profile-pin";

export type StreamProfile = {
  id: string;
  name: string;
  image: string;
  isKids: boolean;
  /** Saved from the Create Profile screen; no Group Watch feature reads it yet. */
  groupWatch: boolean;
  createdAt: number;
  lastActiveAt: number;
};

export type ProfileInput = Pick<StreamProfile, "name" | "image" | "isKids"> & {
  groupWatch?: boolean;
};

export type ProfileResult = { ok: true; profile: StreamProfile } | { ok: false; error: string };
export type ProfileActionResult = { ok: true } | { ok: false; error: string };

export const MAX_PROFILES = 5;
export const MAX_NAME_LENGTH = 20;

const PROFILE_EVENT = "streamplus:profiles-changed";
const ACTIVE_PROFILE_KEY = "streamplus:active-profile";

/** Shown until the saved profiles have loaded (and on the server), so the first render is stable. */
export const STANDARD_PROFILE: StreamProfile = {
  id: "standard-session",
  name: "Standard",
  image: "avatar-default",
  isKids: false,
  groupWatch: false,
  createdAt: 1,
  lastActiveAt: 1,
};

export const KIDS_PROFILE: StreamProfile = {
  id: "kids-session",
  name: "Kids Mode",
  image: "avatar-kids",
  isKids: true,
  groupWatch: false,
  createdAt: 2,
  lastActiveAt: 2,
};

/** Built-in avatars offered on the Create Profile screen (photos are uploaded separately). */
export const avatarOptions = [
  "avatar-default",
  "avatar-anonymous",
  "avatar-kids",
  "avatar-purple",
  "avatar-coral",
  "avatar-green",
  "avatar-gold",
];

/** The Choose Profile and Create Profile screens are full-screen: no tab bar or mini player. */
export function isProfileFlowPath(pathname: string): boolean {
  return (
    pathname === "/profiles" ||
    pathname.startsWith("/profiles/") ||
    pathname === "/signin" ||
    pathname === "/signup"
  );
}

const toProfile = (record: LocalProfileRecord): StreamProfile => ({
  id: record.id,
  name: record.name,
  image: record.avatar,
  isKids: record.isKids,
  groupWatch: Boolean(record.groupWatch),
  createdAt: record.createdAt,
  lastActiveAt: record.lastActiveAt,
});

const byCreated = (a: StreamProfile, b: StreamProfile) => a.createdAt - b.createdAt;

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/* ---------- shared store: every useProfiles() caller reads the same list ---------- */

type Snapshot = { profiles: StreamProfile[]; activeId: string; loaded: boolean };

const INITIAL_SNAPSHOT: Snapshot = {
  profiles: [STANDARD_PROFILE, KIDS_PROFILE],
  activeId: STANDARD_PROFILE.id,
  loaded: false,
};

let snapshot: Snapshot = INITIAL_SNAPSHOT;
const listeners = new Set<() => void>();

function setSnapshot(next: Snapshot) {
  if (
    next.loaded === snapshot.loaded &&
    next.activeId === snapshot.activeId &&
    JSON.stringify(next.profiles) === JSON.stringify(snapshot.profiles)
  )
    return;
  snapshot = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

let refreshQueue: Promise<void> = Promise.resolve();

/** Re-reads the profiles and the active id from this device. Calls run one after another. */
export function refreshProfiles(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  refreshQueue = refreshQueue
    .catch(() => undefined)
    .then(async () => {
      await initializeLocalDatabase();
      const [rows, activeId] = await Promise.all([listLocalProfiles(), resolveActiveProfileId()]);
      setSnapshot({ profiles: rows.map(toProfile).sort(byCreated), activeId, loaded: true });
    });
  return refreshQueue;
}

let started = false;
function startProfileSync() {
  if (started || typeof window === "undefined") return;
  started = true;
  // Another tab changed profiles or switched to a different one.
  window.addEventListener("storage", (event) => {
    if (event.key === ACTIVE_PROFILE_KEY || event.key === null) void refreshProfiles();
  });
  void refreshProfiles().catch(() => undefined);
}

function announceChange() {
  window.dispatchEvent(new Event(PROFILE_EVENT));
  // Watch history, My List and live favourites are per profile; their hooks reload on this.
  window.dispatchEvent(new Event("streamplus:library-changed"));
}

/* ---------- actions ---------- */

function validateName(name: string, others: StreamProfile[]): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Enter a profile name.";
  if (trimmed.length > MAX_NAME_LENGTH) return `Use ${MAX_NAME_LENGTH} characters or fewer.`;
  const lower = trimmed.toLowerCase();
  if (others.some((profile) => profile.name.trim().toLowerCase() === lower))
    return "Another profile already uses that name.";
  return null;
}

async function loadRows(): Promise<StreamProfile[]> {
  await initializeLocalDatabase();
  return (await listLocalProfiles()).map(toProfile).sort(byCreated);
}

export async function createProfile(input: ProfileInput): Promise<ProfileResult> {
  const rows = await loadRows();
  if (rows.length >= MAX_PROFILES)
    return { ok: false, error: `You can have up to ${MAX_PROFILES} profiles.` };
  const error = validateName(input.name, rows);
  if (error) return { ok: false, error };

  const now = Date.now();
  const record: LocalProfileRecord = {
    id: newId(),
    name: input.name.trim(),
    avatar: input.image,
    isKids: input.isKids,
    groupWatch: Boolean(input.groupWatch),
    createdAt: now,
    lastActiveAt: now,
  };
  await saveLocalProfile(record);
  // The Home greeting reads this name ("Hi, Moon").
  await updateProfileSettings(record.id, { displayName: record.name });
  await refreshProfiles();
  announceChange();
  return { ok: true, profile: toProfile(record) };
}

export async function updateProfile(
  id: string,
  patch: Partial<ProfileInput>,
): Promise<ProfileResult> {
  const rows = await loadRows();
  const current = rows.find((profile) => profile.id === id);
  if (!current) return { ok: false, error: "That profile no longer exists." };

  const nextName = patch.name !== undefined ? patch.name.trim() : current.name;
  const error = validateName(
    nextName,
    rows.filter((profile) => profile.id !== id),
  );
  if (error) return { ok: false, error };

  const nextKids = patch.isKids ?? current.isKids;
  if (
    nextKids &&
    !current.isKids &&
    rows.filter((profile) => !profile.isKids && profile.id !== id).length === 0
  )
    return { ok: false, error: "Keep at least one standard profile." };

  const updated: StreamProfile = {
    ...current,
    name: nextName,
    image: patch.image ?? current.image,
    isKids: nextKids,
    groupWatch: patch.groupWatch ?? current.groupWatch,
  };
  await saveLocalProfile({
    id: updated.id,
    name: updated.name,
    avatar: updated.image,
    isKids: updated.isKids,
    groupWatch: updated.groupWatch,
    createdAt: updated.createdAt,
    lastActiveAt: updated.lastActiveAt,
  });

  if (nextName !== current.name) {
    const settings = await getProfileSettings(id);
    // Keep the greeting in step with the name unless the person set a different greeting name.
    if (!settings.displayName || settings.displayName === current.name)
      await updateProfileSettings(id, { displayName: nextName });
  }
  await refreshProfiles();
  announceChange();
  return { ok: true, profile: updated };
}

export async function deleteProfile(id: string): Promise<ProfileActionResult> {
  const rows = await loadRows();
  const target = rows.find((profile) => profile.id === id);
  if (!target) return { ok: true };
  if (rows.length <= 1) return { ok: false, error: "You need at least one profile." };
  if (!target.isKids && rows.filter((profile) => !profile.isKids).length <= 1)
    return { ok: false, error: "Keep at least one standard profile." };

  await deleteLocalProfile(id);
  await removeProfilePin(id);
  if (snapshot.activeId === id) {
    const fallback = await resolveActiveProfileId();
    await setLocalActiveProfile(fallback);
  }
  await refreshProfiles();
  announceChange();
  return { ok: true };
}

/**
 * Whether opening this profile needs the parental PIN: leaving a Kids profile for a standard one,
 * or opening a profile that was locked with a PIN. No PIN set on this device means no prompt.
 */
export async function profileNeedsPin(targetId: string): Promise<boolean> {
  const target = snapshot.profiles.find((profile) => profile.id === targetId);
  if (!target || target.id === snapshot.activeId) return false;
  if (await hasProfilePin(targetId)) return true;
  if (!hasAdultPinSync()) return false;
  const current = snapshot.profiles.find((profile) => profile.id === snapshot.activeId);
  if (current?.isKids && !target.isKids) return true;
  return (await getProfileSettings(targetId)).profileLocked;
}

/**
 * Makes a profile the active one. Unless `skipPin` is set (the Choose Profile screen has already
 * asked for the PIN), a profile that needs the PIN prompts for it here.
 */
export async function switchProfile(id: string, options?: { skipPin?: boolean }): Promise<boolean> {
  if (!snapshot.loaded) await refreshProfiles();
  const target = snapshot.profiles.find((profile) => profile.id === id);
  if (!target) return false;
  if (id === snapshot.activeId) return true;

  if (!options?.skipPin && (await profileNeedsPin(id))) {
    const ownPin = await hasProfilePin(id);
    const pin = window.prompt(
      ownPin
        ? `Enter the 4-digit PIN for ${target.name}:`
        : "Enter your 4-digit parental PIN to switch profiles:",
    );
    if (!pin || !/^\d{4}$/.test(pin)) return false;
    if (!(ownPin ? await verifyProfilePin(id, pin) : await verifyAdultPin(pin))) {
      window.alert("Incorrect PIN.");
      return false;
    }
  }

  await setLocalActiveProfile(id);
  await saveLocalProfile({
    id: target.id,
    name: target.name,
    avatar: target.image,
    isKids: target.isKids,
    groupWatch: target.groupWatch,
    createdAt: target.createdAt,
    lastActiveAt: Date.now(),
  });
  setSnapshot({ ...snapshot, activeId: id });
  announceChange();
  return true;
}

/** Header and settings toggle: jump to a Kids profile, or back to a standard one. */
export async function setKidsMode(enable: boolean): Promise<boolean> {
  if (!snapshot.loaded) await refreshProfiles();
  const active = snapshot.profiles.find((profile) => profile.id === snapshot.activeId);
  if (Boolean(active?.isKids) === enable) return true;

  const pool = snapshot.profiles.filter((profile) => profile.isKids === enable);
  let target = pool.find(
    (profile) => profile.id === (enable ? "kids-session" : "standard-session"),
  );
  target ??= pool[0];

  if (!target && enable) {
    const created = await createProfile({ name: "Kids Mode", image: "avatar-kids", isKids: true });
    if (!created.ok) return false;
    target = created.profile;
  }
  if (!target) return false;
  return switchProfile(target.id);
}

export function useProfiles() {
  const state = useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => INITIAL_SNAPSHOT,
  );

  useEffect(() => {
    startProfileSync();
  }, []);

  const activeProfile: StreamProfile =
    state.profiles.find((profile) => profile.id === state.activeId) ??
    state.profiles.find((profile) => !profile.isKids) ??
    STANDARD_PROFILE;

  return {
    profiles: state.profiles,
    activeId: activeProfile.id,
    activeProfile,
    isKids: activeProfile.isKids,
    loading: !state.loaded,
    maxProfiles: MAX_PROFILES,
    canAddProfile: state.profiles.length < MAX_PROFILES,
    setKidsMode,
    setActiveProfile: switchProfile,
    createProfile,
    updateProfile,
    deleteProfile,
    profileNeedsPin,
  };
}

export function isKidsProfile(profile: StreamProfile | undefined) {
  return profile?.isKids === true;
}
