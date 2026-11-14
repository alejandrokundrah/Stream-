import { supabase } from "./supabase";
import type { PostgrestError } from "@supabase/supabase-js";

// ============================================================================
// TYPES
// ============================================================================

export type Profile = {
  id: string;
  user_id: string;
  name: string;
  avatar: string;
  is_kids: boolean;
  group_watch: boolean;
  created_at: string;
  updated_at: string;
  last_active_at: string;
};

export type ProfileSettings = {
  id: string;
  profile_id: string;
  autoplay_next_episode: boolean;
  autoplay_previews: boolean;
  skip_intro: boolean;
  skip_recap: boolean;
  video_quality: "auto" | "low" | "medium" | "high";
  wifi_only_streaming: boolean;
  data_saver: boolean;
  playback_speed: number;
  subtitles: "off" | "auto" | "always";
  subtitle_language: string;
  audio_language: string;
  interface_language: string;
  content_language: string;
  subtitle_size: "S" | "M" | "L" | "XL";
  subtitle_color: "white" | "yellow" | "cyan";
  subtitle_background: "none" | "box" | "shadow";
  subtitle_edge: "none" | "outline" | "raised";
  audio_description: boolean;
  maturity_level: "kids" | "teens" | "adults";
  require_pin_to_switch: boolean;
  profile_locked: boolean;
  blocked_titles: string[];
  theme: "dark" | "light" | "system" | "spectrum";
  accent: "red" | "blue" | "purple" | "green" | "orange";
  reduce_motion: boolean;
  grid_density: "comfortable" | "compact";
  notify_new_releases: boolean;
  notify_recommendations: boolean;
  notify_continue_watching: boolean;
  download_quality: "standard" | "high";
  download_wifi_only: boolean;
  hidden_continue_watching: string[];
  mature_content: boolean;
  display_name: string;
  updated_at: string;
};

export type WatchlistItem = {
  id: string;
  profile_id: string;
  content_id: string;
  media_type: "movie" | "tv";
  title: string;
  poster_path: string | null;
  added_at: string;
};

export type ViewingHistory = {
  id: string;
  profile_id: string;
  content_id: string;
  media_type: "movie" | "tv";
  title: string;
  poster_path: string | null;
  progress_seconds: number;
  duration_seconds: number | null;
  last_watched_at: string;
  season_number: number | null;
  episode_number: number | null;
};

export type LiveFavorite = {
  id: string;
  profile_id: string;
  channel_id: string;
  channel_name: string;
  channel_logo: string | null;
  channel_url: string;
  channel_categories: string[];
  channel_country: string | null;
  added_at: string;
};

export type AppSettings = {
  id: string;
  user_id: string;
  theme: "dark" | "light" | "system" | "spectrum";
  accent: "red" | "blue" | "purple" | "green" | "orange";
  storage_downloads: number;
  storage_cache: number;
  updated_at: string;
};

export type ProfilePin = {
  id: string;
  profile_id: string;
  pin_hash: string;
  attempts: number;
  locked_until: string | null;
  updated_at: string;
};

export type AdultPin = {
  id: string;
  user_id: string;
  pin_hash: string;
  updated_at: string;
};

export type Notification = {
  id: string;
  user_id: string;
  type: string;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  data: Record<string, unknown> | null;
  created_at: string;
};

export type RecentSearch = {
  id: string;
  user_id: string;
  query: string;
  created_at: string;
};

// ============================================================================
// ERROR HANDLING
// ============================================================================

export function handleSupabaseError(error: PostgrestError | null): never {
  if (!error) throw new Error("Unknown error occurred");
  throw new Error(error.message);
}

// ============================================================================
// PROFILES
// ============================================================================

export async function getProfiles(userId: string): Promise<Profile[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select()
    .eq("user_id", userId)
    .order("created_at", { ascending: true });
  if (error) handleSupabaseError(error);
  return data ?? [];
}

export async function getProfile(profileId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select()
    .eq("id", profileId)
    .single();
  if (error) {
    if (error.code === "PGRST116") return null; // Not found
    handleSupabaseError(error);
  }
  return data;
}

export async function createProfile(
  userId: string,
  profile: Omit<Profile, "id" | "user_id" | "created_at" | "updated_at" | "last_active_at">
): Promise<Profile> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("profiles")
    .insert({
      user_id: userId,
      ...profile,
      created_at: now,
      updated_at: now,
      last_active_at: now,
    })
    .select()
    .single();
  if (error) handleSupabaseError(error);
  return data!;
}

