import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import {
  Check,
  ListMusic,
  Music2,
  Play,
  Plus,
  Shuffle,
  Trash2,
  TrendingUp,
  Pencil,
  GripVertical,
  ChevronDown,
  ChevronUp,
  X,
} from "lucide-react";
import { SectionBar } from "../components/browse";
import { BannerChip, DesktopBanner } from "../components/desktop/DesktopBanner";
import { CoverArt } from "../components/MusicPlayerBar";
import { ChipRow, PageShell, SearchField, StateMessage } from "../components/page";
import { formatDuration, MusicUnavailableError, musicApi } from "../lib/music-client";
import { prepareMusicPlayer, useMusicPlayer } from "../lib/music-player";
import type { MusicCard, MusicSection, MusicTrack } from "../lib/music-types";
import { confirmAction } from "../lib/confirm";
import { triggerHaptic } from "../lib/haptics";
import { useProfiles } from "../lib/profiles-supabase";
import { useTranslation } from "../lib/i18n";
import { useCinemaTheme } from "../lib/cinema-theme";
import { useCinemaSkin } from "../lib/skin";
import { useMusicPlaylists, usePlaylistSuggestions } from "../lib/use-music-playlists";
import type { MusicPlaylist } from "../lib/music-playlists";

type MusicSearch = {
  q?: string | undefined;
  album?: string | undefined;
  playlist?: string | undefined;
  artist?: string | undefined;
  myPlaylist?: string | undefined;
};

/** Router search params arrive JSON-decoded, so "2024" can show up as a number. */
function asText(value: unknown, max: number): string | undefined {
  const text = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
  return text ? text.slice(0, max) : undefined;
}

export const Route = createFileRoute("/music")({
  validateSearch: (search: Record<string, unknown>): MusicSearch => ({
    q: asText(search["q"], 100),
    album: asText(search["album"], 40),
    playlist: asText(search["playlist"], 80),
    artist: asText(search["artist"], 40),
    myPlaylist: asText(search["myPlaylist"], 80),
  }),
  head: () => ({
    meta: [
      { title: "Music — STREAM+" },
      {
        name: "description",
        content:
          "Stream songs, albums and playlists: charts, new releases and your favourite artists.",
      },
    ],
  }),
  component: MusicPage,
});

const QUICK_SEARCHES = ["Top hits", "Afrobeats", "Hip-hop", "Chill", "Workout", "Gospel", "Jazz"];
const STALE = 1000 * 60 * 10;

function cardSearch(card: MusicCard, q: string | undefined): MusicSearch {
  return {
    q,
    album: card.kind === "album" ? card.id : undefined,
    playlist: card.kind === "playlist" ? card.id : undefined,
    artist: card.kind === "artist" ? card.id : undefined,
  };
}

function shuffled<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

function Rail({ children }: { children: ReactNode }) {
  const cinema = useCinemaTheme();
  return (
    <div
      className={`no-scrollbar flex overflow-x-auto px-5 pb-1 [scrollbar-width:none] desk:gap-5 desk:pb-3 ${
        cinema ? "touch-rail gap-3.5" : "gap-3"
      }`}
    >
      {children}
    </div>
  );
}

function TrackTile({
  track,
  active,
  onPlay,
}: {
  track: MusicTrack;
  active: boolean;
  onPlay: () => void;
}) {
  const cinema = useCinemaTheme();
  return (
    <button
      type="button"
      onClick={onPlay}
      className={`tv-lift group shrink-0 text-left transition-transform active:scale-95 desk:w-52 ${
        cinema ? "w-[40vw] max-w-[180px] rounded-[26px]" : "w-36 rounded-xl"
      }`}
    >
      <div className="relative">
        <CoverArt
          src={track.image}
          className={`aspect-square w-full desk:rounded-[1.5rem]! ${
            cinema ? "rounded-[26px]!" : ""
          } ${active ? "ring-2 ring-primary" : ""}`}
        />
        {cinema ? (
          <span
            aria-hidden="true"
            className="absolute bottom-2.5 left-2.5 flex size-10 items-center justify-center rounded-full bg-black/65 backdrop-blur-sm"
          >
            <Play className="size-[18px] translate-x-px fill-white text-white" />
          </span>
        ) : (
          <span className="absolute bottom-2 right-2 flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground opacity-0 shadow-lg transition group-hover:opacity-100 group-focus-visible:opacity-100">
            <Play className="size-4 fill-current" />
          </span>
        )}
      </div>
      <p
        className={`truncate font-bold desk:mt-3 desk:text-base ${
          cinema ? "mt-3 text-[17px] font-semibold" : "mt-2 text-sm"
        } ${active ? "text-primary" : ""}`}
      >
        {track.title}
      </p>
      <p
        className={`truncate desk:text-sm ${
          cinema ? "text-[15px] text-white/55" : "text-xs text-muted-foreground"
        }`}
      >
        {track.artists}
      </p>
    </button>
  );
}

