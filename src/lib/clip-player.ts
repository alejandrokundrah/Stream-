import { useEffect, useRef, useState } from "react";
import type { Clip } from "./clips";
import { triggerHaptic } from "./haptics";
import { loadYouTubeApi, YT_ENDED, YT_PAUSED, YT_PLAYING, type YtPlayer } from "./youtube-iframe";

/**
 * The YouTube trailer behind one clip. Only the clip that is on screen (`active`) owns a player;
 * the phone feed and the desktop/TV layout both use this.
 */
export function useClipPlayer({
  videoKey,
  active,
  muted,
}: {
  videoKey: string | undefined;
  active: boolean;
  muted: boolean;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YtPlayer | null>(null);
  const mutedRef = useRef(muted);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [progress, setProgress] = useState({ current: 0, duration: 0 });

  mutedRef.current = muted;

  useEffect(() => {
    if (!active || !videoKey) return;
    let cancelled = false;
    let player: YtPlayer | null = null;
    setFailed(false);

    void loadYouTubeApi()
      .then((api) => {
        const host = mountRef.current;
        if (cancelled || !host) return;
        const target = document.createElement("div");
        host.replaceChildren(target);
        player = new api.Player(target, {
          videoId: videoKey,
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
              if (mutedRef.current) event.target.mute();
              else event.target.unMute();
              event.target.playVideo();
              setReady(true);
            },
            onStateChange: (event) => {
              if (event.data === YT_ENDED) {
                event.target.seekTo(0, true);
                event.target.playVideo();
              }
              setPlaying(event.data === YT_PLAYING);
              if (event.data === YT_PAUSED) setPlaying(false);
            },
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
      setReady(false);
      setPlaying(false);
      setProgress({ current: 0, duration: 0 });
    };
  }, [active, videoKey]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !ready) return;
    if (muted) player.mute();
    else player.unMute();
  }, [muted, ready]);

  useEffect(() => {
    if (!active || !ready) return;
    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (!player) return;
      setProgress({ current: player.getCurrentTime() || 0, duration: player.getDuration() || 0 });
    }, 250);
    return () => window.clearInterval(timer);
  }, [active, ready]);

  const togglePlayback = () => {
    const player = playerRef.current;
    if (!player || !ready) return;
    triggerHaptic("selection");
    if (playing) player.pauseVideo();
    else player.playVideo();
  };

  const seek = (event: React.PointerEvent<HTMLDivElement>) => {
    const player = playerRef.current;
    if (!player || progress.duration <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    player.seekTo(ratio * progress.duration, true);
    setProgress((previous) => ({ ...previous, current: ratio * previous.duration }));
  };

  return { mountRef, ready, playing, failed, progress, togglePlayback, seek };
}

/** Native share sheet where there is one, otherwise copies the link to the title page. */
export async function shareClip(clip: Clip) {
  triggerHaptic("light");
  const url = `${window.location.origin}/title/${clip.id}/${clip.type}`;
  if (navigator.share) {
    try {
      await navigator.share({
        title: clip.name,
        text: `Watch the trailer for ${clip.name} on STREAM+`,
        url,
      });
    } catch {
      // Cancelled by the user.
    }
  } else {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      /* clipboard unavailable */
    }
  }
}

/** True when the `desk:` Tailwind variant applies: the desktop layout, which TVs share. */
export function matchesDeskLayout(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia(
    "(min-width: 1600px), ((min-width: 768px) and (hover: hover) and (pointer: fine))",
  ).matches;
}