export async function updateProfile(
  profileId: string,
  updates: Partial<Omit<Profile, "id" | "user_id" | "created_at">>
): Promise<Profile> {
  const { data, error } = await supabase
    .from("profiles")
    .update({
      ...updates,
      updated_at: new Date().toISOString(),
    })
    .eq("id", profileId)
    .select()
    .single();
  if (error) handleSupabaseError(error);
  return data!;
}

export async function deleteProfile(profileId: string): Promise<void> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError) throw new Error(authError.message);
  if (!user) throw new Error("Not authenticated");

  const { error } = await supabase
    .from("profiles")
    .delete()
    .eq("id", profileId)
    .eq("user_id", user.id);
  if (error) handleSupabaseError(error);
}

export async function updateProfileLastActive(profileId: string): Promise<void> {
  const { error } = await supabase
    .from("profiles")
    .update({ last_active_at: new Date().toISOString() })
    .eq("id", profileId);
  if (error) handleSupabaseError(error);
}

// ============================================================================
// PROFILE SETTINGS
// ============================================================================

export async function getProfileSettings(profileId: string): Promise<ProfileSettings | null> {
  const { data, error } = await supabase
    .from("profile_settings")
    .select()
    .eq("profile_id", profileId)
    .single();
  if (error) {
    if (error.code === "PGRST116") return null;
    handleSupabaseError(error);
  }
  return data;
}

export async function createProfileSettings(
  profileId: string,
  settings: Partial<Omit<ProfileSettings, "id" | "profile_id" | "updated_at">>
): Promise<ProfileSettings> {
  const { data, error } = await supabase
    .from("profile_settings")
    .insert({
      profile_id: profileId,
      ...settings,
      updated_at: new Date().toISOString(),
    })
    .select()
    .single();
  if (error) handleSupabaseError(error);
  return data!;
}

export async function updateProfileSettings(
  profileId: string,
  updates: Partial<Omit<ProfileSettings, "id" | "profile_id" | "updated_at">>
): Promise<ProfileSettings> {
  const { data, error } = await supabase
    .from("profile_settings")
    .update({
      ...updates,
      updated_at: new Date().toISOString(),
    })
    .eq("profile_id", profileId)
    .select()
    .single();
  if (error) handleSupabaseError(error);
  return data!;
}

// ============================================================================
// WATCHLIST
// ============================================================================

export async function getWatchlist(profileId: string): Promise<WatchlistItem[]> {
  const { data, error } = await supabase
    .from("watchlist_items")
    .select()
    .eq("profile_id", profileId)
    .order("added_at", { ascending: false });
  if (error) handleSupabaseError(error);
  return data ?? [];
}

export async function addToWatchlist(
  profileId: string,
  item: Omit<WatchlistItem, "id" | "profile_id" | "added_at">
): Promise<WatchlistItem> {
  const { data, error } = await supabase
    .from("watchlist_items")
    .upsert(
      {
        profile_id: profileId,
        ...item,
        added_at: new Date().toISOString(),
      },
      { onConflict: "profile_id,content_id,media_type" }
    )
    .select()
    .single();
  if (error) handleSupabaseError(error);
  return data!;
}

export async function removeFromWatchlist(
  profileId: string,
  contentId: string,
  mediaType: "movie" | "tv"
): Promise<void> {
  const { error } = await supabase
    .from("watchlist_items")
    .delete()
    .eq("profile_id", profileId)
    .eq("content_id", contentId)
    .eq("media_type", mediaType);
  if (error) handleSupabaseError(error);
}

export async function isInWatchlist(
  profileId: string,
  contentId: string,
  mediaType: "movie" | "tv"
): Promise<boolean> {
  const { data, error } = await supabase
    .from("watchlist_items")
    .select("id")
    .eq("profile_id", profileId)
    .eq("content_id", contentId)
    .eq("media_type", mediaType)
    .single();
  if (error) {
    if (error.code === "PGRST116") return false;
    handleSupabaseError(error);
  }
  return !!data;
}

// ============================================================================
// VIEWING HISTORY
// ============================================================================

export async function getViewingHistory(profileId: string): Promise<ViewingHistory[]> {
  const { data, error } = await supabase
    .from("viewing_history")
    .select()
    .eq("profile_id", profileId)
    .order("last_watched_at", { ascending: false });
  if (error) handleSupabaseError(error);
  return data ?? [];
}

