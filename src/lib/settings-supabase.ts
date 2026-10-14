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
  display_name: typeof value?.display_name === "string" ? value.display_name.trim().slice(0, 24) : "",
  blocked_titles: Array.isArray(value?.blocked_titles) ? value!.blocked_titles : [],
  hidden_continue_watching: Array.isArray(value?.hidden_continue_watching)
    ? value!.hidden_continue_watching
    : [],
  updated_at: value?.updated_at ?? new Date().toISOString(),
});

export async function getProfileSettings(profileId: string): Promise<ProfileSettings> {
  const existing = await getProfileSettingsDb(profileId);
  const settings = normalizeProfileSettings(profileId, existing);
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
  await updateProfileSettingsDb(profileId, patch);
  emitSettingsChange(profileId);
  return updated;
}

export async function getAppSettings(): Promise<AppSettings> {
  const { data: { user } } = await supabase.auth.getUser();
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
  const { data: { user } } = await supabase.auth.getUser();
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
    const isValidUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(profileId);

    if (!isValidUuid) {
      // For local fallback profiles, use default settings
      if (active) {
        const defaultSettings: ProfileSettings = {
          id: "",
          profile_id: profileId,
          ...DEFAULT_PROFILE_SETTINGS,
          updated_at: new Date().toISOString(),
        };
        setSettings(defaultSettings);
      }
      return () => {
        active = false;
      };
    }

    void getProfileSettings(profileId).then((value) => {
      if (active) setSettings(value);
    });
    const refresh = (event: Event) => {
      const detail = (event as CustomEvent<{ profileId?: string }>).detail;
      if (!detail?.profileId || detail.profileId === profileId) {
        void getProfileSettings(profileId).then((value) => {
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
      const isValidUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(profileId);
      if (!isValidUuid) {
        // For local fallback profiles, just update local state
        if (settings) {
          const updated = { ...settings, ...patch, updated_at: new Date().toISOString() };
          setSettings(updated);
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
