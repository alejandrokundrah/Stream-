import { useEffect, useSyncExternalStore } from "react";
import { hasAdultPin, verifyAdultPin } from "./library-supabase";
import {
  getProfiles,
  createProfile as createProfileDb,
  updateProfile as updateProfileDb,
  deleteProfile as deleteProfileDb,
  updateProfileLastActive,
  getProfileSettings,
  createProfileSettings,
  updateProfileSettings as updateProfileSettingsDb,
  type Profile,
  type ProfileSettings,
} from "./supabase-repository";
import { supabase } from "./supabase";
import { hasProfilePin, removeProfilePin, verifyProfilePin } from "./profile-pin";

export type StreamProfile = {
  id: string;
  name: string;
  image: string;
  isKids: boolean;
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
/**
 * Per app launch (sessionStorage is cleared when the app is closed), not per device: once a profile
 * has been picked, the "Who's watching?" screen stays out of the way until the app is reopened.
 */
const PROFILE_PICKED_KEY = "streamplus:profile-picked-this-launch";

export function hasPickedProfileThisLaunch(): boolean {
  try {
    return window.sessionStorage.getItem(PROFILE_PICKED_KEY) === "1";
  } catch {
    // Storage blocked: never trap the person on the picker.
    return true;
  }
}

export function markProfilePickedThisLaunch() {
  try {
    window.sessionStorage.setItem(PROFILE_PICKED_KEY, "1");
  } catch {
    // Storage unavailable
  }
}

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

const toProfile = (record: Profile): StreamProfile => ({
  id: record.id,
  name: record.name,
  image: record.avatar,
  isKids: record.is_kids,
  groupWatch: record.group_watch,
  createdAt: new Date(record.created_at).getTime(),
  lastActiveAt: new Date(record.last_active_at).getTime(),
});

const byCreated = (a: StreamProfile, b: StreamProfile) => a.createdAt - b.createdAt;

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

const PROFILES_CACHE_KEY = "streamplus:profiles-cache";

type ProfilesCache = { userId: string; profiles: Profile[] };

function readProfilesCache(userId: string): StreamProfile[] | null {
  try {
    const raw = window.localStorage.getItem(PROFILES_CACHE_KEY);
    if (!raw) return null;
    const cache = JSON.parse(raw) as ProfilesCache;
    return cache.userId === userId && Array.isArray(cache.profiles)
      ? cache.profiles.map(toProfile).sort(byCreated)
      : null;
  } catch {
    return null;
  }
}

function writeProfilesCache(userId: string, profiles: Profile[]) {
  try {
    window.localStorage.setItem(PROFILES_CACHE_KEY, JSON.stringify({ userId, profiles }));
  } catch {
    // Storage unavailable: the next launch simply waits for the network.
  }
}

/**
 * Re-reads the profiles and the active id from Supabase. Calls run one after another.
 *
 * The signed-in user comes from the stored session (no network round trip), and the profiles saved
 * by the last launch are shown straight away while the fresh list loads, so "Who's watching?" no
 * longer waits for the network on every launch.
 */
export function refreshProfiles(userId?: string | null): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  refreshQueue = refreshQueue
    .catch(() => undefined)
    .then(async () => {
      const resolvedUserId =
        userId === undefined ? (await supabase.auth.getSession()).data.session?.user.id : userId;
      if (!resolvedUserId) {
        setSnapshot({ profiles: [], activeId: "", loaded: true });
        return;
      }

      if (!snapshot.loaded) {
        const cached = readProfilesCache(resolvedUserId);
        if (cached?.length) {
          setSnapshot({
            profiles: cached,
            activeId: getLocalActiveProfileId() ?? cached[0]?.id ?? "",
            loaded: true,
          });
        }
      }

      lastProfilesUser = resolvedUserId;
      const profiles = await getProfiles(resolvedUserId);
      writeProfilesCache(resolvedUserId, profiles);
      const activeId = getLocalActiveProfileId() ?? profiles[0]?.id ?? "";
      setSnapshot({
        profiles: profiles.map(toProfile).sort(byCreated),
        activeId,
        loaded: true,
      });
    });
  return refreshQueue;
}