export async function getContinueWatching(profileId: string): Promise<ViewingHistory[]> {
  const { data, error } = await supabase
    .from("viewing_history")
    .select()
    .eq("profile_id", profileId)
    .gte("progress_seconds", 10)
    .order("last_watched_at", { ascending: false })
    .limit(12);
  if (error) handleSupabaseError(error);
  return data ?? [];
}

export async function upsertViewingHistory(
  profileId: string,
  item: Omit<ViewingHistory, "id" | "profile_id" | "last_watched_at">
): Promise<ViewingHistory> {
  const { data, error } = await supabase
    .from("viewing_history")
    .upsert(
      {
        profile_id: profileId,
        ...item,
        last_watched_at: new Date().toISOString(),
      },
      { onConflict: "profile_id,content_id,media_type" }
    )
    .select()
    .single();
  if (error) handleSupabaseError(error);
  return data!;
}

export async function removeFromViewingHistory(
  profileId: string,
  contentId: string,
  mediaType: "movie" | "tv"
): Promise<void> {
  const { error } = await supabase
    .from("viewing_history")
    .delete()
    .eq("profile_id", profileId)
    .eq("content_id", contentId)
    .eq("media_type", mediaType);
  if (error) handleSupabaseError(error);
}

export async function clearViewingHistory(profileId: string): Promise<void> {
  const { error } = await supabase
    .from("viewing_history")
    .delete()
    .eq("profile_id", profileId);
  if (error) handleSupabaseError(error);
}

// ============================================================================
// LIVE FAVORITES
// ============================================================================

export async function getLiveFavorites(profileId: string): Promise<LiveFavorite[]> {
  const { data, error } = await supabase
    .from("live_favorites")
    .select()
    .eq("profile_id", profileId)
    .order("added_at", { ascending: false });
  if (error) handleSupabaseError(error);
  return data ?? [];
}

export async function addLiveFavorite(
  profileId: string,
  item: Omit<LiveFavorite, "id" | "profile_id" | "added_at">
): Promise<LiveFavorite> {
  const { data, error } = await supabase
    .from("live_favorites")
    .upsert(
      {
        profile_id: profileId,
        ...item,
        added_at: new Date().toISOString(),
      },
      { onConflict: "profile_id,channel_id" }
    )
    .select()
    .single();
  if (error) handleSupabaseError(error);
  return data!;
}

export async function removeLiveFavorite(profileId: string, channelId: string): Promise<void> {
  const { error } = await supabase
    .from("live_favorites")
    .delete()
    .eq("profile_id", profileId)
    .eq("channel_id", channelId);
  if (error) handleSupabaseError(error);
}

// ============================================================================
// APP SETTINGS
// ============================================================================

export async function getAppSettings(userId: string): Promise<AppSettings | null> {
  const { data, error } = await supabase
    .from("app_settings")
    .select()
    .eq("user_id", userId)
    .single();
  if (error) {
    if (error.code === "PGRST116") return null;
    handleSupabaseError(error);
  }
  return data;
}

export async function createAppSettings(
  userId: string,
  settings: Partial<Omit<AppSettings, "id" | "user_id" | "updated_at">>
): Promise<AppSettings> {
  const { data, error } = await supabase
    .from("app_settings")
    .insert({
      user_id: userId,
      ...settings,
      updated_at: new Date().toISOString(),
    })
    .select()
    .single();
  if (error) handleSupabaseError(error);
  return data!;
}

