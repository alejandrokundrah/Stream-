import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { ChevronDown, Maximize2, Music, Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { Slider } from "./ui/slider";
import { formatDuration, musicApi } from "../lib/music-client";
import { DESK_NOW_PLAYING_WIDTH, useMusicPlayer } from "../lib/music-player";
import { registerOverlayClose } from "../lib/overlay";
import { isProfileFlowPath } from "../lib/profiles";
import { triggerHaptic } from "../lib/haptics";
import type { MusicTrack } from "../lib/music-types";

import { useTranslation } from "../lib/i18n";
import { useCinemaSkinAnywhere as useCinemaSkin } from "../lib/skin";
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
      className={`tv-lift flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition active:scale-[0.99] desk:gap-4 desk:rounded-2xl desk:px-3 desk:py-2.5 ${
        active ? "bg-primary/10" : "hover:bg-foreground/5"
      }`}
    >
      <CoverArt src={track.image} className="size-11 desk:size-14" />
      <span className="min-w-0 flex-1">
        <span
          className={`block truncate text-sm font-semibold desk:text-base ${active ? "text-primary" : ""}`}
        >
          {track.title}
        </span>
        <span className="block truncate text-xs text-muted-foreground desk:text-sm">
          {track.artists}
        </span>
      </span>
      <span className="text-xs text-muted-foreground desk:text-sm">
        {formatDuration(track.duration)}
      </span>
    </button>
  );
}

/** Time-stamped lyrics: the line being sung is highlighted and kept in view; tap a line to jump there. */
function SyncedLyrics({
  lines,
  position,
  source,
  onSeek,
}: {
  lines: { time: number; text: string }[];
  position: number;
  source?: string | undefined;
  onSeek: (seconds: number) => void;
}) {
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    if ((lines[i]?.time ?? Infinity) <= position + 0.25) active = i;
    else break;
  }
  const activeRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [active]);

  return (
    <div className="px-3 pb-24 pt-6">
      <ul className="space-y-3 desk:space-y-5">
        {lines.map((line, i) => (
          <li key={`${line.time}-${i}`}>
            <button
              type="button"
              ref={i === active ? activeRef : undefined}
              onClick={() => onSeek(line.time)}
              className={`block w-full text-left text-xl font-semibold leading-snug transition-all duration-300 desk:text-3xl ${
                i === active
                  ? "scale-100 text-foreground"
                  : i < active
                    ? "text-foreground/35"
                    : "text-foreground/50"
              }`}
            >
              {line.text}
            </button>
          </li>
        ))}
      </ul>
      {source && <p className="mt-6 text-xs text-foreground/50">{source}</p>}
    </div>
  );
}

