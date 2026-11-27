import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  LockKeyhole,
  LockKeyholeOpen,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Settings,
  Share2,
  SkipBack,
  SkipForward,
  ThumbsUp,
  TriangleAlert,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { triggerHaptic } from "../../lib/haptics";
import { setImmersiveMode } from "../../lib/immersive";
import { registerOverlayClose } from "../../lib/overlay";
import { enterLandscapeTheatre, exitLandscapeTheatre } from "../../lib/screen-orientation";
import {
  compactNumber,
  fetchRelated,
  formatDuration,
  formatViews,
  timeAgo,
  type YtChannel,
  type YtVideo,
} from "../../lib/youtube";
import { loadYouTubeApi, YT_ENDED, YT_PLAYING, type YtPlayer } from "../../lib/youtube-iframe";
import { useChannels, type useVideoLibrary } from "../../lib/youtube-library";
import { openOnYoutube, shareVideo } from "../../lib/youtube-share";
import { ChannelAvatar, VideoRow } from "./VideoCards";
import { useTranslation } from "../../lib/i18n";
import { useCinemaSkin } from "../../lib/skin";

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

/** YouTube's quality ids, best first, with the labels people expect. */
const QUALITY_LABELS: Record<string, string> = {
  highres: "4320p",
  hd2880: "2880p",
  hd2160: "2160p (4K)",
  hd1440: "1440p",
  hd1080: "1080p",
  hd720: "720p",
  large: "480p",
  medium: "360p",
  small: "240p",
  tiny: "144p",
  auto: "Auto",
};

const qualityLabel = (id: string, t: (text: string) => string) =>
  id === "auto" ? t("Auto") : (QUALITY_LABELS[id] ?? id);

type MenuView = "root" | "speed" | "quality";

type Library = ReturnType<typeof useVideoLibrary>;

