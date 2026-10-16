import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { ChevronDown, Music, Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { Slider } from "./ui/slider";
import { formatDuration, musicApi } from "../lib/music-client";
import { useMusicPlayer } from "../lib/music-player";
import { registerOverlayClose } from "../lib/overlay";
import { isProfileFlowPath } from "../lib/profiles";
import { triggerHaptic } from "../lib/haptics";
import type { MusicTrack } from "../lib/music-types";

/** Current position and length of the playing track, refreshed twice a second. */
function useTrackTime(active: boolean) {
  const { getTime, current } = useMusicPlayer();
  const [time, setTime] = useState({ position: 0, duration: 0 });

  useEffect(() => {
    if (!current) {
      setTime({ position: 0, duration: 0 });
      return;
    }
    const read = () => setTime(getTime());
    read();
    if (!active) return;
    const timer = window.setInterval(read, 500);
    return () => window.clearInterval(timer);
  }, [active, current, getTime]);

  return time;
}

export function CoverArt({
  src,
  className = "",
  round = false,
}: {
  src: string | undefined;
  className?: string;
  round?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return (
    <div
      className={`flex shrink-0 items-center justify-center overflow-hidden bg-foreground/10 ${
        round ? "rounded-full" : "rounded-xl"
      } ${className}`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        <Music className="size-1/3 text-foreground/40" strokeWidth={1.6} />
      )}
    </div>
  );
}

function QueueRow({
  track,
  active,
  onSelect,
}: {
  track: MusicTrack;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition active:scale-[0.99] ${
        active ? "bg-primary/10" : "hover:bg-foreground/5"
      }`}
    >
      <CoverArt src={track.image} className="size-11" />
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-sm font-semibold ${active ? "text-primary" : ""}`}>
          {track.title}
        </span>
        <span className="block truncate text-xs text-muted-foreground">{track.artists}</span>
      </span>
      <span className="text-xs text-muted-foreground">{formatDuration(track.duration)}</span>
    </button>
  );
}

function NowPlayingSheet() {
  const player = useMusicPlayer();
  const { current, queue, index, playing, error, setExpanded } = player;
  const time = useTrackTime(playing);
  const [tab, setTab] = useState<"queue" | "lyrics">("queue");
  const [scrub, setScrub] = useState<number | null>(null);

  useEffect(() => {
    const collapse = () => setExpanded(false);
    registerOverlayClose(collapse);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") collapse();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      registerOverlayClose(null);
      window.removeEventListener("keydown", onKey);
    };
  }, [setExpanded]);

  const trackId = current?.id;
  const lyrics = useQuery({
    queryKey: ["music", "lyrics", trackId],
    queryFn: ({ signal }) => musicApi.lyrics(trackId!, signal),
    enabled: tab === "lyrics" && Boolean(trackId),
    staleTime: 1000 * 60 * 60,
    retry: false,
  });

  if (!current) return null;

  const duration = time.duration || current.duration || 0;
  const position = scrub ?? Math.min(time.position, duration || time.position);
  const upNext = queue.slice(index + 1);

  const tabClass = (value: typeof tab) =>
    `rounded-full px-4 py-2 text-sm font-semibold transition ${
      tab === value ? "bg-primary text-primary-foreground" : "text-foreground/70"
    }`;

  return (
    <div
      className="force-dark fixed inset-0 z-[70] flex flex-col bg-background text-foreground"
      role="dialog"
      aria-modal="true"
      aria-label="Now playing"
    >
      <header className="flex h-[calc(3.5rem+env(safe-area-inset-top))] shrink-0 items-center justify-between px-3 pt-[env(safe-area-inset-top)]">
        <button
          type="button"
          onClick={() => setExpanded(false)}
          aria-label="Close now playing"
          className="flex size-10 items-center justify-center rounded-full bg-foreground/10 active:scale-90"
        >
          <ChevronDown className="size-5" />
        </button>
        <p className="text-xs font-semibold uppercase tracking-wider text-foreground/60">
          Now playing
        </p>
        <button
          type="button"
          onClick={() => {
            triggerHaptic("light");
            player.close();
          }}
          aria-label="Stop and close player"
          className="flex size-10 items-center justify-center rounded-full bg-foreground/10 active:scale-90"
        >
          <X className="size-4" />
        </button>
      </header>

      {/* The persistent video sits fixed over this spacer (see MusicPlayerProvider). */}
      <div className="mx-auto aspect-video w-full max-w-2xl shrink-0" aria-hidden="true" />

      <div className="mx-auto w-full max-w-2xl shrink-0 px-5 pt-4">
        <h2 className="truncate font-display text-xl font-bold">{current.title}</h2>
        <p className="truncate text-sm text-foreground/70">
          {[current.artists, current.album].filter(Boolean).join(" · ")}
        </p>
        {error && <p className="mt-1 text-xs font-medium text-primary">{error}</p>}

        <div className="mt-4">
          <Slider
            value={[position]}
            max={duration || 1}
            step={1}
            disabled={!duration}
            aria-label="Seek"
            onValueChange={([value]) => setScrub(value ?? 0)}
            onValueCommit={([value]) => {
              player.seek(value ?? 0);
              setScrub(null);
            }}
          />
          <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-foreground/60">
            <span>{formatDuration(position) || "0:00"}</span>
            <span>{formatDuration(duration)}</span>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-center gap-6">
          <button
            type="button"
            onClick={() => {
              triggerHaptic("selection");
              player.previous();
            }}
            aria-label="Previous track"
            className="flex size-12 items-center justify-center rounded-full active:scale-90"
          >
            <SkipBack className="size-7 fill-current" />
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("medium");
              player.toggle();
            }}
            aria-label={playing ? "Pause" : "Play"}
            className="flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 active:scale-95"
          >
            {playing ? (
              <Pause className="size-8 fill-current" />
            ) : (
              <Play className="size-8 fill-current" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("selection");
              player.next();
            }}
            aria-label="Next track"
            className="flex size-12 items-center justify-center rounded-full active:scale-90"
          >
            <SkipForward className="size-7 fill-current" />
          </button>
        </div>

        <div className="mt-3 flex justify-center gap-2" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "queue"}
            className={tabClass("queue")}
            onClick={() => setTab("queue")}
          >
            Up next
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "lyrics"}
            className={tabClass("lyrics")}
            onClick={() => setTab("lyrics")}
          >
            Lyrics
          </button>
        </div>
      </div>

      <div className="mx-auto min-h-0 w-full max-w-2xl flex-1 overflow-y-auto px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        {tab === "queue" ? (
          upNext.length > 0 ? (
            <ul className="space-y-0.5">
              {upNext.map((track, offset) => (
                <li key={`${track.id}-${index + 1 + offset}`}>
                  <QueueRow
                    track={track}
                    active={false}
                    onSelect={() => {
                      triggerHaptic("selection");
                      player.jump(index + 1 + offset);
                    }}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-6 text-center text-sm text-foreground/60">
              Nothing queued. Similar songs will play when this one ends.
            </p>
          )
        ) : lyrics.isLoading ? (
          <p className="px-3 py-6 text-center text-sm text-foreground/60">Loading lyrics…</p>
        ) : lyrics.data?.text ? (
          <div className="px-3 pb-6">
            <p className="whitespace-pre-line text-base leading-relaxed">{lyrics.data.text}</p>
            {lyrics.data.source && (
              <p className="mt-4 text-xs text-foreground/50">{lyrics.data.source}</p>
            )}
          </div>
        ) : (
          <p className="px-3 py-6 text-center text-sm text-foreground/60">
            Lyrics aren’t available for this track.
          </p>
        )}
      </div>
    </div>
  );
}