function NowPlayingSheet() {
  const { t } = useTranslation();
  const player = useMusicPlayer();
  const { current, queue, index, playing, error, setExpanded } = player;
  const time = useTrackTime(playing);
  const [tab, setTab] = useState<"queue" | "lyrics">("queue");
  const [scrub, setScrub] = useState<number | null>(null);
  const cinema = useCinemaSkin();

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
    queryFn: ({ signal }) =>
      musicApi.lyrics(
        trackId!,
        current
          ? { title: current.title, artist: current.artists, duration: current.duration }
          : undefined,
        signal,
      ),
    enabled: tab === "lyrics" && Boolean(trackId),
    staleTime: 1000 * 60 * 60,
    retry: false,
  });

  if (!current) return null;

  const duration = time.duration || current.duration || 0;
  const position = scrub ?? Math.min(time.position, duration || time.position);
  const upNext = queue.slice(index + 1);

  const tabClass = (value: typeof tab) =>
    `tv-lift rounded-full font-semibold transition desk:px-6 desk:py-2.5 desk:text-base ${
      cinema ? "px-6 py-2.5 text-[17px]" : "px-4 py-2 text-sm"
    } ${
      tab === value
        ? "bg-primary text-primary-foreground"
        : cinema
          ? "bg-white/[0.09] text-white/75"
          : "text-foreground/70 desk:bg-foreground/[0.08] desk:hover:bg-foreground/[0.14]"
    }`;

  const tabs = (className: string) => (
    <div className={className} role="tablist">
      <button
        type="button"
        role="tab"
        aria-selected={tab === "queue"}
        className={tabClass("queue")}
        onClick={() => setTab("queue")}
      >
        {t("Up next")}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === "lyrics"}
        className={tabClass("lyrics")}
        onClick={() => setTab("lyrics")}
      >
        {t("Lyrics")}
      </button>
    </div>
  );

  return (
    <div
      className={`force-dark fixed inset-0 z-[70] flex flex-col bg-background text-foreground ${
        cinema ? "cinema-settings" : ""
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={t("Now playing")}
    >
      <header className="flex h-[calc(3.5rem+env(safe-area-inset-top))] shrink-0 items-center justify-between px-3 pt-[env(safe-area-inset-top)] desk:px-8">
        <button
          type="button"
          onClick={() => setExpanded(false)}
          aria-label={t("Close now playing")}
          className={`tv-lift flex items-center justify-center rounded-full active:scale-90 desk:size-12 ${
            cinema ? "size-11 bg-white/[0.09]" : "size-10 bg-foreground/10"
          }`}
        >
          <ChevronDown className="size-5" />
        </button>
        <p
          className={`font-semibold text-foreground/60 ${
            cinema ? "text-[17px]" : "text-xs uppercase tracking-wider"
          }`}
        >
          {t("Now playing")}
        </p>
        <button
          type="button"
          onClick={() => {
            triggerHaptic("light");
            player.close();
          }}
          aria-label={t("Stop and close player")}
          className={`tv-lift flex items-center justify-center rounded-full active:scale-90 desk:size-12 ${
            cinema ? "size-11 bg-white/[0.09]" : "size-10 bg-foreground/10"
          }`}
        >
          <X className="size-4" />
        </button>
      </header>

      {/* Phones: one column. Desktop and TV: video and controls on the left, the queue on the right. */}
      <div className="contents desk:flex desk:min-h-0 desk:flex-1 desk:gap-8 desk:px-8 desk:pb-8 desk:pt-6">
        <div className={`contents desk:flex desk:shrink-0 desk:flex-col ${DESK_NOW_PLAYING_WIDTH}`}>
          {/* The persistent video sits fixed over this spacer (see MusicPlayerProvider). */}
          <div
            className="mx-auto aspect-video w-full max-w-2xl shrink-0 desk:mx-0 desk:max-w-none"
            aria-hidden="true"
          />

          <div className="mx-auto w-full max-w-2xl shrink-0 px-5 pt-4 desk:mx-0 desk:max-w-none desk:px-0 desk:pt-6">
            <h2
              className={`truncate font-display font-bold desk:text-4xl ${
                cinema ? "text-[28px] font-extrabold tracking-tight" : "text-xl"
              }`}
            >
              {current.title}
            </h2>
            <p
              className={`truncate text-foreground/70 desk:mt-1 desk:text-lg ${
                cinema ? "text-[17px] text-white/55" : "text-sm"
              }`}
            >
              {[current.artists, current.album].filter(Boolean).join(" · ")}
            </p>
            {error && <p className="mt-1 text-xs font-medium text-primary">{error}</p>}

            <div className="mt-4">
              <Slider
                value={[position]}
                max={duration || 1}
                step={1}
                disabled={!duration}
                aria-label={t("Seek")}
                onValueChange={([value]) => setScrub(value ?? 0)}
                onValueCommit={([value]) => {
                  player.seek(value ?? 0);
                  setScrub(null);
                }}
              />
              <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-foreground/60 desk:text-sm">
                <span>{formatDuration(position) || "0:00"}</span>
                <span>{formatDuration(duration)}</span>
              </div>
            </div>

            <div className="mt-2 flex items-center justify-center gap-6 desk:mt-4 desk:gap-10">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("selection");
                  player.previous();
                }}
                aria-label={t("Previous track")}
                className="tv-lift flex size-12 items-center justify-center rounded-full active:scale-90 desk:size-16 desk:hover:bg-foreground/10"
              >
                <SkipBack className="size-7 fill-current desk:size-9" />
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("medium");
                  player.toggle();
                }}
                aria-label={playing ? "Pause" : "Play"}
                className={`tv-lift flex items-center justify-center rounded-full bg-primary text-primary-foreground active:scale-95 desk:size-20 ${
                  cinema ? "size-[72px]" : "size-16 shadow-lg shadow-primary/30"
                }`}
              >
                {playing ? (
                  <Pause className="size-8 fill-current desk:size-10" />
                ) : (
                  <Play className="size-8 fill-current desk:size-10" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("selection");
                  player.next();
                }}
                aria-label={t("Next track")}
                className="tv-lift flex size-12 items-center justify-center rounded-full active:scale-90 desk:size-16 desk:hover:bg-foreground/10"
              >
                <SkipForward className="size-7 fill-current desk:size-9" />
              </button>
            </div>

            {tabs("mt-3 flex justify-center gap-2 desk:hidden")}
          </div>
        </div>

        <div className="contents desk:flex desk:min-w-0 desk:flex-1 desk:flex-col desk:rounded-[2rem] desk:border desk:border-border desk:bg-surface desk:p-5">
          {tabs("hidden desk:flex desk:gap-2 desk:pb-3")}
          <div className={`no-scrollbar mx-auto min-h-0 w-full max-w-2xl flex-1 overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 desk:mx-0 ${
            cinema ? "mt-4 rounded-t-[32px] bg-[#121212] px-4 pt-4 desk:mt-0 desk:rounded-none desk:bg-transparent" : "px-3"
          } desk:mx-0 desk:max-w-none desk:px-0 desk:pb-0 desk:pt-1`}>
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
                  {t("Nothing queued. Similar songs will play when this one ends.")}
                </p>
              )
            ) : lyrics.isLoading ? (
              <p className="px-3 py-6 text-center text-sm text-foreground/60">
                {t("Loading lyrics…")}
              </p>
            ) : lyrics.data?.synced?.length ? (
              <SyncedLyrics
                lines={lyrics.data.synced}
                position={time.position}
                source={lyrics.data.source}
                onSeek={player.seek}
              />
            ) : lyrics.data?.text ? (
              <div className="px-3 pb-6">
                <p className="whitespace-pre-line text-base leading-relaxed desk:text-xl desk:leading-loose">
                  {lyrics.data.text}
                </p>
                {lyrics.data.source && (
                  <p className="mt-4 text-xs text-foreground/50">{lyrics.data.source}</p>
                )}
              </div>
            ) : (
              <p className="px-3 py-6 text-center text-sm text-foreground/60">
                {t("Lyrics aren’t available for this track.")}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Mini player pinned above the tab bar, plus the full now-playing sheet. */
export function MusicPlayerBar() {
  const { t } = useTranslation();
  const player = useMusicPlayer();
  const { current, playing, error, expanded, setExpanded } = player;
  const time = useTrackTime(playing);
  const pathname = useLocation().pathname;
  const cinema = useCinemaSkin();
  // Position while the seek handle is being dragged (desktop and TV bar).
  const [scrub, setScrub] = useState<number | null>(null);

  if (!current || isProfileFlowPath(pathname)) return null;
  const duration = time.duration || current.duration || 0;
  const progress = duration ? Math.min(100, (time.position / duration) * 100) : 0;
  const position = scrub ?? Math.min(time.position, duration || time.position);

  return (
    <>
      <div
        className={`fixed z-40 h-[5.05rem] backdrop-blur-xl desk:bottom-3 desk:left-[calc(var(--desk-sidebar-w)+0.75rem)] desk:right-3 desk:h-24 desk:overflow-hidden desk:rounded-[2rem] desk:border desk:shadow-[0_20px_60px_-24px_rgba(0,0,0,0.7)]${
          cinema
            ? " bottom-[calc(5.9rem+env(safe-area-inset-bottom))] left-3 right-3 overflow-hidden rounded-[28px] bg-[#1b1b1b]/95 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.9)]"
            : " bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-0 right-0 border-t border-border bg-surface/95 shadow-[0_-8px_24px_-16px_rgba(20,20,43,0.25)]"
        }`}
        role="region"
        aria-label={t("Music player")}
      >
        <div
          aria-hidden="true"
          className="absolute left-0 top-0 h-0.5 bg-primary transition-[width] duration-500 desk:hidden"
          style={{ width: `${progress}%` }}
        />
        {/* The 7.5rem video box from MusicPlayerProvider floats over the left edge. */}
        <div className="flex h-full items-center gap-2 pl-[8.5rem] pr-3 desk:hidden">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-label={t("Open now playing")}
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
            aria-label={t("Next track")}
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
            aria-label={t("Close player")}
            className="hidden size-9 shrink-0 items-center justify-center rounded-full text-foreground/60 hover:bg-foreground/5 sm:flex"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Desktop and TV: title on the left, transport and seek bar in the middle, actions right */}
        <div className="hidden h-full items-center gap-6 pl-[9.5rem] pr-6 desk:flex">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-label={t("Open now playing")}
            className="tv-lift min-w-0 flex-1 rounded-xl text-left"
          >
            <span className="block truncate font-display text-lg font-bold">{current.title}</span>
            <span
              className={`block truncate text-sm ${error ? "font-medium text-primary" : "text-muted-foreground"}`}
            >
              {error ?? current.artists}
            </span>
          </button>

          <div className="flex w-[min(34rem,38vw)] shrink-0 flex-col items-center gap-1">
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("selection");
                  player.previous();
                }}
                aria-label={t("Previous track")}
                className="tv-lift flex size-11 items-center justify-center rounded-full transition hover:bg-foreground/10 active:scale-90"
              >
                <SkipBack className="size-6 fill-current" />
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("medium");
                  player.toggle();
                }}
                aria-label={playing ? "Pause" : "Play"}
                className="tv-lift flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 transition active:scale-90"
              >
                {playing ? (
                  <Pause className="size-7 fill-current" />
                ) : (
                  <Play className="size-7 fill-current" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("selection");
                  player.next();
                }}
                aria-label={t("Next track")}
                className="tv-lift flex size-11 items-center justify-center rounded-full transition hover:bg-foreground/10 active:scale-90"
              >
                <SkipForward className="size-6 fill-current" />
              </button>
            </div>
            <div className="flex w-full items-center gap-3 text-xs tabular-nums text-muted-foreground">
              <span className="w-10 text-right">{formatDuration(position) || "0:00"}</span>
              <Slider
                value={[position]}
                max={duration || 1}
                step={1}
                disabled={!duration}
                aria-label={t("Seek")}
                onValueChange={([value]) => setScrub(value ?? 0)}
                onValueCommit={([value]) => {
                  player.seek(value ?? 0);
                  setScrub(null);
                }}
              />
              <span className="w-10">{formatDuration(duration)}</span>
            </div>
          </div>

          <div className="flex flex-1 items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setExpanded(true)}
              aria-label={t("Open now playing")}
              className="tv-lift flex size-11 items-center justify-center rounded-full bg-foreground/[0.08] transition hover:bg-foreground/[0.14] active:scale-90"
            >
              <Maximize2 className="size-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                player.close();
              }}
              aria-label={t("Close player")}
              className="tv-lift flex size-11 items-center justify-center rounded-full bg-foreground/[0.08] transition hover:bg-foreground/[0.14] active:scale-90"
            >
              <X className="size-5" />
            </button>
          </div>
        </div>
      </div>
      {expanded && <NowPlayingSheet />}
    </>
  );
}
