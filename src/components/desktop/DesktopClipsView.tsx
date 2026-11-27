import { Link } from "@tanstack/react-router";
import { Check, Film, Loader2, Pause, Play, Plus, Send, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef } from "react";
import { shareClip, useClipPlayer } from "../../lib/clip-player";
import { formatClipTime, type Clip } from "../../lib/clips";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";

type DesktopClipsViewProps = {
  clips: Clip[];
  clipKey: (clip: Clip) => string;
  currentKey: string | null;
  onSelect: (key: string) => void;
  categories: { id: string; label: string }[];
  category: string;
  onCategory: (id: string) => void;
  muted: boolean;
  onToggleMute: () => void;
  isSaved: (clip: Clip) => boolean;
  onToggleSaved: (clip: Clip) => void;
  loading: boolean;
  fetchingMore: boolean;
  error: boolean;
  empty: boolean;
  onRetry: () => void;
  /** Cinema skin: rounder cards and soft translucent buttons instead of outlined ones. */
  cinema?: boolean;
};

const genreLine = (clip: Clip, t: (text: string) => string) =>
  (clip.genres.length > 0
    ? clip.genres.map((genre) => t(genre))
    : [clip.year, clip.type === "tv" ? t("Series") : t("Movie")].filter(Boolean)
  ).join(" • ");

/**
 * Clips on desktop and TV: the trailer plays in a large rounded card like the Home hero (title,
 * genres, synopsis and the main actions over the picture), with the rest of the feed as an
 * "Up next" list on the right. Phones keep the full-screen vertical feed.
 */
