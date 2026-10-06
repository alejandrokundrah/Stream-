import { useEffect, useState } from "react";

export type StreamProfile = {
  id: string;
  name: string;
  image: string;
  isKids: boolean;
};

type ProfileState = {
  profiles: StreamProfile[];
  activeId: string;
};

const PROFILE_STATE_KEY = "streamplus:profiles";
const PROFILE_EVENT = "streamplus:profiles-changed";
const MAX_STANDARD_PROFILES = 4;

function createId() {
  return `profile-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function defaultState(): ProfileState {
  return {
    profiles: [{ id: "default", name: "Guest", image: "", isKids: false }],
    activeId: "default",
  };
}

export function readProfileState(): ProfileState {
  if (typeof window === "undefined") return defaultState();
  try {
    const raw = window.localStorage.getItem(PROFILE_STATE_KEY);
    if (!raw) {
      const legacy = window.localStorage.getItem("streamplus:profile:identity");
      if (!legacy) return defaultState();
      const identity = JSON.parse(legacy) as { name?: string; image?: string };
      return {
        profiles: [{ id: "default", name: identity.name || "Guest", image: identity.image || "", isKids: false }],
        activeId: "default",
      };
    }
    const parsed = JSON.parse(raw) as Partial<ProfileState>;
    const profiles = Array.isArray(parsed.profiles)
      ? parsed.profiles.filter(
          (profile): profile is StreamProfile =>
            Boolean(profile && typeof profile.id === "string" && typeof profile.name === "string"),
        )
      : [];
    if (!profiles.length) return defaultState();
    return {
      profiles: profiles.map((profile) => ({
        id: profile.id,
        name: profile.name,
        image: typeof profile.image === "string" ? profile.image : "",
        isKids: profile.isKids === true,
      })),
      activeId: profiles.some((profile) => profile.id === parsed.activeId)
        ? parsed.activeId!
        : profiles[0].id,
    };
  } catch {
    return defaultState();
  }
}

function writeProfileState(state: ProfileState) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(PROFILE_STATE_KEY, JSON.stringify(state));
  window.dispatchEvent(new CustomEvent(PROFILE_EVENT));
}

export function useProfiles() {
  const [state, setState] = useState<ProfileState>(readProfileState);

  useEffect(() => {
    const refresh = () => setState(readProfileState());
    window.addEventListener(PROFILE_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(PROFILE_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const update = (next: ProfileState) => {
    setState(next);
    writeProfileState(next);
  };

  return {
    ...state,
    activeProfile: state.profiles.find((profile) => profile.id === state.activeId) ?? state.profiles[0],
    standardProfileCount: state.profiles.filter((profile) => !profile.isKids).length,
    hasKidsProfile: state.profiles.some((profile) => profile.isKids),
    canAddStandard: state.profiles.filter((profile) => !profile.isKids).length < MAX_STANDARD_PROFILES,
    setActiveProfile: (id: string) => update({ ...state, activeId: id }),
    addProfile: (isKids: boolean) => {
      if (isKids && state.profiles.some((profile) => profile.isKids)) return;
      if (!isKids && state.profiles.filter((profile) => !profile.isKids).length >= MAX_STANDARD_PROFILES)
        return;
      const profile: StreamProfile = {
        id: createId(),
        name: isKids ? "Kids" : `Profile ${state.profiles.filter((item) => !item.isKids).length + 1}`,
        image: "",
        isKids,
      };
      update({ profiles: [...state.profiles, profile], activeId: profile.id });
    },
    updateProfile: (id: string, values: Pick<StreamProfile, "name" | "image">) =>
      update({
        ...state,
        profiles: state.profiles.map((profile) =>
          profile.id === id ? { ...profile, ...values } : profile,
        ),
      }),
  };
}

export function isKidsProfile(profile: StreamProfile | undefined) {
  return profile?.isKids === true;
}