function CardTile({
  card,
  q,
  rank,
}: {
  card: MusicCard;
  q: string | undefined;
  /** 1-based chart position, shown as a badge on the cover. */
  rank?: number;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaTheme();
  const round = card.kind === "artist";
  return (
    <Link
      to="/music"
      search={cardSearch(card, q)}
      onClick={() => triggerHaptic("light")}
      className={`tv-lift shrink-0 transition-transform active:scale-95 desk:w-52 ${
        cinema ? "w-[40vw] max-w-[180px] rounded-[26px]" : "w-36 rounded-xl"
      }`}
    >
      <div className="relative">
        <CoverArt
          src={card.image}
          round={round}
          className={`aspect-square w-full desk:rounded-[1.5rem]! ${
            cinema && !round ? "rounded-[26px]!" : ""
          }`}
        />
        {rank !== undefined && (
          <span
            className={`absolute flex size-7 items-center justify-center rounded-full bg-primary text-xs font-extrabold desk:size-9 desk:text-sm text-primary-foreground shadow-md ring-2 ring-background ${
              round ? "left-1 top-1" : "left-2 top-2"
            }`}
            aria-label={t("Number {rank}", { rank })}
          >
            {rank}
          </span>
        )}
      </div>
      <p
        className={`truncate font-bold desk:mt-3 desk:text-base ${
          cinema ? "mt-3 text-[17px] font-semibold" : "mt-2 text-sm"
        } ${round ? "text-center" : ""}`}
      >
        {card.title}
      </p>
      {card.subtitle && (
        <p
          className={`truncate desk:text-sm ${
            cinema ? "text-[15px] text-white/55" : "text-xs text-muted-foreground"
          } ${round ? "text-center" : ""}`}
        >
          {card.subtitle}
        </p>
      )}
    </Link>
  );
}

function TrackRow({
  track,
  active,
  onPlay,
}: {
  track: MusicTrack;
  active: boolean;
  onPlay: () => void;
}) {
  const cinema = useCinemaTheme();
  return (
    <button
      type="button"
      onClick={onPlay}
      className={`tv-lift flex w-full items-center text-left transition active:scale-[0.99] desk:gap-4 desk:rounded-2xl desk:px-3 desk:py-3 ${
        cinema ? "gap-3.5 rounded-[24px] p-2.5 pr-4" : "gap-3 rounded-xl px-2 py-2"
      } ${
        cinema
          ? active
            ? "bg-white/[0.14]"
            : "bg-[#121212]"
          : active
            ? "bg-primary/10"
            : "hover:bg-foreground/5"
      }`}
    >
      <CoverArt
        src={track.image}
        className={`desk:size-16 desk:rounded-xl! ${cinema ? "size-14 rounded-[18px]!" : "size-12"}`}
      />
      <span className="min-w-0 flex-1">
        <span
          className={`block truncate font-bold desk:text-base ${
            cinema ? "text-[17px] font-semibold" : "text-sm"
          } ${active ? "text-primary" : ""}`}
        >
          {track.title}
        </span>
        <span
          className={`block truncate desk:text-sm ${
            cinema ? "text-[15px] text-white/55" : "text-xs text-muted-foreground"
          }`}
        >
          {[track.artists, track.album].filter(Boolean).join(" · ")}
        </span>
      </span>
      <span className="shrink-0 text-xs tabular-nums text-muted-foreground desk:text-sm">
        {formatDuration(track.duration)}
      </span>
    </button>
  );
}

function TrackList({ tracks, limit }: { tracks: MusicTrack[]; limit?: number }) {
  const player = useMusicPlayer();
  const shown = limit ? tracks.slice(0, limit) : tracks;
  const cinema = useCinemaTheme();
  return (
    <ul
      className={`${cinema ? "space-y-2.5 px-5" : "space-y-0.5 px-3"} desk:grid desk:grid-cols-2 desk:gap-x-6 desk:space-y-0 desk:px-5 2xl:desk:grid-cols-3`}
    >
      {shown.map((track, index) => (
        <li key={`${track.id}-${index}`}>
          <TrackRow
            track={track}
            active={player.current?.id === track.id}
            onPlay={() => {
              triggerHaptic("medium");
              player.play(shown, index);
            }}
          />
        </li>
      ))}
    </ul>
  );
}

function RailSkeleton({ rows = 2 }: { rows?: number }) {
  return (
    <div className="space-y-8" aria-hidden="true">
      {Array.from({ length: rows }).map((_, row) => (
        <div key={row}>
          <div className="mx-5 mb-3 h-6 w-40 animate-pulse rounded bg-foreground/5" />
          <div className="no-scrollbar flex gap-3 overflow-hidden px-5">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="w-36 shrink-0 space-y-2 desk:w-52">
                <div className="aspect-square animate-pulse rounded-xl bg-foreground/5" />
                <div className="h-3 w-4/5 animate-pulse rounded bg-foreground/5" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function QueryProblem({ error, retry }: { error: unknown; retry: () => void }) {
  const { t } = useTranslation();
  const offline = error instanceof MusicUnavailableError;
  return (
    <StateMessage
      icon={Music2}
      title={offline ? t("Music needs an internet service") : t("Music is unavailable")}
      text={
        offline
          ? t("This build can’t reach the STREAM+ music service.")
          : t("We couldn’t load music right now. Please try again in a moment.")
      }
    >
      {!offline && (
        <button
          type="button"
          onClick={retry}
          className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition active:scale-95"
        >
          {t("Try again")}
        </button>
      )}
    </StateMessage>
  );
}

function SectionBlock({ section, q }: { section: MusicSection; q: string | undefined }) {
  const player = useMusicPlayer();
  return (
    <section className="mt-9" aria-label={section.title}>
      <SectionBar title={section.title} />
      {section.tracks.length > 0 && (
        <Rail>
          {section.tracks.map((track, index) => (
            <TrackTile
              key={`${track.id}-${index}`}
              track={track}
              active={player.current?.id === track.id}
              onPlay={() => {
                triggerHaptic("medium");
                player.play(section.tracks, index);
              }}
            />
          ))}
        </Rail>
      )}
      {section.cards.length > 0 && (
        <div className={section.tracks.length > 0 ? "mt-4" : ""}>
          <Rail>
            {section.cards.map((card) => (
              <CardTile key={`${card.kind}-${card.id}`} card={card} q={q} />
            ))}
          </Rail>
        </div>
      )}
    </section>
  );
}

/** Ranked Top Artists and Top Albums rails. Quietly absent if the charts can't be loaded. */
function TopView({ q }: { q: string | undefined }) {
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: ["music", "top"],
    queryFn: ({ signal }) => musicApi.top(signal),
    staleTime: STALE * 6,
    retry: 1,
  });

  if (query.isPending)
    return (
      <div className="mt-8">
        <RailSkeleton />
      </div>
    );
  if (query.isError) return null;

  const { artists, albums } = query.data;
  return (
    <>
      {artists.length > 0 && (
        <section className="mt-8" aria-label={t("Top artists")}>
          <SectionBar title={t("Top Artists")} />
          <Rail>
            {artists.map((card, index) => (
              <CardTile key={card.id} card={card} q={q} rank={index + 1} />
            ))}
          </Rail>
        </section>
      )}
      {albums.length > 0 && (
        <section className="mt-8" aria-label={t("Top albums")}>
          <SectionBar title={t("Top Albums")} />
          <Rail>
            {albums.map((card, index) => (
              <CardTile key={card.id} card={card} q={q} rank={index + 1} />
            ))}
          </Rail>
        </section>
      )}
    </>
  );
}

function DiscoverView({ q }: { q: string | undefined }) {
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: ["music", "discover"],
    queryFn: ({ signal }) => musicApi.discover(signal),
    staleTime: STALE,
    retry: 1,
  });

  if (query.isPending)
    return (
      <div className="mt-8">
        <RailSkeleton />
      </div>
    );
  if (query.isError) return <QueryProblem error={query.error} retry={() => void query.refetch()} />;
  if (query.data.sections.length === 0) {
    return (
      <StateMessage
        icon={Music2}
        title={t("Nothing to show yet")}
        text={t("Try searching for an artist or song.")}
      />
    );
  }
  return (
    <>
      {query.data.sections.map((section) => (
        <SectionBlock key={section.title} section={section} q={q} />
      ))}
    </>
  );
}

function SearchView({ q }: { q: string }) {
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: ["music", "search", q],
    queryFn: ({ signal }) => musicApi.search(q, signal),
    staleTime: STALE,
    retry: 1,
  });

  if (query.isPending)
    return (
      <div className="mt-8">
        <RailSkeleton rows={1} />
      </div>
    );
  if (query.isError) return <QueryProblem error={query.error} retry={() => void query.refetch()} />;

  const { songs, artists, albums, playlists } = query.data;
  if (songs.length + artists.length + albums.length + playlists.length === 0) {
    return (
      <StateMessage
        icon={Music2}
        title={t("No results")}
        text={t("Nothing found for “{query}”. Try another spelling.", { query: q })}
      />
    );
  }
  return (
    <>
      {songs.length > 0 && (
        <section className="mt-6" aria-label={t("Songs")}>
          <SectionBar title={t("Songs")} />
          <TrackList tracks={songs} limit={20} />
        </section>
      )}
      {artists.length > 0 && (
        <section className="mt-8" aria-label={t("Artists")}>
          <SectionBar title={t("Artists")} />
          <Rail>
            {artists.map((card) => (
              <CardTile key={card.id} card={card} q={q} />
            ))}
          </Rail>
        </section>
      )}
      {albums.length > 0 && (
        <section className="mt-8" aria-label={t("Albums")}>
          <SectionBar title={t("Albums")} />
          <Rail>
            {albums.map((card) => (
              <CardTile key={card.id} card={card} q={q} />
            ))}
          </Rail>
        </section>
      )}
      {playlists.length > 0 && (
        <section className="mt-8" aria-label={t("Playlists")}>
          <SectionBar title={t("Playlists")} />
          <Rail>
            {playlists.map((card) => (
              <CardTile key={card.id} card={card} q={q} />
            ))}
          </Rail>
        </section>
      )}
    </>
  );
}

