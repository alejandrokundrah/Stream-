import { useEffect, useState } from "react";
import {
  getProfileSettings as getProfileSettingsDb,
  updateProfileSettings as updateProfileSettingsDb,
  getAppSettings as getAppSettingsDb,
  createAppSettings,
  updateAppSettings as updateAppSettingsDb,
  type ProfileSettings,
  type AppSettings,
} from "./supabase-repository";
import { supabase } from "./supabase";
import { isAdultBypassed } from "./library";
import { hasAdultPinSync } from "./library-supabase";

export const DEFAULT_PROFILE_SETTINGS: Omit<ProfileSettings, "id" | "profile_id" | "updated_at"> = {
  autoplay_next_episode: true,
  autoplay_previews: false,
  skip_intro: true,
  skip_recap: false,
  video_quality: "auto",
  wifi_only_streaming: false,
  data_saver: false,
  playback_speed: 1,
  subtitles: "auto",
  subtitle_language: "English",
  audio_language: "English",
  interface_language: "English",
  content_language: "English",
  subtitle_size: "M",
  subtitle_color: "white",
  subtitle_background: "box",
  subtitle_edge: "outline",
  audio_description: false,
  maturity_level: "adults",
  require_pin_to_switch: true,
  profile_locked: false,
  blocked_titles: [],
  theme: "dark",
  accent: "red",
  reduce_motion: false,
  grid_density: "comfortable",
  notify_new_releases: true,
  notify_recommendations: true,
  notify_continue_watching: true,
  download_quality: "standard",
  download_wifi_only: true,
  hidden_continue_watching: [],
  mature_content: false,
  display_name: "",
};

export const DEFAULT_APP_SETTINGS: Omit<AppSettings, "id" | "user_id" | "updated_at"> = {
  theme: "dark",
  accent: "red",
  storage_downloads: 0,
  storage_cache: 0,
};

const SETTINGS_EVENT = "streamplus:settings-changed";

const emitSettingsChange = (profileId?: string) => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SETTINGS_EVENT, { detail: { profileId } }));
    window.dispatchEvent(new Event("streamplus:library-changed"));
  }
};

const normalizeProfileSettings = (
  profileId: string,
  value?: Partial<ProfileSettings> | null,
): ProfileSettings => ({
  id: "",
  profile_id: profileId,
  ...DEFAULT_PROFILE_SETTINGS,
  ...(value ?? {}),
  display_name:
    typeof value?.display_name === "string" ? value.display_name.trim().slice(0, 24) : "",
  blocked_titles: Array.isArray(value?.blocked_titles) ? value!.blocked_titles : [],
  hidden_continue_watching: Array.isArray(value?.hidden_continue_watching)
    ? value!.hidden_continue_watching
    : [],
  updated_at: value?.updated_at ?? new Date().toISOString(),
});

// Language is also kept in the browser so it works (and survives reloads) even if the
// database has no language columns yet, or the profile is a local fallback profile.
const LANGUAGE_KEYS = ["interface_language", "content_language"] as const;
const languageStorageKey = (profileId: string) => `streamplus:language:${profileId}`;

function readLocalLanguage(profileId: string): Partial<ProfileSettings> {
  try {
    const raw = window.localStorage.getItem(languageStorageKey(profileId));
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const out: Record<string, string> = {};
    for (const key of LANGUAGE_KEYS) {
      if (typeof parsed[key] === "string") out[key] = parsed[key] as string;
    }
    return out;
  } catch {
    return {};
  }
}

function writeLocalLanguage(profileId: string, patch: Partial<ProfileSettings>) {
  const changed = LANGUAGE_KEYS.filter((key) => typeof patch[key] === "string");
  if (changed.length === 0) return;
  try {
    const next: Record<string, unknown> = { ...readLocalLanguage(profileId) };
    for (const key of changed) next[key] = patch[key];
    window.localStorage.setItem(languageStorageKey(profileId), JSON.stringify(next));
  } catch {
    // Storage can be unavailable (private mode); the saved database value still applies.
  }
}

const withoutLanguage = <T extends object>(patch: T) => {
  const copy: Record<string, unknown> = { ...(patch as Record<string, unknown>) };
  for (const key of LANGUAGE_KEYS) delete copy[key];
  return copy as T;
};

export async function getProfileSettings(profileId: string): Promise<ProfileSettings> {
  const existing = await getProfileSettingsDb(profileId);
  // The browser copy only fills in language when the database row has no such column yet.
  const local = readLocalLanguage(profileId);
  const fallback: Partial<ProfileSettings> = {};
  for (const key of LANGUAGE_KEYS) {
    if (!existing || !(key in existing)) {
      if (local[key] !== undefined) fallback[key] = local[key];
    }
  }
  const settings = normalizeProfileSettings(profileId, { ...existing, ...fallback });
  if (!existing) {
    // Create default settings if they don't exist
    await updateProfileSettingsDb(profileId, {});
  }
  return settings;
}

export async function updateProfileSettings(
  profileId: string,
  patch: Partial<Omit<ProfileSettings, "id" | "profile_id" | "updated_at">>,
) {
  const current = await getProfileSettings(profileId);
  const updated = normalizeProfileSettings(profileId, {
    ...current,
    ...patch,
    updated_at: new Date().toISOString(),
  });
  writeLocalLanguage(profileId, patch);
  try {
    await updateProfileSettingsDb(profileId, patch);
  } catch (error) {
    // Database without the language columns yet: keep the language locally and save the rest.
    const touchesLanguage = LANGUAGE_KEYS.some((key) => key in patch);
    if (!touchesLanguage) throw error;
    const rest = withoutLanguage(patch);
    if (Object.keys(rest).length > 0) await updateProfileSettingsDb(profileId, rest);
  }
  emitSettingsChange(profileId);
  return updated;
}

