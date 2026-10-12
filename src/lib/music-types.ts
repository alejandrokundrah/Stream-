/** Shapes shared by the /api/music route and the Music page. */

export type MusicTrack = {
  /** YouTube video id: what the player loads. */
  id: string;
  title: string;
  artists: string;
  album?: string | undefined;
  /** Seconds. */
  duration?: number | undefined;
  image?: string | undefined;
};

export type MusicCardKind = "album" | "playlist" | "artist";

export type MusicCard = {
  /** Browse id (album / artist) or playlist id. */
  id: string;
  kind: MusicCardKind;
  title: string;
  subtitle?: string | undefined;
  image?: string | undefined;
};

export type MusicSection = {
  title: string;
  tracks: MusicTrack[];
  cards: MusicCard[];
};

export type MusicSearchResult = {
  songs: MusicTrack[];
  albums: MusicCard[];
  artists: MusicCard[];
  playlists: MusicCard[];
};

export type MusicDiscover = { sections: MusicSection[] };

export type MusicCollection = {
  kind: "album" | "playlist";
  id: string;
  title: string;
  subtitle?: string | undefined;
  image?: string | undefined;
  tracks: MusicTrack[];
};

export type MusicArtist = {
  id: string;
  name: string;
  image?: string | undefined;
  tracks: MusicTrack[];
  albums: MusicCard[];
};

export type MusicNext = { tracks: MusicTrack[] };

export type MusicLyrics = { text: string | null; source?: string | undefined };

export type MusicAction =
  "discover" | "search" | "album" | "playlist" | "artist" | "next" | "lyrics";