type Detail = { kind: "album" | "playlist" | "artist"; id: string };

function DetailView({ detail, q }: { detail: Detail; q: string | undefined }) {
  const { t } = useTranslation();
  const player = useMusicPlayer();
  const cinema = useCinemaTheme();
  const query = useQuery({
    queryKey: ["music", detail.kind, detail.id],
    queryFn: ({ signal }) =>
      detail.kind === "artist"
        ? musicApi.artist(detail.id, signal).then((artist) => ({
            title: artist.name,
            subtitle: undefined as string | undefined,
            image: artist.image,
            tracks: artist.tracks,
            albums: artist.albums,
          }))
        : (detail.kind === "album"
            ? musicApi.album(detail.id, signal)
            : musicApi.playlist(detail.id, signal)
          ).then((collection) => ({
            title: collection.title,
            subtitle: collection.subtitle,
            image: collection.image,
            tracks: collection.tracks,
            albums: [] as MusicCard[],
          })),
    staleTime: STALE,
    retry: 1,
  });

  if (query.isPending) {
    return (
      <div className="mt-6 flex items-end gap-4 px-5" aria-hidden="true">
        <div className="size-32 animate-pulse rounded-2xl bg-foreground/5 sm:size-44" />
        <div className="h-8 w-48 animate-pulse rounded bg-foreground/5" />
      </div>
    );
  }
  if (query.isError) return <QueryProblem error={query.error} retry={() => void query.refetch()} />;

  const { title, subtitle, image, tracks, albums } = query.data;
  const round = detail.kind === "artist";
  const label =
    detail.kind === "album" ? t("Album") : detail.kind === "playlist" ? t("Playlist") : t("Artist");

  const start = (list: MusicTrack[]) => {
    triggerHaptic("medium");
    player.play(list, 0);
  };

  return (
    <>
      {cinema ? (
        <section className="mt-7 flex flex-col items-center px-5 text-center" aria-label={title}>
          <CoverArt
            src={image}
            round={round}
            className={`size-[58vw] max-h-60 max-w-60 shadow-[0_24px_60px_-20px_rgba(255,255,255,0.18)] ${
              round ? "" : "rounded-[32px]!"
            }`}
          />
          <p className="mt-5 text-[13px] font-semibold uppercase tracking-wider text-white/50">
            {label}
          </p>
          <h2 className="mt-1 line-clamp-2 text-[30px] font-extrabold leading-tight tracking-tight">
            {title}
          </h2>
          {subtitle && <p className="mt-1 line-clamp-2 text-[16px] text-white/55">{subtitle}</p>}
        </section>
      ) : (
        <section className="mt-6 flex items-end gap-4 px-5" aria-label={title}>
          <CoverArt
            src={image}
            round={round}
            className="size-32 shadow-xl sm:size-44 desk:size-60"
          />
          <div className="min-w-0 pb-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
              {label}
            </p>
            <h2 className="mt-1 line-clamp-2 font-display text-2xl font-extrabold leading-tight sm:text-4xl desk:text-6xl">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{subtitle}</p>
            )}
          </div>
        </section>
      )}

      {tracks.length > 0 && (
        <div className={`mt-5 flex gap-3 px-5 ${cinema ? "justify-center" : ""}`}>
          <button
            type="button"
            onClick={() => start(tracks)}
            className={`tv-lift inline-flex items-center gap-2 rounded-full bg-primary font-semibold text-primary-foreground transition active:scale-95 desk:min-h-14 desk:px-8 desk:text-base ${
              cinema ? "h-[52px] px-8 text-[17px]" : "px-6 py-3 text-sm"
            }`}
          >
            <Play className="size-4 fill-current" /> {t("Play")}
          </button>
          <button
            type="button"
            onClick={() => start(shuffled(tracks))}
            className={`tv-lift inline-flex items-center gap-2 rounded-full font-semibold transition active:scale-95 desk:min-h-14 desk:px-8 desk:text-base ${
              cinema
                ? "h-[52px] bg-white/[0.09] px-8 text-[17px]"
                : "border border-foreground/15 px-6 py-3 text-sm"
            }`}
          >
            <Shuffle className="size-4" /> {t("Shuffle")}
          </button>
        </div>
      )}

      {tracks.length > 0 ? (
        <section className="mt-6" aria-label={t("Tracks")}>
          <SectionBar title={round ? t("Popular") : t("Tracks")} />
          <TrackList tracks={tracks} />
        </section>
      ) : (
        <StateMessage
          icon={ListMusic}
          title={t("No playable tracks")}
          text={t("This one has no songs we can play.")}
        />
      )}

      {albums.length > 0 && (
        <section className="mt-8" aria-label={t("Albums")}>
          <SectionBar title={t("Albums & Singles")} />
          <Rail>
            {albums.map((card) => (
              <CardTile key={card.id} card={card} q={q} />
            ))}
          </Rail>
        </section>
      )}
    </>
  );
}