export function DesktopClipsView({
  clips,
  clipKey,
  currentKey,
  onSelect,
  categories,
  category,
  onCategory,
  muted,
  onToggleMute,
  isSaved,
  onToggleSaved,
  loading,
  fetchingMore,
  error,
  empty,
  onRetry,
  cinema = false,
}: DesktopClipsViewProps) {
  const { t } = useTranslation();
  const ghost = cinema
    ? "bg-white/[0.14] backdrop-blur-md hover:bg-white/25"
    : "border-2 border-white/80 hover:bg-white/15";
  const clip = clips.find((entry) => clipKey(entry) === currentKey) ?? null;
  const { mountRef, ready, playing, failed, progress, togglePlayback, seek } = useClipPlayer({
    videoKey: clip?.videoKey,
    active: clip !== null,
    muted,
  });
  const listRef = useRef<HTMLUListElement>(null);

  // Keep the playing clip in view in the list.
  useEffect(() => {
    if (!currentKey) return;
    const row = listRef.current?.querySelector<HTMLElement>(`[data-row-key="${currentKey}"]`);
    row?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [currentKey]);

  const ratio = progress.duration > 0 ? Math.min(1, progress.current / progress.duration) : 0;
  const remaining = Math.max(0, progress.duration - progress.current);
  const artwork = clip ? (clip.backdrop ?? clip.poster) : null;
  const saved = clip ? isSaved(clip) : false;
  const message = loading || (clips.length === 0 && !error && !empty);

  return (
    <div className="mx-5 hidden pb-10 desk:block">
      <div role="group" aria-label={t("Clip categories")} className="mt-4 flex flex-wrap gap-2">
        {categories.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={category === option.id}
            onClick={() => onCategory(option.id)}
            className={`tv-lift rounded-full px-6 py-3 text-base font-semibold transition active:scale-95 ${
              category === option.id
                ? "bg-primary text-primary-foreground shadow-md shadow-primary/25"
                : "bg-foreground/[0.07] text-foreground/75 hover:text-foreground"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="mt-5 grid h-[clamp(26rem,calc(100dvh-13.5rem),42rem)] grid-cols-[minmax(0,1fr)_21rem] gap-5 xl:grid-cols-[minmax(0,1fr)_25rem]">
        {/* Now playing */}
        <section
          aria-label={clip ? t("Now playing: {name}", { name: clip.name }) : t("Now playing")}
          className={`force-dark relative isolate overflow-hidden bg-black text-foreground shadow-[0_30px_80px_-40px_rgba(0,0,0,0.9)] ${
            cinema ? "rounded-[32px]" : "rounded-[2rem]"
          }`}
        >
          {artwork && (
            <img
              key={artwork}
              src={artwork}
              alt=""
              draggable={false}
              className={`absolute inset-0 size-full object-cover object-[70%_20%] transition-opacity duration-500 ${
                ready && playing ? "opacity-0" : "opacity-100"
              }`}
            />
          )}

          {clip && !failed && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-1/2 aspect-video -translate-y-1/2"
            >
              <div ref={mountRef} className="size-full [&_iframe]:size-full" />
            </div>
          )}

          {/* Click the picture to pause or resume */}
          {clip && (
            <button
              type="button"
              onClick={togglePlayback}
              aria-label={
                playing
                  ? t("Pause {name}", { name: clip.name })
                  : t("Play {name}", { name: clip.name })
              }
              className="absolute inset-0 size-full cursor-pointer"
            />
          )}

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(0,0,0,0.88)_0%,rgba(0,0,0,0.5)_40%,rgba(0,0,0,0.04)_72%),linear-gradient(0deg,rgba(0,0,0,0.78)_0%,transparent_50%)]"
          />

          {clip && ready && !playing && !failed && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <span className="grid size-20 place-items-center rounded-full bg-black/45 text-white backdrop-blur-sm">
                <Pause className="size-9" fill="currentColor" />
              </span>
            </div>
          )}

          {clip && !ready && !failed && (
            <div className="pointer-events-none absolute right-8 top-7 text-white/80">
              <Loader2 className="size-7 animate-spin" />
            </div>
          )}

          {clip && failed && (
            <p className="pointer-events-none absolute right-8 top-7 rounded-full bg-black/55 px-4 py-2 text-sm font-medium text-white/85">
              {t("This trailer couldn't be played.")}
            </p>
          )}

          {clip && (
            <>
              <div className="pointer-events-none absolute left-8 top-7 flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-semibold text-white backdrop-blur-md">
                <Film className="size-4 text-amber-400" />
                {t("Trailer")}
              </div>

              <div className="pointer-events-none absolute inset-y-0 left-0 z-10 flex w-[68%] flex-col justify-end gap-4 p-10 pb-16 xl:w-[60%]">
                <div className="flex flex-wrap gap-2">
                  {[
                    clip.type === "tv" ? t("Series") : t("Movie"),
                    ...clip.genres.slice(0, 2).map((genre) => t(genre)),
                  ].map((label) => (
                    <span
                      key={label}
                      className="rounded-full bg-white/15 px-4 py-1.5 text-sm font-medium text-white backdrop-blur-md"
                    >
                      {label}
                    </span>
                  ))}
                </div>
                <h2 className="line-clamp-2 font-display text-4xl font-bold leading-[1.1] tracking-tight text-white xl:text-5xl">
                  {clip.name}
                </h2>
                {clip.overview && (
                  <p className="line-clamp-2 max-w-xl text-base leading-relaxed text-white/80">
                    {clip.overview}
                  </p>
                )}
                <div className="pointer-events-auto mt-1 flex flex-wrap items-center gap-3">
                  <Link
                    to="/title/$id/$type"
                    params={{ id: String(clip.id), type: clip.type }}
                    onClick={() => triggerHaptic("light")}
                    className="tv-lift flex min-h-14 items-center gap-2.5 whitespace-nowrap rounded-full bg-white px-8 text-base font-bold text-black transition hover:bg-white/90 active:scale-95"
                  >
                    <Play className="size-5 fill-current" />
                    {t("Watch")}
                  </Link>
                  <button
                    type="button"
                    aria-pressed={saved}
                    onClick={() => {
                      triggerHaptic("light");
                      onToggleSaved(clip);
                    }}
                    className={`tv-lift flex min-h-14 items-center gap-2.5 whitespace-nowrap rounded-full ${ghost} px-7 text-base font-bold text-white transition  active:scale-95`}
                  >
                    {saved ? <Check className="size-5" /> : <Plus className="size-5" />}
                    {saved ? t("In My List") : t("My List")}
                  </button>
                  <button
                    type="button"
                    aria-label={muted ? t("Turn sound on") : t("Turn sound off")}
                    onClick={() => {
                      triggerHaptic("selection");
                      onToggleMute();
                    }}
                    className={`tv-lift flex size-14 items-center justify-center rounded-full ${ghost} text-white transition  active:scale-95`}
                  >
                    {muted ? <VolumeX className="size-6" /> : <Volume2 className="size-6" />}
                  </button>
                  <button
                    type="button"
                    aria-label={t("Share")}
                    onClick={() => void shareClip(clip)}
                    className={`tv-lift flex size-14 items-center justify-center rounded-full ${ghost} text-white transition  active:scale-95`}
                  >
                    <Send className="size-5" />
                  </button>
                </div>
              </div>

              {/* Progress */}
              <div className="absolute inset-x-10 bottom-5 z-10 flex items-center gap-4 text-white">
                <div
                  role="slider"
                  aria-label={t("Trailer progress")}
                  aria-valuemin={0}
                  aria-valuemax={Math.round(progress.duration)}
                  aria-valuenow={Math.round(progress.current)}
                  onPointerDown={seek}
                  className="relative flex h-6 flex-1 cursor-pointer items-center"
                >
                  <div className="h-1 w-full rounded-full bg-white/30">
                    <div
                      className="h-full rounded-full bg-white"
                      style={{ width: `${ratio * 100}%` }}
                    />
                  </div>
                </div>
                <span className="w-12 text-right text-sm tabular-nums text-white/75">
                  {formatClipTime(remaining)}
                </span>
              </div>
            </>
          )}

          {message && (
            <div className="absolute inset-0 grid place-items-center text-white/80">
              <div className="flex flex-col items-center gap-3">
                <Loader2 className="size-9 animate-spin" />
                <p className="text-sm font-medium">{t("Loading trailers…")}</p>
              </div>
            </div>
          )}

          {error && (
            <div className="absolute inset-0 grid place-items-center px-8 text-center text-white">
              <div>
                <p className="font-display text-xl font-bold">
                  {t("Clips are temporarily unavailable.")}
                </p>
                <p className="mt-1 text-sm text-white/70">{t("Please try again in a moment.")}</p>
                <button
                  type="button"
                  onClick={onRetry}
                  className="tv-lift mt-5 h-12 rounded-full bg-white px-7 text-sm font-semibold text-black active:scale-95"
                >
                  {t("Try again")}
                </button>
              </div>
            </div>
          )}

          {empty && (
            <div className="absolute inset-0 grid place-items-center px-8 text-center text-white">
              <div>
                <Film className="mx-auto size-10 text-white/60" strokeWidth={1.5} />
                <p className="mt-3 font-display text-xl font-bold">
                  {t("No trailers to show here yet.")}
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Up next */}
        <aside
          aria-label={t("Up next")}
          className={`flex min-h-0 flex-col bg-surface p-4 ${
            cinema ? "rounded-[32px]" : "rounded-[2rem] border border-border"
          }`}
        >
          <h3 className="px-2 pb-3 pt-1 font-display text-xl font-bold">{t("Up next")}</h3>
          <ul ref={listRef} className="no-scrollbar min-h-0 flex-1 space-y-2 overflow-y-auto">
            {clips.map((entry) => {
              const key = clipKey(entry);
              const active = key === currentKey;
              const thumb = entry.backdrop ?? entry.poster;
              return (
                <li key={key} data-row-key={key}>
                  <button
                    type="button"
                    aria-current={active ? "true" : undefined}
                    onClick={() => {
                      triggerHaptic("selection");
                      onSelect(key);
                    }}
                    className={`tv-lift flex w-full items-center gap-3 p-2 text-left ${cinema ? "rounded-[22px]" : "rounded-2xl"} transition active:scale-[0.99] ${
                      active ? "bg-primary/10 ring-2 ring-primary" : "hover:bg-foreground/[0.06]"
                    }`}
                  >
                    <span className="relative block aspect-video w-32 shrink-0 overflow-hidden rounded-xl bg-foreground/10 xl:w-36">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt=""
                          loading="lazy"
                          draggable={false}
                          className="size-full object-cover"
                        />
                      ) : (
                        <Film className="m-auto size-full p-5 text-foreground/40" />
                      )}
                      {active && (
                        <span className="absolute inset-0 grid place-items-center bg-black/40 text-white">
                          {playing ? (
                            <Pause className="size-5" fill="currentColor" />
                          ) : (
                            <Play className="size-5" fill="currentColor" />
                          )}
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-[15px] font-semibold leading-snug">
                        {entry.name}
                      </span>
                      <span className="mt-1 block truncate text-xs text-muted-foreground">
                        {genreLine(entry, t)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
            {fetchingMore && (
              <li className="grid h-14 place-items-center">
                <Loader2 className="size-5 animate-spin text-muted-foreground" />
              </li>
            )}
          </ul>
        </aside>
      </div>
    </div>
  );
}
