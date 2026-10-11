import { useEffect, useMemo, useState } from "react";
import { hasAdultPinSync, setAdultPin, verifyAdultPin } from "./library";
import { setLocalActiveProfile } from "./local-db";

export type StreamProfile = {
  id: string;
  name: string;
  image: string;
  isKids: boolean;
  createdAt: number;
  lastActiveAt: number;
};

type ProfileInput = Pick<StreamProfile, "name" | "image" | "isKids">;

export const MAX_PROFILES = 2;
const SESSION_MODE_KEY = "streamplus:session-mode";
const PROFILE_EVENT = "streamplus:profiles-changed";

export const STANDARD_PROFILE: StreamProfile = {
  id: "standard-session",
  name: "Standard",
  image: "avatar-default",
  isKids: false,
  createdAt: 1,
  lastActiveAt: 1,
};

export const KIDS_PROFILE: StreamProfile = {
  id: "kids-session",
  name: "Kids Mode",
  image: "avatar-kids",
  isKids: true,
  createdAt: 2,
  lastActiveAt: 2,
};

export const FIXED_PROFILES: StreamProfile[] = [STANDARD_PROFILE, KIDS_PROFILE];
export const avatarOptions = [
  "avatar-default",
  "avatar-anonymous",
  "avatar-kids",
  "avatar-purple",
  "avatar-coral",
];

function getStoredMode(): "standard" | "kids" {
  if (typeof window === "undefined") return "standard";
  try {
    const mode = localStorage.getItem(SESSION_MODE_KEY);
    return mode === "kids" ? "kids" : "standard";
  } catch {
    return "standard";
  }
}

function setStoredMode(mode: "standard" | "kids") {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SESSION_MODE_KEY, mode);
    window.dispatchEvent(new CustomEvent(PROFILE_EVENT, { detail: mode }));
    window.dispatchEvent(new Event("streamplus:library-changed"));
    // Also update IndexedDB active profile to keep in sync
    const profileId = mode === "kids" ? "kids-session" : "standard-session";
    void setLocalActiveProfile(profileId);
  } catch {
    // Storage quota or disabled
  }
}

export function useProfiles() {
  const [mode, setMode] = useState<"standard" | "kids">("standard");

  useEffect(() => {
    setMode(getStoredMode());
    const onStorage = () => setMode(getStoredMode());
    window.addEventListener("storage", onStorage);
    window.addEventListener(PROFILE_EVENT, onStorage);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(PROFILE_EVENT, onStorage);
    };
  }, []);

  const isKids = mode === "kids";
  const activeProfile = isKids ? KIDS_PROFILE : STANDARD_PROFILE;

  const setKidsMode = async (enableKids: boolean): Promise<boolean> => {
    if (enableKids === isKids) return true;

    // If leaving Kids Mode, check parental PIN if one is configured
    if (!enableKids && isKids) {
      if (hasAdultPinSync()) {
        const pin = window.prompt("Enter your 4-digit parental PIN to exit Kids Mode:");
        if (!pin || !/^\d{4}$/.test(pin)) return false;
        const valid = await verifyAdultPin(pin);
        if (!valid) {
          window.alert("Incorrect PIN.");
          return false;
        }
      }
    }

    setStoredMode(enableKids ? "kids" : "standard");
    setMode(enableKids ? "kids" : "standard");
    return true;
  };

  const setActiveProfile = async (
    id: string,
    _options?: { skipPin?: boolean },
  ): Promise<boolean> => {
    if (id === "kids-session") {
      return setKidsMode(true);
    }
    return setKidsMode(false);
  };

  return {
    profiles: FIXED_PROFILES,
    activeId: activeProfile.id,
    activeProfile,
    isKids,
    loading: false,
    standardProfileCount: 1,
    hasKidsProfile: true,
    canAddProfile: false,
    canAddStandard: false,
    setKidsMode,
    setActiveProfile,
    // Stubs for backwards compatibility:
    createProfile: async (_input: ProfileInput): Promise<StreamProfile | null> => null,
    addProfile: () => null,
    updateProfile: async (_id: string, _patch: Partial<ProfileInput>): Promise<boolean> => true,
    deleteProfile: async (_id: string): Promise<boolean> => false,
  };
}

export function isKidsProfile(profile: StreamProfile | undefined) {
  return profile?.isKids === true;
}