function CreatePlaylistDialog({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (name: string, description: string) => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-foreground/10 bg-surface p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-display text-lg font-bold">{t("New Playlist")}</h3>
          <button
            type="button"
            onClick={onClose}
            className="flex size-8 items-center justify-center rounded-full hover:bg-foreground/10"
            aria-label={t("Close")}
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">
              {t("Name")}
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("My Playlist")}
              maxLength={60}
              className="w-full rounded-lg border border-foreground/15 bg-background px-3 py-2 text-sm outline-none focus:border-primary"
              autoFocus
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">
              {t("Description (optional)")}
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t("Add a description")}
              maxLength={300}
              rows={2}
              className="w-full resize-none rounded-lg border border-foreground/15 bg-background px-3 py-2 text-sm outline-none focus:border-primary"
            />
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-foreground/70 hover:bg-foreground/10"
          >
            {t("Cancel")}
          </button>
          <button
            type="button"
            disabled={!name.trim()}
            onClick={() => onCreate(name.trim(), description.trim())}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-40"
          >
            {t("Create")}
          </button>
        </div>
      </div>
    </div>
  );
}

function AddToPlaylistMenu({
  playlists,
  onSelect,
  onCreateNew,
}: {
  playlists: MusicPlaylist[];
  onSelect: (playlistId: string) => void;
  onCreateNew: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="absolute right-0 top-full z-50 mt-1 w-56 overflow-hidden rounded-xl border border-foreground/15 bg-surface/98 p-1.5 shadow-2xl backdrop-blur-xl">
      <button
        type="button"
        onClick={onCreateNew}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-bold text-foreground/80 hover:bg-foreground/10"
      >
        <Plus className="size-3.5" /> {t("New playlist")}
      </button>
      {playlists.length > 0 && <div className="my-1 h-px bg-foreground/10" />}
      <div className="max-h-48 overflow-y-auto">
        {playlists.map((pl) => (
          <button
            key={pl.id}
            type="button"
            onClick={() => onSelect(pl.id)}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-foreground/70 hover:bg-foreground/10"
          >
            <ListMusic className="size-3.5 shrink-0 text-primary" />
            <span className="truncate">{pl.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function TrackRowWithPlaylist({
  track,
  active,
  onPlay,
  playlists,
  onAddToPlaylist,
  onCreatePlaylist,
}: {
  track: MusicTrack;
  active: boolean;
  onPlay: () => void;
  playlists: MusicPlaylist[];
  onAddToPlaylist: (playlistId: string, track: MusicTrack) => void;
  onCreatePlaylist: (track: MusicTrack) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { t } = useTranslation();
  return (
    <div
      className={`flex w-full items-center gap-2 rounded-xl px-2 py-2 transition ${
        active ? "bg-primary/10" : "hover:bg-foreground/5"
      }`}
    >
      <button
        type="button"
        onClick={onPlay}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <CoverArt src={track.image} className="size-12" />
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-sm font-bold ${active ? "text-primary" : ""}`}>
            {track.title}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {[track.artists, track.album].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
          {formatDuration(track.duration)}
        </span>
      </button>
      <div className="relative">
        <button
          type="button"
          onClick={() => {
            triggerHaptic("light");
            setMenuOpen((open) => !open);
          }}
          className="flex size-8 shrink-0 items-center justify-center rounded-full text-foreground/60 hover:bg-foreground/10"
          aria-label={t("Add to playlist")}
        >
          <Plus className="size-4" />
        </button>
        {menuOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
            <AddToPlaylistMenu
              playlists={playlists}
              onSelect={(id) => {
                onAddToPlaylist(id, track);
                setMenuOpen(false);
              }}
              onCreateNew={() => {
                onCreatePlaylist(track);
                setMenuOpen(false);
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}

function MyPlaylistsSection({
  playlists,
  onCreate,
}: {
  playlists: MusicPlaylist[];
  onCreate: () => void;
}) {
  const navigate = useNavigate({ from: "/music" });
  const { t } = useTranslation();
  const cinema = useCinemaTheme();
  if (playlists.length === 0) {
    return (
      <section className="mt-9" aria-label={t("Your playlists")}>
        <SectionBar title={t("Your Playlists")} />
        <div
          className={`mx-5 flex flex-col items-center gap-3 px-6 py-8 text-center ${
            cinema
              ? "rounded-[32px] bg-[#121212] py-10"
              : "rounded-2xl border border-dashed border-foreground/15 bg-foreground/[0.02]"
          }`}
        >
          <ListMusic className="size-10 text-foreground/30" />
          <div>
            <p className="text-sm font-bold">{t("No playlists yet")}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("Create your first playlist and add songs from search.")}
            </p>
          </div>
          <button
            type="button"
            onClick={onCreate}
            className={`mt-1 inline-flex items-center gap-2 rounded-full bg-primary font-semibold text-primary-foreground active:scale-95 ${
              cinema ? "h-[52px] px-7 text-[17px]" : "px-5 py-2.5 text-sm"
            }`}
          >
            <Plus className="size-4" /> {t("Create playlist")}
          </button>
        </div>
      </section>
    );
  }
  return (
    <section className="mt-9" aria-label={t("Your playlists")}>
      <SectionBar title={t("Your Playlists")} />
      <Rail>
        {playlists.map((pl) => (
          <Link
            key={pl.id}
            to="/music"
            search={{ myPlaylist: pl.id }}
            onClick={() => triggerHaptic("light")}
            className={`tv-lift shrink-0 transition-transform active:scale-95 desk:w-52 ${
              cinema ? "w-[40vw] max-w-[180px] rounded-[26px]" : "w-36 rounded-xl"
            }`}
          >
            <div className="relative">
              <CoverArt
                src={pl.coverUrl ?? pl.tracks[0]?.image}
                className={`aspect-square w-full desk:rounded-[1.5rem]! ${
                  cinema ? "rounded-[26px]!" : ""
                }`}
              />
              <span className="absolute bottom-2 right-2 flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground opacity-0 shadow-lg transition group-hover:opacity-100">
                <Play className="size-4 fill-current" />
              </span>
            </div>
            <p
              className={`truncate font-bold desk:mt-3 desk:text-base ${
                cinema ? "mt-3 text-[17px] font-semibold" : "mt-2 text-sm"
              }`}
            >
              {pl.name}
            </p>
            <p
              className={`truncate desk:text-sm ${
                cinema ? "text-[15px] text-white/55" : "text-xs text-muted-foreground"
              }`}
            >
              {pl.tracks.length === 1
                ? t("{count} song", { count: pl.tracks.length })
                : t("{count} songs", { count: pl.tracks.length })}
            </p>
          </Link>
        ))}
      </Rail>
    </section>
  );
}

function MyPlaylistDetailView({ playlist }: { playlist: MusicPlaylist }) {
  const { t } = useTranslation();
  const player = useMusicPlayer();
  // Keep the detail view in sync immediately after a reorder/remove. The page
  // owns the playlist list, while this view owns the currently open snapshot.
  const [currentPlaylist, setCurrentPlaylist] = useState(playlist);
  const suggestions = usePlaylistSuggestions(currentPlaylist);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(playlist.name);
  const [editDescription, setEditDescription] = useState(playlist.description);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const navigate = useNavigate({ from: "/music" });
  const { activeProfile } = useProfiles();
  const { update, remove, removeTrack, moveTrack, addTracks } = useMusicPlaylists(activeProfile.id);

  const start = (list: MusicTrack[]) => {
    triggerHaptic("medium");
    player.play(list, 0);
  };

  const handleDrop = (toIndex: number) => {
    if (draggingIndex === null || draggingIndex === toIndex) {
      setDraggingIndex(null);
      return;
    }
    void moveTrack(currentPlaylist.id, draggingIndex, toIndex).then((updated) => {
      if (updated) setCurrentPlaylist(updated);
    });
    setDraggingIndex(null);
  };

  const move = (fromIndex: number, toIndex: number) => {
    void moveTrack(currentPlaylist.id, fromIndex, toIndex).then((updated) => {
      if (updated) setCurrentPlaylist(updated);
    });
  };

  return (
    <>
      <section className="mt-6 flex items-end gap-4 px-5" aria-label={currentPlaylist.name}>
        <CoverArt
          src={currentPlaylist.coverUrl ?? currentPlaylist.tracks[0]?.image}
          className="size-32 shadow-xl sm:size-44"
        />
        <div className="min-w-0 pb-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
            {t("Playlist")}
          </p>
          {editing ? (
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              maxLength={60}
              className="mt-1 w-full rounded bg-foreground/10 px-2 py-1 font-display text-2xl font-extrabold outline-none focus:ring-1 focus:ring-primary sm:text-4xl"
              autoFocus
            />
          ) : (
            <h2 className="mt-1 line-clamp-2 font-display text-2xl font-extrabold leading-tight sm:text-4xl">
              {currentPlaylist.name}
            </h2>
          )}
          {editing ? (
            <textarea
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              maxLength={300}
              rows={2}
              className="mt-1 w-full resize-none rounded bg-foreground/10 px-2 py-1 text-sm outline-none focus:ring-1 focus:ring-primary"
            />
          ) : (
            currentPlaylist.description && (
              <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                {currentPlaylist.description}
              </p>
            )
          )}
          <p className="mt-1 text-xs text-muted-foreground">
            {currentPlaylist.tracks.length === 1
              ? t("{count} song", { count: currentPlaylist.tracks.length })
              : t("{count} songs", { count: currentPlaylist.tracks.length })}
          </p>
        </div>
      </section>

      <div className="mt-5 flex flex-wrap gap-3 px-5">
        {currentPlaylist.tracks.length > 0 && (
          <>
            <button
              type="button"
              onClick={() => start(currentPlaylist.tracks)}
              className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition active:scale-95"
            >
              <Play className="size-4 fill-current" /> {t("Play")}
            </button>
            <button
              type="button"
              onClick={() => start(shuffled(currentPlaylist.tracks))}
              className="inline-flex items-center gap-2 rounded-full border border-foreground/15 px-6 py-3 text-sm font-semibold transition active:scale-95"
            >
              <Shuffle className="size-4" /> {t("Shuffle")}
            </button>
          </>
        )}
        {editing ? (
          <>
            <button
              type="button"
              onClick={async () => {
                triggerHaptic("light");
                const updated = await update(currentPlaylist.id, {
                  name: editName,
                  description: editDescription,
                });
                if (updated) setCurrentPlaylist(updated);
                setEditing(false);
              }}
              className="inline-flex items-center gap-2 rounded-full bg-foreground/10 px-5 py-2.5 text-sm font-semibold active:scale-95"
            >
              <Check className="size-4" /> {t("Save")}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditName(currentPlaylist.name);
                setEditDescription(currentPlaylist.description);
                setEditing(false);
              }}
              className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-foreground/60 active:scale-95"
            >
              {t("Cancel")}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                setEditing(true);
              }}
              className="inline-flex items-center gap-2 rounded-full border border-foreground/15 px-5 py-2.5 text-sm font-semibold transition active:scale-95"
            >
              <Pencil className="size-4" /> {t("Edit")}
            </button>
            <button
              type="button"
              onClick={async () => {
                triggerHaptic("medium");
                if (
                  await confirmAction({
                    title: t('Delete "{name}"?', { name: currentPlaylist.name }),
                    confirmLabel: t("Delete"),
                    destructive: true,
                  })
                ) {
                  await remove(currentPlaylist.id);
                  void navigate({ search: {} });
                }
              }}
              className="inline-flex items-center gap-2 rounded-full border border-destructive/30 px-5 py-2.5 text-sm font-semibold text-destructive transition active:scale-95"
            >
              <Trash2 className="size-4" /> {t("Delete")}
            </button>
          </>
        )}
      </div>

      {currentPlaylist.tracks.length > 0 ? (
        <section className="mt-6" aria-label={t("Playlist tracks")}>
          <SectionBar title={t("Tracks")} />
          <ul className="space-y-0.5 px-3">
            {currentPlaylist.tracks.map((track, index) => (
              <li
                key={`${track.id}-${index}`}
                draggable
                onDragStart={() => setDraggingIndex(index)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDrop(index)}
                onDragEnd={() => setDraggingIndex(null)}
                className={`flex items-center gap-2 rounded-xl px-2 py-2 transition ${
                  draggingIndex === index ? "opacity-50" : ""
                }`}
              >
                <span className="flex size-6 shrink-0 cursor-grab items-center justify-center text-foreground/30 active:cursor-grabbing">
                  <GripVertical className="size-4" />
                </span>
                <div className="flex shrink-0 flex-col">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => move(index, index - 1)}
                    className="flex size-6 items-center justify-center rounded text-foreground/45 hover:bg-foreground/10 disabled:opacity-20"
                    aria-label={t("Move {title} up", { title: track.title })}
                  >
                    <ChevronUp className="size-4" />
                  </button>
                  <button
                    type="button"
                    disabled={index === currentPlaylist.tracks.length - 1}
                    onClick={() => move(index, index + 1)}
                    className="flex size-6 items-center justify-center rounded text-foreground/45 hover:bg-foreground/10 disabled:opacity-20"
                    aria-label={t("Move {title} down", { title: track.title })}
                  >
                    <ChevronDown className="size-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic("medium");
                    player.play(currentPlaylist.tracks, index);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <CoverArt src={track.image} className="size-11" />
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block truncate text-sm font-semibold ${
                        player.current?.id === track.id ? "text-primary" : ""
                      }`}
                    >
                      {track.title}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {track.artists}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatDuration(track.duration)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic("light");
                    void removeTrack(currentPlaylist.id, track.id).then((updated) => {
                      if (updated) setCurrentPlaylist(updated);
                    });
                  }}
                  className="flex size-8 shrink-0 items-center justify-center rounded-full text-foreground/40 hover:bg-foreground/10 hover:text-destructive"
                  aria-label={t("Remove {title}", { title: track.title })}
                >
                  <X className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <StateMessage
          icon={ListMusic}
          title={t("Empty playlist")}
          text={t("Search for songs and add them with the + button.")}
        />
      )}

      {suggestions.data && suggestions.data.length > 0 && (
        <section className="mt-8" aria-label={t("Suggested tracks")}>
          <SectionBar title={t("Suggested for this playlist")} />
          <ul className="space-y-0.5 px-3">
            {suggestions.data.map((track, index) => (
              <li key={`${track.id}-${index}`}>
                <TrackRowWithPlaylist
                  track={track}
                  active={player.current?.id === track.id}
                  onPlay={() => {
                    triggerHaptic("medium");
                    player.play(suggestions.data!, index);
                  }}
                  playlists={[currentPlaylist]}
                  onAddToPlaylist={(id, added) => {
                    triggerHaptic("light");
                    void addTracks(id, [added]);
                  }}
                  onCreatePlaylist={(added) => {
                    void addTracks(currentPlaylist.id, [added]).then((updated) => {
                      if (updated) setCurrentPlaylist(updated);
                    });
                  }}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function SearchViewWithPlaylists({
  q,
  playlists,
  onAddToPlaylist,
  onCreatePlaylist,
}: {
  q: string;
  playlists: MusicPlaylist[];
  onAddToPlaylist: (playlistId: string, track: MusicTrack) => void;
  onCreatePlaylist: (track: MusicTrack) => void;
}) {
  const player = useMusicPlayer();
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: ["music", "search", q],
    queryFn: ({ signal }) => musicApi.search(q, signal),
    staleTime: STALE,
    retry: 1,
  });

  if (query.isPending)
    return (
      <div className="mt-8">
        <RailSkeleton rows={1} />
      </div>
    );
  if (query.isError) return <QueryProblem error={query.error} retry={() => void query.refetch()} />;

  const { songs, artists, albums, playlists: ytPlaylists } = query.data;
  if (songs.length + artists.length + albums.length + ytPlaylists.length === 0) {
    return (
      <StateMessage
        icon={Music2}
        title={t("No results")}
        text={t("Nothing found for “{query}”. Try another spelling.", { query: q })}
      />
    );
  }
  return (
    <>
      {songs.length > 0 && (
        <section className="mt-6" aria-label={t("Songs")}>
          <SectionBar title={t("Songs")} />
          <ul className="space-y-0.5 px-3">
            {songs.slice(0, 20).map((track, index) => (
              <li key={`${track.id}-${index}`}>
                <TrackRowWithPlaylist
                  track={track}
                  active={player.current?.id === track.id}
                  onPlay={() => {
                    triggerHaptic("medium");
                    player.play(songs, index);
                  }}
                  playlists={playlists}
                  onAddToPlaylist={onAddToPlaylist}
                  onCreatePlaylist={onCreatePlaylist}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
      {artists.length > 0 && (
        <section className="mt-8" aria-label={t("Artists")}>
          <SectionBar title={t("Artists")} />
          <Rail>
            {artists.map((card) => (
              <CardTile key={card.id} card={card} q={q} />
            ))}
          </Rail>
        </section>
      )}
      {albums.length > 0 && (
        <section className="mt-8" aria-label={t("Albums")}>
          <SectionBar title={t("Albums")} />
          <Rail>
            {albums.map((card) => (
              <CardTile key={card.id} card={card} q={q} />
            ))}
          </Rail>
        </section>
      )}
      {ytPlaylists.length > 0 && (
        <section className="mt-8" aria-label={t("Playlists")}>
          <SectionBar title={t("Playlists")} />
          <Rail>
            {ytPlaylists.map((card) => (
              <CardTile key={card.id} card={card} q={q} />
            ))}
          </Rail>
        </section>
      )}
    </>
  );
}

/** Desktop and TV banner that opens the Music home, with a one-tap way to start playing. */
function MusicBanner() {
  const { t } = useTranslation();
  const player = useMusicPlayer();
  const discover = useQuery({
    queryKey: ["music", "discover"],
    queryFn: ({ signal }) => musicApi.discover(signal),
    staleTime: STALE,
    retry: 1,
  });
  const tracks = discover.data?.sections.find((section) => section.tracks.length > 0)?.tracks ?? [];

  return (
    <DesktopBanner
      ariaLabel={t("Music")}
      icon={Music2}
      tag={
        <>
          <Music2 className="size-4 text-amber-400" />
          {t("Music")}
        </>
      }
      title={t("Your Music")}
      subtitle={t(
        "Charts, new releases, playlists and your favourite artists, streamed on STREAM+.",
      )}
    >
      <BannerChip>
        <TrendingUp className="size-4" /> {t("Charts")}
      </BannerChip>
      <BannerChip>
        <ListMusic className="size-4" /> {t("Playlists")}
      </BannerChip>
      {tracks.length > 0 && (
        <>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("medium");
              player.play(tracks, 0);
            }}
            className="tv-lift flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full bg-white px-6 text-sm font-bold text-black transition hover:bg-white/90 active:scale-95"
          >
            <Play className="size-4 fill-current" /> {t("Play top picks")}
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("medium");
              player.play(shuffled(tracks), 0);
            }}
            className="tv-lift flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full border-2 border-white/80 px-6 text-sm font-bold text-white transition hover:bg-white/15 active:scale-95"
          >
            <Shuffle className="size-4" /> {t("Shuffle")}
          </button>
        </>
      )}
    </DesktopBanner>
  );
}

/** Cinema skin hero: big dark card with the two quick-start buttons. */
function CinemaMusicHero() {
  const { t } = useTranslation();
  const player = useMusicPlayer();
  const discover = useQuery({
    queryKey: ["music", "discover"],
    queryFn: ({ signal }) => musicApi.discover(signal),
    staleTime: STALE,
    retry: 1,
  });
  const tracks = discover.data?.sections.find((section) => section.tracks.length > 0)?.tracks ?? [];
  const cover = tracks.find((track) => track.image)?.image;

  return (
    <section
      aria-label={t("Your Music")}
      className="relative mx-5 mt-5 overflow-hidden rounded-[32px] bg-[#121212] p-6"
    >
      {cover && (
        <img
          src={cover}
          alt=""
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 size-full scale-125 object-cover opacity-30 blur-2xl"
        />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/10" />
      <div className="relative">
        <span className="flex size-12 items-center justify-center rounded-full bg-white/[0.12]">
          <Music2 className="size-6" strokeWidth={1.9} />
        </span>
        <h2 className="mt-4 text-[30px] font-extrabold leading-tight tracking-tight">
          {t("Your Music")}
        </h2>
        <p className="mt-1 max-w-xs text-[16px] leading-snug text-white/65">
          {t("Charts, new releases, playlists and your favourite artists, streamed on STREAM+.")}
        </p>
        {tracks.length > 0 && (
          <div className="mt-5 flex gap-3">
            <button
              type="button"
              onClick={() => {
                triggerHaptic("medium");
                player.play(tracks, 0);
              }}
              className="flex h-[52px] items-center gap-2 rounded-full bg-white px-6 text-[17px] font-bold text-black transition active:scale-95"
            >
              <Play className="size-[18px] fill-current" /> {t("Play top picks")}
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic("medium");
                player.play(shuffled(tracks), 0);
              }}
              className="flex h-[52px] items-center gap-2 rounded-full bg-white/[0.14] px-6 text-[17px] font-semibold transition active:scale-95"
            >
              <Shuffle className="size-[18px]" /> {t("Shuffle")}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function MusicPage() {
  const { t } = useTranslation();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/music" });
  const { activeProfile } = useProfiles();
  const isKids = activeProfile?.isKids ?? false;
  const cinemaSkin = useCinemaSkin();

  useEffect(() => {
    if (!isKids) prepareMusicPlayer();
  }, [isKids]);

  useEffect(() => {
    if (isKids) void navigate({ to: "/" });
  }, [isKids, navigate]);

  const { playlists, create, addTracks } = useMusicPlaylists(activeProfile.id);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [pendingTrack, setPendingTrack] = useState<MusicTrack | null>(null);

  const q = search.q;
  const [text, setText] = useState(q ?? "");

  // Keep the box in step with the URL (back button, shared links).
  useEffect(() => setText(q ?? ""), [q]);

  // Typing updates the URL after a short pause, so search results are linkable.
  useEffect(() => {
    const next = text.trim();
    if (next === (q ?? "")) return;
    const timer = window.setTimeout(() => {
      void navigate({ search: { q: next || undefined }, replace: true });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [text, q, navigate]);

  if (isKids) return null;

  const detail: Detail | null = search.album
    ? { kind: "album", id: search.album }
    : search.playlist
      ? { kind: "playlist", id: search.playlist }
      : search.artist
        ? { kind: "artist", id: search.artist }
        : null;

  const myPlaylist = search.myPlaylist
    ? playlists.find((p) => p.id === search.myPlaylist)
    : undefined;

  const handleCreatePlaylist = async (name: string, description: string) => {
    const pl = await create(name, description);
    setShowCreateDialog(false);
    if (pendingTrack) {
      await addTracks(pl.id, [pendingTrack]);
      setPendingTrack(null);
    }
    void navigate({ search: { myPlaylist: pl.id } });
  };

  const openCreateForTrack = (track: MusicTrack) => {
    setPendingTrack(track);
    setShowCreateDialog(true);
  };

  return (
    <PageShell title={t("Music")} hideDesktopTitle={!detail && !q && !myPlaylist} cinemaSettings>
      {!detail && !q && !myPlaylist && (
        <>
          <div className="hidden desk:block">
            <MusicBanner />
          </div>
          {cinemaSkin && (
            <div className="desk:hidden">
              <CinemaMusicHero />
            </div>
          )}
        </>
      )}
      <div className={cinemaSkin ? "pt-5" : ""} />
      <SearchField
        value={text}
        onChange={setText}
        placeholder={t("Search songs, artists, albums…")}
      />
      {!detail && !q && !myPlaylist && (
        <ChipRow
          options={QUICK_SEARCHES}
          value=""
          onChange={(value) => {
            setText(value);
            void navigate({ search: { q: value }, replace: true });
          }}
        />
      )}

      {myPlaylist ? (
        <MyPlaylistDetailView key={myPlaylist.id} playlist={myPlaylist} />
      ) : detail ? (
        <DetailView key={`${detail.kind}-${detail.id}`} detail={detail} q={q} />
      ) : q ? (
        <SearchViewWithPlaylists
          key={q}
          q={q}
          playlists={playlists}
          onAddToPlaylist={(id, track) => {
            triggerHaptic("light");
            void addTracks(id, [track]);
          }}
          onCreatePlaylist={openCreateForTrack}
        />
      ) : (
        <>
          <MyPlaylistsSection playlists={playlists} onCreate={() => setShowCreateDialog(true)} />
          <TopView q={q} />
          <DiscoverView q={q} />
        </>
      )}

      {showCreateDialog && (
        <CreatePlaylistDialog
          onClose={() => {
            setShowCreateDialog(false);
            setPendingTrack(null);
          }}
          onCreate={handleCreatePlaylist}
        />
      )}
    </PageShell>
  );
}

export default MusicPage;