export async function updateAppSettings(
  userId: string,
  updates: Partial<Omit<AppSettings, "id" | "user_id" | "updated_at">>
): Promise<AppSettings> {
  const { data, error } = await supabase
    .from("app_settings")
    .update({
      ...updates,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .select()
    .single();
  if (error) handleSupabaseError(error);
  return data!;
}

// ============================================================================
// PROFILE PINS
// ============================================================================

export async function getProfilePin(profileId: string): Promise<ProfilePin | null> {
  const { data, error } = await supabase
    .from("profile_pins")
    .select()
    .eq("profile_id", profileId)
    .single();
  if (error) {
    if (error.code === "PGRST116") return null;
    handleSupabaseError(error);
  }
  return data;
}

export async function setProfilePin(profileId: string, pinHash: string): Promise<ProfilePin> {
  const { data, error } = await supabase
    .from("profile_pins")
    .upsert(
      {
        profile_id: profileId,
        pin_hash: pinHash,
        attempts: 0,
        locked_until: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "profile_id" }
    )
    .select()
    .single();
  if (error) handleSupabaseError(error);
  return data!;
}

export async function incrementProfilePinAttempts(profileId: string): Promise<ProfilePin> {
  const current = await getProfilePin(profileId);
  if (!current) throw new Error("Profile PIN not found");

  const attempts = current.attempts + 1;
  const lockedUntil = attempts >= 5 ? new Date(Date.now() + 30000).toISOString() : null;

  const { data, error } = await supabase
    .from("profile_pins")
    .update({
      attempts,
      locked_until: lockedUntil,
      updated_at: new Date().toISOString(),
    })
    .eq("profile_id", profileId)
    .select()
    .single();
  if (error) handleSupabaseError(error);
  return data!;
}

export async function resetProfilePinAttempts(profileId: string): Promise<void> {
  const { error } = await supabase
    .from("profile_pins")
    .update({
      attempts: 0,
      locked_until: null,
      updated_at: new Date().toISOString(),
    })
    .eq("profile_id", profileId);
  if (error) handleSupabaseError(error);
}

export async function removeProfilePin(profileId: string): Promise<void> {
  const { error } = await supabase.from("profile_pins").delete().eq("profile_id", profileId);
  if (error) handleSupabaseError(error);
}

// ============================================================================
// ADULT PIN
// ============================================================================

export async function getAdultPin(userId: string): Promise<AdultPin | null> {
  const { data, error } = await supabase
    .from("adult_pins")
    .select()
    .eq("user_id", userId)
    .single();
  if (error) {
    if (error.code === "PGRST116") return null;
    handleSupabaseError(error);
  }
  return data;
}

export async function setAdultPin(userId: string, pinHash: string): Promise<AdultPin> {
  const { data, error } = await supabase
    .from("adult_pins")
    .upsert(
      {
        user_id: userId,
        pin_hash: pinHash,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    )
    .select()
    .single();
  if (error) handleSupabaseError(error);
  return data!;
}

export async function removeAdultPin(userId: string): Promise<void> {
  const { error } = await supabase.from("adult_pins").delete().eq("user_id", userId);
  if (error) handleSupabaseError(error);
}

// ============================================================================
// NOTIFICATIONS
// ============================================================================

export async function getNotifications(userId: string): Promise<Notification[]> {
  const { data, error } = await supabase
    .from("notifications")
    .select()
    .eq("user_id", userId)
    .order("timestamp", { ascending: false })
    .limit(50);
  if (error) handleSupabaseError(error);
  return data ?? [];
}

export async function addNotification(
  userId: string,
  notification: Omit<Notification, "id" | "user_id" | "timestamp" | "read" | "created_at">
): Promise<Notification> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("notifications")
    .insert({
      user_id: userId,
      ...notification,
      timestamp: now,
      read: false,
      created_at: now,
    })
    .select()
    .single();
  if (error) handleSupabaseError(error);
  return data!;
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const { error } = await supabase
    .from("notifications")
    .update({ read: true })
    .eq("id", notificationId);
  if (error) handleSupabaseError(error);
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const { error } = await supabase
    .from("notifications")
    .update({ read: true })
    .eq("user_id", userId);
  if (error) handleSupabaseError(error);
}

export async function clearAllNotifications(userId: string): Promise<void> {
  const { error } = await supabase.from("notifications").delete().eq("user_id", userId);
  if (error) handleSupabaseError(error);
}

export async function getUnreadNotificationCount(userId: string): Promise<number> {
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("read", false);
  if (error) handleSupabaseError(error);
  return count ?? 0;
}

// ============================================================================
// RECENT SEARCHES
// ============================================================================

export async function getRecentSearches(userId: string): Promise<RecentSearch[]> {
  const { data, error } = await supabase
    .from("recent_searches")
    .select()
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(8);
  if (error) handleSupabaseError(error);
  return data ?? [];
}

export async function addRecentSearch(userId: string, query: string): Promise<RecentSearch> {
  const { data, error } = await supabase
    .from("recent_searches")
    .insert({
      user_id: userId,
      query,
      created_at: new Date().toISOString(),
    })
    .select()
    .single();
  if (error) handleSupabaseError(error);
  return data!;
}

export async function removeRecentSearch(searchId: string): Promise<void> {
  const { error } = await supabase.from("recent_searches").delete().eq("id", searchId);
  if (error) handleSupabaseError(error);
}

export async function clearRecentSearches(userId: string): Promise<void> {
  const { error } = await supabase.from("recent_searches").delete().eq("user_id", userId);
  if (error) handleSupabaseError(error);
}
