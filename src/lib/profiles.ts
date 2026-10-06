import { useEffect, useMemo, useRef, useState } from "react";
import { hasAdultPinSync, setAdultPin, verifyAdultPin } from "./library";
import { getProfileSettings } from "./settings";
import {
  deleteLocalProfile,
  getLocalActiveProfile,
  initializeLocalDatabase,
  listLocalProfiles,
  saveLocalProfile,
  setLocalActiveProfile,
  type LocalProfileRecord,
} from "./local-db";

export type StreamProfile = {
  id: string;
  name: string;
  image: string;
  isKids: boolean;
  createdAt: number;
  lastActiveAt: number;
};

type ProfileState = {
  profiles: StreamProfile[];
  activeId: string | null;
  loading: boolean;
};

export const MAX_PROFILES = 5;
const PROFILE_EVENT = "streamplus:profiles-changed";
const PRESET_AVATARS = [
  "avatar-blue",
  "avatar-purple",
  "avatar-coral",
  "avatar-green",
  "avatar-gold",
  "avatar-kids",
];

const createId = () => `profile-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const toProfile = (record: LocalProfileRecord): StreamProfile => ({
  id: record.id,
  name: record.name,
  image: record.avatar,
  isKids: record.isKids,
  createdAt: record.createdAt,
  lastActiveAt: record.lastActiveAt,
});

const fromProfile = (profile: StreamProfile): LocalProfileRecord => ({
  id: profile.id,
  name: profile.name,
  avatar: profile.image,
  isKids: profile.isKids,
  createdAt: profile.createdAt,
  lastActiveAt: profile.lastActiveAt,
});

const emitProfileChange = () => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(PROFILE_EVENT));
    window.dispatchEvent(new Event("streamplus:library-changed"));
  }
};

export const avatarOptions = PRESET_AVATARS;

export function readProfileState(): ProfileState {
  return { profiles: [], activeId: null, loading: true };
}

export function useProfiles() {
  const [state, setState] = useState<ProfileState>(readProfileState);
  const startupSelection = useRef(true);

  const refresh = async () => {
    try {
      await initializeLocalDatabase();
      const records = await listLocalProfiles();
      const profiles = records.map(toProfile).sort((a, b) => a.createdAt - b.createdAt);
      const storedActiveId = await getLocalActiveProfile();
      const normalProfile = profiles.find((profile) => !profile.isKids);
      const activeId = startupSelection.current
        ? (normalProfile?.id ??
          profiles.find((profile) => profile.id === storedActiveId)?.id ??
          profiles[0]?.id ??
          null)
        : profiles.some((profile) => profile.id === storedActiveId)
          ? storedActiveId
          : (profiles[0]?.id ?? null);
      if (activeId && activeId !== storedActiveId) await setLocalActiveProfile(activeId);
      startupSelection.current = false;
      setState({ profiles, activeId, loading: false });
    } catch {
      setState((current) => ({ ...current, loading: false }));
    }
  };

  useEffect(() => {
    void refresh();
    const onChange = () => void refresh();
    window.addEventListener(PROFILE_EVENT, onChange);
    window.addEventListener("storage", onChange);
    return () => {
      window.removeEventListener(PROFILE_EVENT, onChange);
      window.removeEventListener("storage", onChange);
    };
  }, []);

  const activeProfile = useMemo(
    () => state.profiles.find((profile) => profile.id === state.activeId) ?? state.profiles[0],
    [state.activeId, state.profiles],
  );
  const standardProfileCount = state.profiles.filter((profile) => !profile.isKids).length;

  const setActiveProfile = async (id: string, options?: { skipPin?: boolean }) => {
    const profile = state.profiles.find((item) => item.id === id);
    if (!profile) return false;
    const current = activeProfile;
    if (current?.id === id) return true;
    const targetSettings = await getProfileSettings(profile.id);
    if (
      !options?.skipPin &&
      (targetSettings.profileLocked || (current?.isKids && targetSettings.requirePinToSwitch))
    ) {
      const pin = window.prompt(
        hasAdultPinSync()
          ? "Enter the parental PIN to leave Kids mode"
          : "Create a 4-digit parental PIN to leave Kids mode",
      );
      if (!pin || !/^\d{4}$/.test(pin)) return false;
      if (hasAdultPinSync()) {
        if (!(await verifyAdultPin(pin))) return false;
      } else if (!(await setAdultPin(pin)).ok) {
        return false;
      }
    }
    if (typeof window !== "undefined" && current?.id !== id) {
      window.dispatchEvent(new Event("streamplus:profile-switching"));
    }
    const next = { ...profile, lastActiveAt: Date.now() };
    await saveLocalProfile(fromProfile(next));
    await setLocalActiveProfile(id);
    setState((current) => ({
      ...current,
      activeId: id,
      profiles: current.profiles.map((item) => (item.id === id ? next : item)),
    }));
    emitProfileChange();
    return true;
  };

  const createProfile = async (values: { name: string; image?: string; isKids?: boolean }) => {
    const name = values.name.trim().slice(0, 20);
    if (!name || state.profiles.length >= MAX_PROFILES) return null;
    if (state.profiles.length === 0 && values.isKids) return null;
    if (
      state.profiles.some(
        (profile) => profile.name.localeCompare(name, undefined, { sensitivity: "accent" }) === 0,
      )
    )
      return null;
    if (values.isKids && state.profiles.some((profile) => profile.isKids)) return null;
    const now = Date.now();
    const profile: StreamProfile = {
      id: createId(),
      name,
      image:
        values.image ||
        (values.isKids
          ? "avatar-kids"
          : (PRESET_AVATARS[state.profiles.length % 5] ?? "avatar-blue")),
      isKids: values.isKids === true,
      createdAt: now,
      lastActiveAt: now,
    };
    await saveLocalProfile(fromProfile(profile));
    await setLocalActiveProfile(profile.id);
    setState((current) => ({
      ...current,
      profiles: [...current.profiles, profile],
      activeId: profile.id,
      loading: false,
    }));
    emitProfileChange();
    return profile;
  };

  const updateProfile = async (
    id: string,
    values: Partial<Pick<StreamProfile, "name" | "image" | "isKids">>,
  ) => {
    const current = state.profiles.find((profile) => profile.id === id);
    if (!current) return false;
    const name = values.name === undefined ? current.name : values.name.trim().slice(0, 20);
    if (
      !name ||
      state.profiles.some(
        (profile) => profile.id !== id && profile.name.toLowerCase() === name.toLowerCase(),
      )
    )
      return false;
    if (
      values.isKids === true &&
      !current.isKids &&
      state.profiles.some((profile) => profile.id !== id && profile.isKids)
    )
      return false;
    if (current.isKids && values.isKids === false) {
      const pin = window.prompt(
        hasAdultPinSync()
          ? "Enter the parental PIN to turn off Kids mode"
          : "Create a 4-digit parental PIN to turn off Kids mode",
      );
      if (!pin || !/^\d{4}$/.test(pin)) return false;
      if (hasAdultPinSync()) {
        if (!(await verifyAdultPin(pin))) return false;
      } else if (!(await setAdultPin(pin)).ok) {
        return false;
      }
    }
    const next = { ...current, ...values, name };
    await saveLocalProfile(fromProfile(next));
    setState((currentState) => ({
      ...currentState,
      profiles: currentState.profiles.map((profile) => (profile.id === id ? next : profile)),
    }));
    emitProfileChange();
    return true;
  };

  const deleteProfile = async (id: string) => {
    if (state.profiles.length <= 1 || !state.profiles.some((profile) => profile.id === id))
      return false;
    await deleteLocalProfile(id);
    const remaining = state.profiles.filter((profile) => profile.id !== id);
    const activeId = state.activeId === id ? (remaining[0]?.id ?? null) : state.activeId;
    if (activeId) await setLocalActiveProfile(activeId);
    setState({ profiles: remaining, activeId, loading: false });
    emitProfileChange();
    return true;
  };

  return {
    ...state,
    activeProfile,
    standardProfileCount,
    hasKidsProfile: state.profiles.some((profile) => profile.isKids),
    canAddProfile: state.profiles.length < MAX_PROFILES,
    canAddStandard: state.profiles.length < MAX_PROFILES,
    setActiveProfile,
    createProfile,
    addProfile: (isKids = false) =>
      createProfile({ name: isKids ? "Kids" : `Profile ${state.profiles.length + 1}`, isKids }),
    updateProfile,
    deleteProfile,
  };
}

export function isKidsProfile(profile: StreamProfile | undefined) {
  return profile?.isKids === true;
}