let lastProfilesUser: string | null = null;
let started = false;
function startProfileSync() {
  if (started || typeof window === "undefined") return;
  started = true;
  // Another tab changed profiles or switched to a different one.
  window.addEventListener("storage", (event) => {
    if (event.key === ACTIVE_PROFILE_KEY || event.key === null) void refreshProfiles();
  });
  void refreshProfiles().catch((error: unknown) => {
    console.error("Failed to load profiles:", error);
  });
  supabase.auth.onAuthStateChange((event, session) => {
    // Supabase also fires these when a tab regains focus or the token renews. The list (with the
    // photos stored in each profile) is large, so it is only re-read when the account changed.
    const same = session?.user.id !== undefined && session.user.id === lastProfilesUser;
    if (same && snapshot.loaded && event !== "USER_UPDATED" && event !== "SIGNED_OUT") return;
    void refreshProfiles(session?.user.id ?? null).catch((error: unknown) => {
      console.error("Failed to refresh profiles after authentication changed:", error);
    });
  });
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
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    setSnapshot({ profiles: [], activeId: "", loaded: true });
    return [];
  }
  const profiles = (await getProfiles(user.id)).map(toProfile).sort(byCreated);
  const savedActiveId = getLocalActiveProfileId();
  const activeId =
    savedActiveId && profiles.some((profile) => profile.id === savedActiveId)
      ? savedActiveId
      : (profiles[0]?.id ?? "");
  setSnapshot({ profiles, activeId, loaded: true });
  return profiles;
}

export async function createProfile(input: ProfileInput): Promise<ProfileResult> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  console.log("createProfile: user", user?.id);
  if (!user) return { ok: false, error: "You must be signed in to create a profile." };

  const rows = await loadRows();
  console.log("createProfile: existing profiles", rows.length);
  if (rows.length >= MAX_PROFILES)
    return { ok: false, error: `You can have up to ${MAX_PROFILES} profiles.` };
  const error = validateName(input.name, rows);
  if (error) return { ok: false, error };

  const now = Date.now();
  console.log("createProfile: creating profile in Supabase", input);
  const record = await createProfileDb(user.id, {
    name: input.name.trim(),
    avatar: input.image,
    is_kids: input.isKids,
    group_watch: Boolean(input.groupWatch),
  });
  console.log("createProfile: profile created", record.id);

  // Create default settings for the new profile
  await createProfileSettings(record.id, {
    display_name: input.name.trim(),
  });
  console.log("createProfile: settings created");

  await refreshProfiles();
  console.log("createProfile: profiles refreshed");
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

  await updateProfileDb(id, {
    name: nextName,
    avatar: patch.image ?? current.image,
    is_kids: nextKids,
    group_watch: patch.groupWatch ?? current.groupWatch,
  });

  if (nextName !== current.name) {
    const settings = await getProfileSettings(id);
    if (settings) {
      // Keep the greeting in step with the name unless the person set a different greeting name.
      if (!settings.display_name || settings.display_name === current.name) {
        await updateProfileSettingsDb(id, { display_name: nextName });
      }
    }
  }

  await refreshProfiles();
  announceChange();
  return {
    ok: true,
    profile: { ...current, name: nextName, image: patch.image ?? current.image, isKids: nextKids },
  };
}

export async function deleteProfile(id: string): Promise<ProfileActionResult> {
  const rows = await loadRows();
  const target = rows.find((profile) => profile.id === id);
  if (!target) return { ok: true };
  if (rows.length <= 1) return { ok: false, error: "You need at least one profile." };
  if (!target.isKids && rows.filter((profile) => !profile.isKids).length <= 1)
    return { ok: false, error: "Keep at least one standard profile." };

  await deleteProfileDb(id);
  await removeProfilePin(id);

  if (snapshot.activeId === id) {
    const fallback = rows.find((p) => p.id !== id)?.id ?? "";
    setLocalActiveProfileId(fallback);
  }

  await refreshProfiles();
  announceChange();
  return { ok: true };
}

/**
 * Whether opening this profile requires its own PIN or the parental PIN for a locked profile.
 */
export async function profileNeedsPin(targetId: string): Promise<boolean> {
  const target = snapshot.profiles.find((profile) => profile.id === targetId);
  if (!target) return false;
  if (await hasProfilePin(targetId)) return true;
  if (target.id === snapshot.activeId) return false;
  if (!(await hasAdultPin())) return false;
  const current = snapshot.profiles.find((profile) => profile.id === snapshot.activeId);
  if (current?.isKids && !target.isKids) return true;
  const settings = await getProfileSettings(targetId);
  return settings?.profile_locked ?? false;
}

/**
 * Makes a profile the active one. Unless `skipPin` is set (the Choose Profile screen has already
 * asked for the PIN), a profile that needs one prompts for it here.
 */
export async function switchProfile(id: string, options?: { skipPin?: boolean }): Promise<boolean> {
  if (!snapshot.loaded) await refreshProfiles();
  const target = snapshot.profiles.find((profile) => profile.id === id);
  if (!target) return false;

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

  markProfilePickedThisLaunch();
  if (id === snapshot.activeId) return true;
  setLocalActiveProfileId(id);
  await updateProfileLastActive(id);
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

// Local storage for active profile ID (still needed for quick access)
function getLocalActiveProfileId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_PROFILE_KEY);
  } catch {
    return null;
  }
}

function setLocalActiveProfileId(profileId: string) {
  try {
    window.localStorage.setItem(ACTIVE_PROFILE_KEY, profileId);
  } catch {
    // Storage unavailable
  }
}