/** Mini player pinned above the tab bar, plus the full now-playing sheet. */
export function MusicPlayerBar() {
  const player = useMusicPlayer();
  const { current, playing, error, expanded, setExpanded } = player;
  const time = useTrackTime(playing);
  const pathname = useLocation().pathname;

  if (!current || isProfileFlowPath(pathname)) return null;
  const duration = time.duration || current.duration || 0;
  const progress = duration ? Math.min(100, (time.position / duration) * 100) : 0;

  return (
    <>
      <div
        className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 h-[5.05rem] border-t border-border bg-surface/95 shadow-[0_-8px_24px_-16px_rgba(20,20,43,0.25)] backdrop-blur-xl desk:bottom-0 desk:left-[var(--desk-sidebar-w)] desk:h-[5.75rem]"
        role="region"
        aria-label="Music player"
      >
        <div
          aria-hidden="true"
          className="absolute left-0 top-0 h-0.5 bg-primary transition-[width] duration-500"
          style={{ width: `${progress}%` }}
        />
        {/* The 7.5rem video box from MusicPlayerProvider floats over the left edge. */}
        <div className="flex h-full items-center gap-2 pl-[8.5rem] pr-3 desk:gap-4 desk:pr-6">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-label="Open now playing"
            className="min-w-0 flex-1 text-left"
          >
            <span className="block truncate text-sm font-bold">{current.title}</span>
            <span
              className={`block truncate text-xs ${error ? "font-medium text-primary" : "text-muted-foreground"}`}
            >
              {error ?? current.artists}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("medium");
              player.toggle();
            }}
            aria-label={playing ? "Pause" : "Play"}
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground active:scale-90"
          >
            {playing ? (
              <Pause className="size-5 fill-current" />
            ) : (
              <Play className="size-5 fill-current" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("selection");
              player.next();
            }}
            aria-label="Next track"
            className="flex size-10 shrink-0 items-center justify-center rounded-full active:scale-90"
          >
            <SkipForward className="size-5 fill-current" />
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("light");
              player.close();
            }}
            aria-label="Close player"
            className="hidden size-9 shrink-0 items-center justify-center rounded-full text-foreground/60 hover:bg-foreground/5 sm:flex"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>
      {expanded && <NowPlayingSheet />}
    </>
  );
}
