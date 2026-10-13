import { useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { musicApi } from "./music-client";
import type { MusicTrack } from "./music-types";
import {
  addTracksToPlaylist,
  createPlaylist,
  deletePlaylist,
  getPlaylist,
  listPlaylists,
  moveTrackInPlaylist,
  removeTrackFromPlaylist,
  updatePlaylist,
  type MusicPlaylist,
} from "./music-playlists";

export function useMusicPlaylists(profileId: string) {
  const [playlists, setPlaylists] = useState<MusicPlaylist[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await listPlaylists(profileId);
      setPlaylists(rows);
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const create = useCallback(
    async (name: string, description = "", coverUrl?: string) => {
      const playlist = await createPlaylist(profileId, name, description, coverUrl);
      setPlaylists((prev) => [playlist, ...prev]);
      return playlist;
    },
    [profileId],
  );

  const update = useCallback(
    async (
      id: string,
      patch: Partial<Pick<MusicPlaylist, "name" | "description" | "coverUrl">>,
    ) => {
      const updated = await updatePlaylist(id, patch);
      if (updated) {
        setPlaylists((prev) => prev.map((p) => (p.id === id ? updated : p)));
      }
      return updated;
    },
    [],
  );

  const remove = useCallback(async (id: string) => {
    await deletePlaylist(id);
    setPlaylists((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const addTracks = useCallback(async (id: string, tracks: MusicTrack[]) => {
    const updated = await addTracksToPlaylist(id, tracks);
    if (updated) {
      setPlaylists((prev) => prev.map((p) => (p.id === id ? updated : p)));
    }
    return updated;
  }, []);

  const removeTrack = useCallback(async (id: string, trackId: string) => {
    const updated = await removeTrackFromPlaylist(id, trackId);
    if (updated) {
      setPlaylists((prev) => prev.map((p) => (p.id === id ? updated : p)));
    }
    return updated;
  }, []);

  const moveTrack = useCallback(async (id: string, fromIndex: number, toIndex: number) => {
    const updated = await moveTrackInPlaylist(id, fromIndex, toIndex);
    if (updated) {
      setPlaylists((prev) => prev.map((p) => (p.id === id ? updated : p)));
    }
    return updated;
  }, []);

  return { playlists, loading, refresh, create, update, remove, addTracks, removeTrack, moveTrack };
}

/** Suggestions for a playlist: pulls the YouTube Music "next" (radio) list for
 *  the first track and filters out anything already in the playlist. */
export function usePlaylistSuggestions(playlist: MusicPlaylist | undefined) {
  const firstTrackId = playlist?.tracks[0]?.id;
  return useQuery({
    queryKey: ["music", "playlist-suggestions", playlist?.id, firstTrackId],
    queryFn: async ({ signal }) => {
      if (!firstTrackId) return [];
      const { tracks } = await musicApi.next(firstTrackId, signal);
      const known = new Set(playlist?.trackIds ?? []);
      return tracks.filter((track) => !known.has(track.id)).slice(0, 12);
    },
    enabled: Boolean(playlist && firstTrackId),
    staleTime: 1000 * 60 * 30,
    retry: false,
  });
}

export { getPlaylist };
