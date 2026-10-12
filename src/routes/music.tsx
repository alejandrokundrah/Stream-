import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { Disc3, Headphones, ListMusic, Music2, Play, Shuffle, TrendingUp } from "lucide-react";
import { SectionBar } from "../components/browse";
import { CoverArt } from "../components/MusicPlayerBar";
import { ChipRow, PageShell, SearchField, StateMessage } from "../components/page";
import { formatDuration, MusicUnavailableError, musicApi } from "../lib/music-client";
import { useMusicPlayer } from "../lib/music-player";
import type { MusicCard, MusicSection, MusicTrack } from "../lib/music-types";
import { triggerHaptic } from "../lib/haptics";
import { useProfiles } from "../lib/profiles";

type MusicSearch = {
  q?: string | undefined;
  album?: string | undefined;
  playlist?: string | undefined;
  artist?: string | undefined;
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
  return (
    <div className="no-scrollbar flex gap-3 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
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
  return (
    <button
      type="button"
      onClick={onPlay}
      className="group w-36 shrink-0 text-left transition-transform active:scale-95"
    >
      <div className="relative">
        <CoverArt
          src={track.image}
          className={`aspect-square w-full ${active ? "ring-2 ring-primary" : ""}`}
        />
        <span className="absolute bottom-2 right-2 flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground opacity-0 shadow-lg transition group-hover:opacity-100 group-focus-visible:opacity-100">
          <Play className="size-4 fill-current" />
        </span>
      </div>
      <p className={`mt-2 truncate text-sm font-bold ${active ? "text-primary" : ""}`}>
        {track.title}
      </p>
      <p className="truncate text-xs text-muted-foreground">{track.artists}</p>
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
  const round = card.kind === "artist";
  return (
    <Link
      to="/music"
      search={cardSearch(card, q)}
      onClick={() => triggerHaptic("light")}
      className="w-36 shrink-0 transition-transform active:scale-95"
    >
      <div className="relative">
        <CoverArt src={card.image} round={round} className="aspect-square w-full" />
        {rank !== undefined && (
          <span
            className={`absolute flex size-7 items-center justify-center rounded-full bg-primary text-xs font-extrabold text-primary-foreground shadow-md ring-2 ring-background ${
              round ? "left-1 top-1" : "left-2 top-2"
            }`}
            aria-label={`Number ${rank}`}
          >
            {rank}
          </span>
        )}
      </div>
      <p className={`mt-2 truncate text-sm font-bold ${round ? "text-center" : ""}`}>
        {card.title}
      </p>
      {card.subtitle && (
        <p className={`truncate text-xs text-muted-foreground ${round ? "text-center" : ""}`}>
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
  return (
    <button
      type="button"
      onClick={onPlay}
      className={`flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition active:scale-[0.99] ${
        active ? "bg-primary/10" : "hover:bg-foreground/5"
      }`}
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
  );
}

function TrackList({ tracks, limit }: { tracks: MusicTrack[]; limit?: number }) {
  const player = useMusicPlayer();
  const shown = limit ? tracks.slice(0, limit) : tracks;
  return (
    <ul className="space-y-0.5 px-3">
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
              <div key={index} className="w-36 shrink-0 space-y-2">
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
  const offline = error instanceof MusicUnavailableError;
  return (
    <StateMessage
      icon={Music2}
      title={offline ? "Music needs an internet service" : "Music is unavailable"}
      text={
        offline
          ? "This build can’t reach the STREAM+ music service."
          : "We couldn’t load music right now. Please try again in a moment."
      }
    >
      {!offline && (
        <button
          type="button"
          onClick={retry}
          className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition active:scale-95"
        >
          Try again
        </button>
      )}
    </StateMessage>
  );
}

function SectionBlock({ section, q }: { section: MusicSection; q: string | undefined }) {
  const player = useMusicPlayer();
  return (
    <section className="mt-8" aria-label={section.title}>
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
        <section className="mt-8" aria-label="Top artists">
          <SectionBar title="Top Artists" />
          <Rail>
            {artists.map((card, index) => (
              <CardTile key={card.id} card={card} q={q} rank={index + 1} />
            ))}
          </Rail>
        </section>
      )}
      {albums.length > 0 && (
        <section className="mt-8" aria-label="Top albums">
          <SectionBar title="Top Albums" />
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
        title="Nothing to show yet"
        text="Try searching for an artist or song."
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
        title="No results"
        text={`Nothing found for “${q}”. Try another spelling.`}
      />
    );
  }
  return (
    <>
      {songs.length > 0 && (
        <section className="mt-6" aria-label="Songs">
          <SectionBar title="Songs" />
          <TrackList tracks={songs} limit={20} />
        </section>
      )}
      {artists.length > 0 && (
        <section className="mt-8" aria-label="Artists">
          <SectionBar title="Artists" />
          <Rail>
            {artists.map((card) => (
              <CardTile key={card.id} card={card} q={q} />
            ))}
          </Rail>
        </section>
      )}
      {albums.length > 0 && (
        <section className="mt-8" aria-label="Albums">
          <SectionBar title="Albums" />
          <Rail>
            {albums.map((card) => (
              <CardTile key={card.id} card={card} q={q} />
            ))}
          </Rail>
        </section>
      )}
      {playlists.length > 0 && (
        <section className="mt-8" aria-label="Playlists">
          <SectionBar title="Playlists" />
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
  const player = useMusicPlayer();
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
    detail.kind === "album" ? "Album" : detail.kind === "playlist" ? "Playlist" : "Artist";

  const start = (list: MusicTrack[]) => {
    triggerHaptic("medium");
    player.play(list, 0);
  };

  return (
    <>
      <section className="mt-6 flex items-end gap-4 px-5" aria-label={title}>
        <CoverArt src={image} round={round} className="size-32 shadow-xl sm:size-44" />
        <div className="min-w-0 pb-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">{label}</p>
          <h2 className="mt-1 line-clamp-2 font-display text-2xl font-extrabold leading-tight sm:text-4xl">
            {title}
          </h2>
          {subtitle && (
            <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{subtitle}</p>
          )}
        </div>
      </section>

      {tracks.length > 0 && (
        <div className="mt-5 flex gap-3 px-5">
          <button
            type="button"
            onClick={() => start(tracks)}
            className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition active:scale-95"
          >
            <Play className="size-4 fill-current" /> Play
          </button>
          <button
            type="button"
            onClick={() => start(shuffled(tracks))}
            className="inline-flex items-center gap-2 rounded-full border border-foreground/15 px-6 py-3 text-sm font-semibold transition active:scale-95"
          >
            <Shuffle className="size-4" /> Shuffle
          </button>
        </div>
      )}

      {tracks.length > 0 ? (
        <section className="mt-6" aria-label="Tracks">
          <SectionBar title={round ? "Popular" : "Tracks"} />
          <TrackList tracks={tracks} />
        </section>
      ) : (
        <StateMessage
          icon={ListMusic}
          title="No playable tracks"
          text="This one has no songs we can play."
        />
      )}

      {albums.length > 0 && (
        <section className="mt-8" aria-label="Albums">
          <SectionBar title="Albums & Singles" />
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

function MusicPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/music" });
  const { activeProfile } = useProfiles();
  const isKids = activeProfile?.isKids ?? false;

  useEffect(() => {
    if (isKids) void navigate({ to: "/" });
  }, [isKids, navigate]);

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

  return (
    <PageShell title="Music">
      {!detail && !q && (
        <section
          aria-label="Music"
          className="relative mx-5 mt-2 overflow-hidden rounded-[28px] bg-primary p-6 text-primary-foreground shadow-[0_18px_40px_-20px_var(--primary)]"
        >
          <div
            aria-hidden="true"
            className="absolute -bottom-20 -right-6 size-48 rounded-full border-2 border-white/60"
          />
          <div className="relative">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary-foreground/80">
              <Headphones className="size-4" /> Music
            </p>
            <h2 className="mt-2 font-display text-[26px] font-bold leading-tight sm:text-4xl">
              Your Soundtrack, Streaming
            </h2>
            <p className="mt-1.5 max-w-xs text-sm text-primary-foreground/80">
              Charts, new releases, albums and playlists — keep it playing while you browse.
            </p>
            <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5">
                <TrendingUp className="size-3.5" /> Charts
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5">
                <Disc3 className="size-3.5" /> New Releases
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5">
                <ListMusic className="size-3.5" /> Playlists
              </span>
            </div>
          </div>
        </section>
      )}

      <SearchField value={text} onChange={setText} placeholder="Search songs, artists, albums…" />
      {!detail && !q && (
        <ChipRow
          options={QUICK_SEARCHES}
          value=""
          onChange={(value) => {
            setText(value);
            void navigate({ search: { q: value }, replace: true });
          }}
        />
      )}

      {detail ? (
        <DetailView key={`${detail.kind}-${detail.id}`} detail={detail} q={q} />
      ) : q ? (
        <SearchView key={q} q={q} />
      ) : (
        <>
          <TopView q={q} />
          <DiscoverView q={q} />
        </>
      )}
    </PageShell>
  );
}

export default MusicPage;
