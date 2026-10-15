import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { loadHistory } from "./library-supabase";
import { useAllowMature } from "./mature";
import { fetchNotifications, type SmartNotification } from "./smart-notifications";
import { isTitleAllowedForProfile } from "./settings-supabase";
import type { ProfileSettings } from "./supabase-repository";

// Only the ids of read notifications are stored.
const READ_KEY = "streamplus:notifications-read";
const MAX_STORED = 300;

function loadReadIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(READ_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/**
 * New arrivals, upcoming titles and new seasons of shows the person has watched, with read state.
 * Respects the profile's notification toggles, Kids Mode and content restrictions.
 */
export function useNotifications({
  profileId,
  settings,
  kidsOnly,
}: {
  profileId: string | undefined;
  settings: ProfileSettings | null;
  kidsOnly: boolean;
}) {
  const allowMature = useAllowMature();
  const [readIds, setReadIds] = useState<string[]>([]);

  useEffect(() => setReadIds(loadReadIds()), []);

  const includeReleases = settings?.notify_new_releases ?? true;
  // Following a show you've watched is what "Continue Watching reminders" is about.
  const includeSeasons = settings?.notify_continue_watching ?? true;

  const query = useQuery({
    queryKey: ["notifications", profileId, kidsOnly, allowMature, includeReleases, includeSeasons],
    queryFn: async () => {
      const history = includeSeasons ? await loadHistory().catch(() => []) : [];
      return fetchNotifications({
        history,
        kidsOnly,
        allowMature,
        includeReleases,
        includeSeasons,
      });
    },
    enabled: settings !== null,
    staleTime: 1000 * 60 * 30,
  });

  const items = useMemo<SmartNotification[]>(
    () =>
      (query.data ?? []).filter(
        (item) =>
          !settings ||
          isTitleAllowedForProfile(settings, {
            id: item.mediaId,
            mediaType: item.mediaType,
            kidFriendly: item.genreIds.some((id) => [16, 10751, 10762].includes(id)),
            ...(item.rating ? { rating: item.rating } : {}),
          }),
      ),
    [query.data, settings],
  );

  const persist = useCallback((ids: string[]) => {
    const trimmed = ids.slice(-MAX_STORED);
    setReadIds(trimmed);
    try {
      localStorage.setItem(READ_KEY, JSON.stringify(trimmed));
    } catch {
      /* read state is a convenience; losing it is harmless */
    }
  }, []);

  const markRead = useCallback(
    (id: string) => {
      if (!readIds.includes(id)) persist([...readIds, id]);
    },
    [readIds, persist],
  );

  const markAllRead = useCallback(() => {
    persist([...new Set([...readIds, ...items.map((item) => item.id)])]);
  }, [readIds, items, persist]);

  const unreadCount = items.filter((item) => !readIds.includes(item.id)).length;

  return {
    items,
    readIds,
    unreadCount,
    isLoading: settings === null || query.isLoading,
    markRead,
    markAllRead,
  };
}