export async function getAppSettings(): Promise<AppSettings> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    // Return defaults if not authenticated
    return {
      id: "",
      user_id: "",
      ...DEFAULT_APP_SETTINGS,
      updated_at: new Date().toISOString(),
    };
  }

  const existing = await getAppSettingsDb(user.id);
  const settings: AppSettings = {
    id: existing?.id ?? "",
    user_id: user.id,
    ...DEFAULT_APP_SETTINGS,
    ...(existing ?? {}),
    updated_at: existing?.updated_at ?? new Date().toISOString(),
  };

  if (!existing) {
    await createAppSettings(user.id, {});
  }

  return settings;
}

export async function updateAppSettings(
  patch: Partial<Omit<AppSettings, "id" | "user_id" | "updated_at">>,
) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");

  const current = await getAppSettings();
  const updated = { ...current, ...patch, user_id: user.id, updated_at: new Date().toISOString() };
  await updateAppSettingsDb(user.id, patch);
  emitSettingsChange();
  return updated;
}

export function useProfileSettings(profileId: string | undefined) {
  const [settings, setSettings] = useState<ProfileSettings | null>(null);

  useEffect(() => {
    let active = true;
    setSettings(null);
    if (!profileId)
      return () => {
        active = false;
      };

    // Check if profileId is a valid UUID (not a local fallback like "standard-session")
    const isValidUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      profileId,
    );

    const load = () =>
      isValidUuid
        ? getProfileSettings(profileId)
        : Promise.resolve<ProfileSettings>({
            id: "",
            profile_id: profileId,
            ...DEFAULT_PROFILE_SETTINGS,
            ...readLocalLanguage(profileId),
            updated_at: new Date().toISOString(),
          });

    void load().then((value) => {
      if (active) setSettings(value);
    });
    const refresh = (event: Event) => {
      const detail = (event as CustomEvent<{ profileId?: string }>).detail;
      if (!detail?.profileId || detail.profileId === profileId) {
        void load().then((value) => {
          if (active) setSettings(value);
        });
      }
    };
    window.addEventListener(SETTINGS_EVENT, refresh);
    return () => {
      active = false;
      window.removeEventListener(SETTINGS_EVENT, refresh);
    };
  }, [profileId]);

  return {
    settings,
    loading: Boolean(profileId) && settings === null,
    update: async (patch: Partial<Omit<ProfileSettings, "id" | "profile_id" | "updated_at">>) => {
      if (!profileId) return null;
      const isValidUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        profileId,
      );
      if (!isValidUuid) {
        // For local fallback profiles, just update local state
        if (settings) {
          const updated = { ...settings, ...patch, updated_at: new Date().toISOString() };
          writeLocalLanguage(profileId, patch);
          setSettings(updated);
          emitSettingsChange(profileId);
          return updated;
        }
        return null;
      }
      const value = await updateProfileSettings(profileId, patch);
      setSettings(value);
      return value;
    },
  };
}

export function useAppSettings() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  useEffect(() => {
    let active = true;
    void getAppSettings().then((value) => {
      if (active) setSettings(value);
    });
    const refresh = () =>
      void getAppSettings().then((value) => {
        if (active) setSettings(value);
      });
    window.addEventListener(SETTINGS_EVENT, refresh);
    return () => {
      active = false;
      window.removeEventListener(SETTINGS_EVENT, refresh);
    };
  }, []);
  return {
    settings,
    update: async (patch: Partial<Omit<AppSettings, "id" | "user_id" | "updated_at">>) => {
      const value = await updateAppSettings(patch);
      setSettings(value);
      return value;
    },
  };
}

export function isTitleAllowedForProfile(
  settings: ProfileSettings,
  title: {
    id: number | string;
    mediaType?: string;
    kidFriendly?: boolean;
    adult?: boolean;
    rating?: string | number;
  },
) {
  const id = String(title.id);
  if (
    settings.blocked_titles.includes(id) ||
    (title.mediaType && settings.blocked_titles.includes(`${title.mediaType}:${id}`))
  )
    return false;

  // Check if content is mature (adult or rating >= 18)
  const isMature =
    title.adult === true ||
    (typeof title.rating === "number" && title.rating >= 18) ||
    (typeof title.rating === "string" && parseFloat(title.rating) >= 18);

  // If content is mature, check maturity level and PIN bypass
  if (isMature) {
    // If PIN is set and not bypassed, block mature content regardless of maturity level
    if (hasAdultPinSync() && !isAdultBypassed()) {
      return false;
    }
    // If no PIN or PIN bypassed, check maturity level
    if (settings.maturity_level === "kids")
      return title.kidFriendly === true && title.adult !== true;
    if (settings.maturity_level === "teens") {
      const rating =
        typeof title.rating === "string" ? Number.parseFloat(title.rating) : (title.rating ?? 0);
      return title.adult !== true && rating < 18;
    }
  } else {
    // Non-mature content: check maturity level for kids/teens
    if (settings.maturity_level === "kids")
      return title.kidFriendly === true && title.adult !== true;
    if (settings.maturity_level === "teens") {
      const rating =
        typeof title.rating === "string" ? Number.parseFloat(title.rating) : (title.rating ?? 0);
      return title.adult !== true && rating < 18;
    }
  }
  return true;
}
