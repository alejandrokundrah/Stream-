import { useEffect, useState } from "react";
import {
  getLocalAppSettings,
  getLocalProfileSettings,
  initializeLocalDatabase,
  saveLocalAppSettings,
  saveLocalProfileSettings,
  type AppSettingsRecord,
  type ProfileSettingsRecord,
} from "./local-db";
import { hasAdultPinSync, isAdultBypassed } from "./library";

export const DEFAULT_PROFILE_SETTINGS: Omit<ProfileSettingsRecord, "profileId" | "updatedAt"> = {
  autoplayNextEpisode: true,
  autoplayPreviews: false,
  skipIntro: true,
  skipRecap: false,
  videoQuality: "auto",
  wifiOnlyStreaming: false,
  dataSaver: false,
  playbackSpeed: 1,
  subtitles: "auto",
  subtitleLanguage: "English",
  audioLanguage: "English",
  interfaceLanguage: "English",
  contentLanguage: "English",
  subtitleSize: "M",
  subtitleColor: "white",
  subtitleBackground: "box",
  subtitleEdge: "outline",
  audioDescription: false,
  maturityLevel: "adults",
  requirePinToSwitch: true,
  profileLocked: false,
  blockedTitles: [],
  theme: "light",
  accent: "purple",
  reduceMotion: false,
  gridDensity: "comfortable",
  notifyNewReleases: true,
  notifyRecommendations: true,
  notifyContinueWatching: true,
  downloadQuality: "standard",
  downloadWifiOnly: true,
  hiddenContinueWatching: [],
  matureContent: false,
  displayName: "",
};

export const DEFAULT_APP_SETTINGS: Omit<AppSettingsRecord, "updatedAt"> = {
  key: "app",
  theme: "light",
  accent: "purple",
  storageDownloads: 0,
  storageCache: 0,
};

const SETTINGS_EVENT = "streamplus:settings-changed";
const DESIGN_MIGRATION_PREFIX = "streamplus:design-v2:";

/**
 * The app used to default to dark + red. Records that still hold exactly those
 * defaults were never customised, so move them to the new light + violet look
 * once. Anything the user changed on purpose is left alone.
 */
function migrateLegacyDesign<T extends { theme: string; accent: string }>(
  scope: string,
  existing: T | undefined | null,
): T | undefined | null {
  if (!existing || typeof localStorage === "undefined") return existing;
  const key = DESIGN_MIGRATION_PREFIX + scope;
  try {
    if (localStorage.getItem(key)) return existing;
    localStorage.setItem(key, "1");
  } catch {
    return existing;
  }
  if (existing.theme === "dark" && existing.accent === "red") {
    return { ...existing, theme: "light", accent: "purple" };
  }
  return existing;
}
const queues = new Map<string, Promise<unknown>>();

const emitSettingsChange = (profileId?: string) => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SETTINGS_EVENT, { detail: { profileId } }));
    window.dispatchEvent(new Event("streamplus:library-changed"));
  }
};

const normalizeProfileSettings = (
  profileId: string,
  value?: Partial<ProfileSettingsRecord> | null,
): ProfileSettingsRecord => ({
  profileId,
  ...DEFAULT_PROFILE_SETTINGS,
  ...(value ?? {}),
  displayName: typeof value?.displayName === "string" ? value.displayName.trim().slice(0, 24) : "",
  blockedTitles: Array.isArray(value?.blockedTitles) ? value!.blockedTitles : [],
  hiddenContinueWatching: Array.isArray(value?.hiddenContinueWatching)
    ? value!.hiddenContinueWatching
    : [],
  updatedAt: value?.updatedAt ?? Date.now(),
});

export async function getProfileSettings(profileId: string): Promise<ProfileSettingsRecord> {
  await initializeLocalDatabase();
  const existing = await getLocalProfileSettings(profileId);
  const migrated = migrateLegacyDesign(profileId, existing);
  const settings = normalizeProfileSettings(profileId, migrated);
  if (!existing || migrated !== existing) await saveLocalProfileSettings(settings);
  return settings;
}

export async function updateProfileSettings(
  profileId: string,
  patch: Partial<Omit<ProfileSettingsRecord, "profileId" | "updatedAt">>,
) {
  const previous = queues.get(profileId) ?? Promise.resolve();
  const next = previous.then(async () => {
    const current = await getProfileSettings(profileId);
    const updated = normalizeProfileSettings(profileId, {
      ...current,
      ...patch,
      updatedAt: Date.now(),
    });
    await saveLocalProfileSettings(updated);
    emitSettingsChange(profileId);
    return updated;
  });
  queues.set(profileId, next);
  return next;
}

export async function getAppSettings(): Promise<AppSettingsRecord> {
  await initializeLocalDatabase();
  const existing = await getLocalAppSettings();
  const migrated = migrateLegacyDesign("app", existing);
  const settings = {
    ...DEFAULT_APP_SETTINGS,
    ...(migrated ?? {}),
    updatedAt: existing?.updatedAt ?? Date.now(),
  };
  if (!existing || migrated !== existing) await saveLocalAppSettings(settings);
  return settings;
}

export async function updateAppSettings(
  patch: Partial<Omit<AppSettingsRecord, "key" | "updatedAt">>,
) {
  const current = await getAppSettings();
  const updated = { ...current, ...patch, key: "app" as const, updatedAt: Date.now() };
  await saveLocalAppSettings(updated);
  emitSettingsChange();
  return updated;
}

export function useProfileSettings(profileId: string | undefined) {
  const [settings, setSettings] = useState<ProfileSettingsRecord | null>(null);

  useEffect(() => {
    let active = true;
    setSettings(null);
    if (!profileId)
      return () => {
        active = false;
      };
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
    update: async (patch: Partial<Omit<ProfileSettingsRecord, "profileId" | "updatedAt">>) => {
      if (!profileId) return null;
      const value = await updateProfileSettings(profileId, patch);
      setSettings(value);
      return value;
    },
  };
}

export function useAppSettings() {
  const [settings, setSettings] = useState<AppSettingsRecord | null>(null);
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
    update: async (patch: Partial<Omit<AppSettingsRecord, "key" | "updatedAt">>) => {
      const value = await updateAppSettings(patch);
      setSettings(value);
      return value;
    },
  };
}

export function isTitleAllowedForProfile(
  settings: ProfileSettingsRecord,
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
    settings.blockedTitles.includes(id) ||
    (title.mediaType && settings.blockedTitles.includes(`${title.mediaType}:${id}`))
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
    if (settings.maturityLevel === "kids")
      return title.kidFriendly === true && title.adult !== true;
    if (settings.maturityLevel === "teens") {
      const rating =
        typeof title.rating === "string" ? Number.parseFloat(title.rating) : (title.rating ?? 0);
      return title.adult !== true && rating < 18;
    }
  } else {
    // Non-mature content: check maturity level for kids/teens
    if (settings.maturityLevel === "kids")
      return title.kidFriendly === true && title.adult !== true;
    if (settings.maturityLevel === "teens") {
      const rating =
        typeof title.rating === "string" ? Number.parseFloat(title.rating) : (title.rating ?? 0);
      return title.adult !== true && rating < 18;
    }
  }
  return true;
}
