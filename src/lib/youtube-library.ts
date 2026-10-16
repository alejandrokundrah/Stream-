import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchChannels, type YtChannel, type YtVideo } from "./youtube";

/**
 * What a profile keeps from the Videos page: saved and liked videos, watch history and followed
 * channels. The YouTube API key can only read public data, so none of this is written to YouTube;
 * it lives on the device, per profile, under the `streamplus:` prefix (which account deletion clears).
 */

const EVENT = "streamplus:videos-changed";
const LIMITS = { saved: 200, liked: 200, history: 50, channels: 200 } as const;

type ListName = keyof typeof LIMITS;

const storageKey = (profileId: string | undefined, list: ListName) =>
  `streamplus:videos:${profileId ?? "guest"}:${list}`;

function readList<T>(key: string): T[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]");
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeList<T>(key: string, items: T[], limit: number): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(items.slice(0, limit)));
  } catch {
    /* storage can be full or blocked; the list simply isn't kept */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Adds the item to the front, or removes it when it's already there. */
function toggled<T>(items: T[], item: T, idOf: (value: T) => string): T[] {
  const id = idOf(item);
  return items.some((entry) => idOf(entry) === id)
    ? items.filter((entry) => idOf(entry) !== id)
    : [item, ...items];
}

const videoId = (video: YtVideo) => video.id;
const channelId = (channel: YtChannel) => channel.id;

export function useVideoLibrary(profileId: string | undefined) {
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const bump = () => setVersion((value) => value + 1);
    window.addEventListener(EVENT, bump);
    window.addEventListener("storage", bump);
    return () => {
      window.removeEventListener(EVENT, bump);
      window.removeEventListener("storage", bump);
    };
  }, []);

  const lists = useMemo(
    () => ({
      saved: readList<YtVideo>(storageKey(profileId, "saved")),
      liked: readList<YtVideo>(storageKey(profileId, "liked")),
      history: readList<YtVideo>(storageKey(profileId, "history")),
      channels: readList<YtChannel>(storageKey(profileId, "channels")),
    }),
    // `version` is the signal that storage changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profileId, version],
  );

  const toggleVideoList = useCallback(
    (list: "saved" | "liked", video: YtVideo) => {
      const key = storageKey(profileId, list);
      writeList(key, toggled(readList<YtVideo>(key), video, videoId), LIMITS[list]);
    },
    [profileId],
  );

  return {
    ...lists,
    isSaved: (id: string) => lists.saved.some((video) => video.id === id),
    isLiked: (id: string) => lists.liked.some((video) => video.id === id),
    isFollowing: (id: string) => lists.channels.some((channel) => channel.id === id),
    toggleSaved: (video: YtVideo) => toggleVideoList("saved", video),
    toggleLiked: (video: YtVideo) => toggleVideoList("liked", video),
    toggleFollow: (channel: YtChannel) => {
      const key = storageKey(profileId, "channels");
      writeList(key, toggled(readList<YtChannel>(key), channel, channelId), LIMITS.channels);
    },
    recordWatch: (video: YtVideo) => {
      const key = storageKey(profileId, "history");
      const rest = readList<YtVideo>(key).filter((entry) => entry.id !== video.id);
      writeList(key, [video, ...rest], LIMITS.history);
    },
    clearHistory: () => writeList(storageKey(profileId, "history"), [], LIMITS.history),
  };
}

/* ----------------------------- Channel avatars ----------------------------- */

// Survives switching tabs, so avatars are fetched once per channel, not once per screen.
const channelCache = new Map<string, YtChannel>();
const requested = new Set<string>();

/** Avatars and subscriber counts for the channels behind a list of videos. */
export function useChannels(videos: YtVideo[]): Map<string, YtChannel> {
  const [, setTick] = useState(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const missing = [...new Set(videos.map((video) => video.channelId))].filter(
      (id) => id && !channelCache.has(id) && !requested.has(id),
    );
    for (let start = 0; start < missing.length; start += 50) {
      const chunk = missing.slice(start, start + 50);
      chunk.forEach((id) => requested.add(id));
      void fetchChannels(chunk)
        .then((found) => {
          found.forEach((channel, id) => channelCache.set(id, channel));
          if (mounted.current) setTick((value) => value + 1);
        })
        // A failed lookup is retried the next time those videos are shown.
        .catch(() => chunk.forEach((id) => requested.delete(id)));
    }
  }, [videos]);

  return channelCache;
}