export function WatchScreen({
  initial,
  region,
  library,
  onClose,
  onOpenChannel,
}: {
  initial: YtVideo;
  region: string;
  library: Library;
  onClose: () => void;
  onOpenChannel: (channel: { id: string; title: string }) => void;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  const [video, setVideo] = useState(initial);
  const [trail, setTrail] = useState<YtVideo[]>([]);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [menuView, setMenuView] = useState<MenuView>("root");
  const [rate, setRate] = useState(1);
  const [quality, setQuality] = useState("auto");
  const [qualityOptions, setQualityOptions] = useState<string[]>([]);
  const [locked, setLocked] = useState(false);
  const [unlockVisible, setUnlockVisible] = useState(false);
  const [descOpen, setDescOpen] = useState(false);
  const [progress, setProgress] = useState({ current: 0, duration: 0 });

  const mountRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YtPlayer | null>(null);
  const firstId = useRef(initial.id);
  const loadedId = useRef(initial.id);
  const nextRef = useRef<() => void>(() => undefined);
  const recordRef = useRef(library.recordWatch);
  recordRef.current = library.recordWatch;
  const usedFullscreen = useRef(false);
  const qualityRef = useRef("auto");
  const lockedRef = useRef(false);
  lockedRef.current = locked;

  const { data: related = [] } = useQuery({
    queryKey: ["yt-related", video.id, region],
    queryFn: () => fetchRelated(video, region),
    placeholderData: keepPreviousData,
    staleTime: 1000 * 60 * 30,
  });

  const channels = useChannels([video]);
  const channel: YtChannel | undefined = channels.get(video.channelId);

  /* ------------------------------ Player ------------------------------ */

  useEffect(() => {
    let cancelled = false;
    let player: YtPlayer | null = null;
    void loadYouTubeApi()
      .then((api) => {
        const host = mountRef.current;
        if (cancelled || !host) return;
        const target = document.createElement("div");
        host.replaceChildren(target);
        player = new api.Player(target, {
          videoId: firstId.current,
          playerVars: {
            autoplay: 1,
            controls: 0,
            disablekb: 1,
            fs: 0,
            rel: 0,
            playsinline: 1,
            modestbranding: 1,
            iv_load_policy: 3,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              setReady(true);
              event.target.playVideo();
            },
            onStateChange: (event) => {
              if (event.data === YT_ENDED) nextRef.current();
              setPlaying(event.data === YT_PLAYING);
              // A new video starts at YouTube's own choice, so ask for the chosen quality again.
              if (event.data === YT_PLAYING && qualityRef.current !== "auto") {
                event.target.setPlaybackQuality(qualityRef.current);
              }
            },
            // 101 / 150: the owner doesn't allow this video to play outside YouTube.
            onError: () => setFailed(true),
          },
        });
        playerRef.current = player;
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      playerRef.current = null;
      try {
        player?.destroy();
      } catch {
        /* the iframe may already be gone */
      }
    };
  }, []);

  // Switching videos reuses the same player.
  useEffect(() => {
    setFailed(false);
    setProgress({ current: 0, duration: 0 });
    const player = playerRef.current;
    if (player && ready && loadedId.current !== video.id) {
      loadedId.current = video.id;
      player.loadVideoById(video.id);
      player.setPlaybackRate(rate);
    }
    // `rate` is applied on its own below; only a new video should reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video.id, ready]);

  useEffect(() => {
    recordRef.current(video);
  }, [video]);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (!player) return;
      setProgress({ current: player.getCurrentTime() || 0, duration: player.getDuration() || 0 });
    }, 250);
    return () => window.clearInterval(timer);
  }, [ready]);

  // Controls fade out while playing, and stay up while paused.
  useEffect(() => {
    if (!controlsVisible || !playing || speedOpen) return;
    const timer = window.setTimeout(() => setControlsVisible(false), 3200);
    return () => window.clearTimeout(timer);
  }, [controlsVisible, playing, speedOpen]);

  // The unlock button shows after a tap on the locked screen, then hides again.
  useEffect(() => {
    if (!unlockVisible) return;
    const timer = window.setTimeout(() => setUnlockVisible(false), 2800);
    return () => window.clearTimeout(timer);
  }, [unlockVisible]);

  /* ----------------------------- Navigation ---------------------------- */

  const nextCandidate = related.find(
    (entry) => entry.id !== video.id && !trail.some((past) => past.id === entry.id),
  );

  const play = useCallback(
    (next: YtVideo) => {
      setTrail((past) => [...past, video]);
      setVideo(next);
      setControlsVisible(true);
    },
    [video],
  );

  const goNext = useCallback(() => {
    if (nextCandidate) play(nextCandidate);
  }, [nextCandidate, play]);
  nextRef.current = goNext;

  const goPrevious = () => {
    triggerHaptic("selection");
    const previous = trail[trail.length - 1];
    if (!previous) {
      playerRef.current?.seekTo(0, true);
      return;
    }
    setTrail((past) => past.slice(0, -1));
    setVideo(previous);
  };

  const exitFullscreen = useCallback(async () => {
    setFullscreen(false);
    await exitLandscapeTheatre();
    await setImmersiveMode(false);
  }, []);

  const toggleFullscreen = async () => {
    triggerHaptic("selection");
    if (fullscreen) {
      await exitFullscreen();
      return;
    }
    usedFullscreen.current = true;
    setFullscreen(true);
    await setImmersiveMode(true);
    await enterLandscapeTheatre();
  };

  // Android's back button: leave fullscreen first, then close the player.
  useEffect(() => {
    registerOverlayClose(() => {
      if (lockedRef.current) {
        setUnlockVisible(true);
        return;
      }
      if (fullscreen) void exitFullscreen();
      else onClose();
    });
    return () => registerOverlayClose(null);
  }, [fullscreen, exitFullscreen, onClose]);

  useEffect(
    () => () => {
      if (usedFullscreen.current) {
        void exitLandscapeTheatre();
        void setImmersiveMode(false);
      }
    },
    [],
  );

  /* ------------------------------ Controls ----------------------------- */

  const togglePlayback = () => {
    const player = playerRef.current;
    if (!player || !ready) return;
    triggerHaptic("selection");
    if (playing) player.pauseVideo();
    else player.playVideo();
    setControlsVisible(true);
  };

  const seek = (event: React.PointerEvent<HTMLDivElement>) => {
    const player = playerRef.current;
    if (!player || progress.duration <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    player.seekTo(ratio * progress.duration, true);
    setProgress((previous) => ({ ...previous, current: ratio * previous.duration }));
    setControlsVisible(true);
  };

  const chooseSpeed = (next: number) => {
    triggerHaptic("selection");
    setRate(next);
    playerRef.current?.setPlaybackRate(next);
    closeMenu();
  };

  const closeMenu = () => {
    setSpeedOpen(false);
    setMenuView("root");
  };

  const toggleMenu = () => {
    if (speedOpen) {
      closeMenu();
      return;
    }
    // YouTube only lists the qualities it can serve once the video is loaded.
    const levels = playerRef.current?.getAvailableQualityLevels() ?? [];
    setQualityOptions(levels.filter((level) => level !== "auto" && level in QUALITY_LABELS));
    setMenuView("root");
    setSpeedOpen(true);
  };

  const chooseQuality = (next: string) => {
    triggerHaptic("selection");
    qualityRef.current = next;
    setQuality(next);
    // "default" hands the choice back to YouTube (Auto).
    playerRef.current?.setPlaybackQuality(next === "auto" ? "default" : next);
    closeMenu();
  };

  const lockScreen = () => {
    triggerHaptic("medium");
    closeMenu();
    setControlsVisible(false);
    setUnlockVisible(false);
    setLocked(true);
  };

  const unlockScreen = () => {
    triggerHaptic("medium");
    setLocked(false);
    setUnlockVisible(false);
    setControlsVisible(true);
  };

  const ratio = progress.duration > 0 ? Math.min(1, progress.current / progress.duration) : 0;
  const following = library.isFollowing(video.channelId);
  const saved = library.isSaved(video.id);
  const liked = library.isLiked(video.id);
  const subscribers =
    channel?.subscribers !== undefined
      ? t("{count} subscribers", { count: compactNumber(channel.subscribers) })
      : "";

  const controlButton =
    "flex items-center justify-center rounded-full text-white transition active:scale-90";

  return (
    <div
      className={`fixed inset-0 z-[60] flex flex-col animate-in fade-in duration-150 ${
        cinema ? "force-dark bg-black text-white" : "app-canvas text-foreground"
      }`}
    >
      {/* Player */}
      <div className="shrink-0 pt-[env(safe-area-inset-top)] bg-black">
        <div
          className={
            fullscreen
              ? "fixed inset-0 z-[90] bg-black"
              : // On desktop and TV the screen is wide but not tall: a full-width 16:9 picture would
                // be taller than the window and push the timeline and full screen button off the
                // bottom. Cap the width by the height instead, and centre it on the black bar.
                "relative aspect-video w-full overflow-hidden rounded-b-[2rem] bg-black desk:mx-auto desk:w-[min(100%,calc((100dvh_-_16rem)*1.7778))]"
          }
        >
          <div ref={mountRef} className="absolute inset-0 [&_iframe]:size-full" />

          {failed && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/85 px-8 text-center text-white">
              <TriangleAlert className="size-9 text-white/70" strokeWidth={1.6} />
              <p className="text-sm font-medium">
                {t("This video can’t be played here. The owner only allows it on YouTube.")}
              </p>
              <button
                type="button"
                onClick={() => openOnYoutube(video)}
                className="flex h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-black active:scale-95"
              >
                <ExternalLink className="size-4" /> {t("Watch on YouTube")}
              </button>
            </div>
          )}

          {/* Tap the picture to show or hide the controls */}
          {!failed && (
            <button
              type="button"
              aria-label={t("Show or hide controls")}
              onClick={() => {
                closeMenu();
                setControlsVisible((visible) => !visible);
              }}
              className="absolute inset-0 size-full cursor-pointer"
            />
          )}

          {!failed && (
            <div
              className={`pointer-events-none absolute inset-0 transition-opacity duration-200 ${
                controlsVisible ? "opacity-100" : "opacity-0"
              }`}
            >
              <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/65" />

              <div
                className={`absolute inset-0 ${controlsVisible ? "[&_button]:pointer-events-auto" : ""}`}
              >
                <button
                  type="button"
                  onClick={fullscreen ? () => void exitFullscreen() : onClose}
                  aria-label={fullscreen ? t("Exit full screen") : t("Close player")}
                  className={`${controlButton} absolute left-3 top-3 size-11`}
                >
                  <ChevronDown className="size-7" strokeWidth={1.8} />
                </button>
                <button
                  type="button"
                  onClick={lockScreen}
                  aria-label={t("Lock screen")}
                  className={`${controlButton} absolute right-[3.75rem] top-3 size-11`}
                >
                  <LockKeyhole className="size-6" strokeWidth={1.8} />
                </button>
                <button
                  type="button"
                  onClick={toggleMenu}
                  aria-label={t("Settings")}
                  aria-expanded={speedOpen}
                  className={`${controlButton} absolute right-3 top-3 size-11`}
                >
                  <Settings className="size-6" strokeWidth={1.8} />
                </button>

                {speedOpen && (
                  <div
                    role="menu"
                    className="pointer-events-auto absolute right-3 top-16 max-h-[min(20rem,70%)] w-48 overflow-y-auto rounded-2xl bg-black/85 p-1.5 text-sm text-white backdrop-blur"
                  >
                    {menuView === "root" && (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => setMenuView("quality")}
                          className="flex h-11 w-full items-center justify-between rounded-xl px-3 hover:bg-white/10"
                        >
                          {t("Quality")}
                          <span className="flex items-center gap-1 text-white/60">
                            {qualityLabel(quality, t)}
                            <ChevronRight className="size-4" />
                          </span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => setMenuView("speed")}
                          className="flex h-11 w-full items-center justify-between rounded-xl px-3 hover:bg-white/10"
                        >
                          {t("Playback speed")}
                          <span className="flex items-center gap-1 text-white/60">
                            {rate === 1 ? t("Normal") : `${rate}×`}
                            <ChevronRight className="size-4" />
                          </span>
                        </button>
                      </>
                    )}

                    {menuView === "quality" && (
                      <>
                        <button
                          type="button"
                          onClick={() => setMenuView("root")}
                          className="flex w-full items-center gap-1 px-2 pb-1 pt-1.5 text-xs text-white/60"
                        >
                          <ChevronDown className="size-4 rotate-90" /> {t("Quality")}
                        </button>
                        {["auto", ...qualityOptions].map((option) => (
                          <button
                            key={option}
                            type="button"
                            role="menuitemradio"
                            aria-checked={quality === option}
                            onClick={() => chooseQuality(option)}
                            className="flex h-10 w-full items-center justify-between rounded-xl px-3 hover:bg-white/10"
                          >
                            {qualityLabel(option, t)}
                            {quality === option && <Check className="size-4" />}
                          </button>
                        ))}
                      </>
                    )}

                    {menuView === "speed" && (
                      <>
                        <button
                          type="button"
                          onClick={() => setMenuView("root")}
                          className="flex w-full items-center gap-1 px-2 pb-1 pt-1.5 text-xs text-white/60"
                        >
                          <ChevronDown className="size-4 rotate-90" /> {t("Playback speed")}
                        </button>
                        {SPEEDS.map((speed) => (
                          <button
                            key={speed}
                            type="button"
                            role="menuitemradio"
                            aria-checked={rate === speed}
                            onClick={() => chooseSpeed(speed)}
                            className="flex h-10 w-full items-center justify-between rounded-xl px-3 hover:bg-white/10"
                          >
                            {speed === 1 ? t("Normal") : `${speed}×`}
                            {rate === speed && <Check className="size-4" />}
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                )}

                <div className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 items-center justify-center gap-12">
                  <button
                    type="button"
                    onClick={goPrevious}
                    aria-label={t("Previous video")}
                    className={`${controlButton} size-12`}
                  >
                    <SkipBack className="size-8 fill-current" />
                  </button>
                  <button
                    type="button"
                    onClick={togglePlayback}
                    aria-label={playing ? t("Pause") : t("Play")}
                    className={`${controlButton} size-16`}
                  >
                    {playing ? (
                      <Pause className="size-12 fill-current" />
                    ) : (
                      <Play className="size-12 fill-current" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={goNext}
                    disabled={!nextCandidate}
                    aria-label={t("Next video")}
                    className={`${controlButton} size-12 disabled:opacity-35`}
                  >
                    <SkipForward className="size-8 fill-current" />
                  </button>
                </div>

                <div className="absolute inset-x-0 bottom-0 px-5 pb-4 text-sm font-medium tabular-nums text-white">
                  <div className="flex items-center justify-between">
                    <span>{formatDuration(progress.current)}</span>
                    <span className="flex items-center gap-3">
                      {progress.duration > 0 && formatDuration(progress.duration)}
                      <button
                        type="button"
                        onClick={() => void toggleFullscreen()}
                        aria-label={fullscreen ? t("Exit full screen") : t("Full screen")}
                        className={`${controlButton} size-9`}
                      >
                        {fullscreen ? (
                          <Minimize2 className="size-6" />
                        ) : (
                          <Maximize2 className="size-6" />
                        )}
                      </button>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Progress line (always visible, like the design) */}
          {!failed && (
            <div
              role="slider"
              aria-label={t("Video progress")}
              aria-valuemin={0}
              aria-valuemax={Math.round(progress.duration)}
              aria-valuenow={Math.round(progress.current)}
              onPointerDown={seek}
              className="absolute inset-x-0 bottom-0 z-10 flex h-4 cursor-pointer items-end"
            >
              <div className="h-[3px] w-full bg-white/25">
                <div
                  className={`h-full ${cinema ? "bg-white" : "bg-primary"}`}
                  style={{ width: `${ratio * 100}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Details */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-2xl">
          <section className="px-4 pt-4">
            <div className="flex items-start gap-3">
              <button
                type="button"
                onClick={() => onOpenChannel({ id: video.channelId, title: video.channelTitle })}
                aria-label={t("More from {channel}", { channel: video.channelTitle })}
                className="active:scale-90"
              >
                <ChannelAvatar channel={channel} name={video.channelTitle} className="size-12" />
              </button>
              <div className="min-w-0 flex-1">
                <h2 className="text-[17px] font-semibold leading-snug">{video.title}</h2>
                <p className="mt-1 line-clamp-1 text-[13px] text-muted-foreground">
                  {[video.channelTitle, subscribers].filter(Boolean).join(" · ")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDescOpen((open) => !open)}
                aria-label={descOpen ? t("Hide details") : t("Show details")}
                aria-expanded={descOpen}
                className="flex size-9 shrink-0 items-center justify-center rounded-full transition hover:bg-foreground/[0.06] active:scale-90"
              >
                <ChevronDown className={`size-6 transition ${descOpen ? "rotate-180" : ""}`} />
              </button>
            </div>

            {descOpen && (
              <div
                className={`mt-3 p-4 text-sm ${
                  cinema ? "rounded-[24px] bg-[#121212]" : "rounded-2xl bg-foreground/[0.05]"
                }`}
              >
                <p className="font-semibold">
                  {[formatViews(video.views), timeAgo(video.publishedAt)]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {video.description && (
                  <p className="mt-2 line-clamp-[12] whitespace-pre-line break-words text-foreground/80">
                    {video.description}
                  </p>
                )}
              </div>
            )}

            <div className="mt-5 grid grid-cols-4 gap-1 text-center text-[13px] text-foreground/80">
              <ActionButton
                label={video.likes === undefined ? t("Like") : compactNumber(video.likes)}
                active={liked}
                onClick={() => {
                  triggerHaptic("light");
                  library.toggleLiked(video);
                }}
                aria-pressed={liked}
              >
                <ThumbsUp
                  className={`size-6 ${
                    liked ? (cinema ? "fill-white text-white" : "fill-primary text-primary") : ""
                  }`}
                />
              </ActionButton>
              <ActionButton label={t("Share")} onClick={() => void shareVideo(video)}>
                <Share2 className="size-6" />
              </ActionButton>
              <ActionButton label="YouTube" onClick={() => openOnYoutube(video)}>
                <ExternalLink className="size-6" />
              </ActionButton>
              <ActionButton
                label={saved ? t("Saved") : t("Save")}
                active={saved}
                onClick={() => {
                  triggerHaptic("light");
                  library.toggleSaved(video);
                }}
                aria-pressed={saved}
              >
                {saved ? (
                  <BookmarkCheck className={`size-6 ${cinema ? "text-white" : "text-primary"}`} />
                ) : (
                  <Bookmark className="size-6" />
                )}
              </ActionButton>
            </div>

            <button
              type="button"
              aria-pressed={following}
              onClick={() => {
                triggerHaptic("medium");
                library.toggleFollow(
                  channel ?? { id: video.channelId, title: video.channelTitle, avatar: null },
                );
              }}
              className={`mt-5 flex h-14 w-full items-center justify-center rounded-full text-base font-semibold transition active:scale-[0.98] ${
                following
                  ? cinema
                    ? "bg-white/[0.12] text-white"
                    : "border border-foreground/20 text-foreground"
                  : cinema
                    ? "bg-white text-black"
                    : "bg-primary text-primary-foreground"
              }`}
            >
              {following ? t("Following") : t("Follow channel")}
            </button>
          </section>

          <section className="px-4 pb-4 pt-8">
            <h3 className="mb-4 text-sm font-semibold text-muted-foreground">
              {t("More like this")}
            </h3>
            <div className="space-y-5">
              {related.map((entry) => (
                <VideoRow
                  key={entry.id}
                  video={entry}
                  onOpen={play}
                  detail={[entry.channelTitle, formatViews(entry.views)]
                    .filter(Boolean)
                    .join(" · ")}
                />
              ))}
            </div>
          </section>
        </div>
      </div>

      {/* Locked: swallow every touch so nothing is hit by accident; a tap shows the unlock button */}
      {locked && (
        <div
          className="fixed inset-0 z-[100]"
          onClick={() => setUnlockVisible(true)}
          role="presentation"
        >
          {unlockVisible && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                unlockScreen();
              }}
              aria-label={t("Unlock screen")}
              className="absolute left-1/2 top-1/2 flex h-12 -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full bg-black/80 px-5 text-sm font-semibold text-white shadow-lg backdrop-blur animate-in fade-in zoom-in-95 duration-150 active:scale-95"
            >
              <LockKeyholeOpen className="size-5" /> {t("Tap to unlock")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function ActionButton({
  label,
  onClick,
  active = false,
  children,
  ...rest
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  children: React.ReactNode;
  "aria-pressed"?: boolean;
}) {
  const cinema = useCinemaSkin();
  return (
    <button
      type="button"
      onClick={onClick}
      {...rest}
      className={`flex flex-col items-center gap-1.5 py-2 transition active:scale-95 ${
        cinema
          ? "mx-0.5 rounded-[22px] bg-white/[0.07] active:bg-white/[0.12]"
          : "rounded-2xl hover:bg-foreground/[0.05]"
      }`}
    >
      {children}
      <span className={active ? `font-semibold ${cinema ? "text-white" : "text-primary"}` : ""}>
        {label}
      </span>
    </button>
  );
}
