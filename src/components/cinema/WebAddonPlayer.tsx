import { useEffect, useRef, useState } from "react";
import { SkipForward, X } from "lucide-react";
import { useTranslation } from "../../lib/i18n";
import type { AddonStream } from "../../lib/addons";
import { setPlayerPrefs, skipLabel, type SkipSegment } from "../../lib/skip-segments";

/**
 * Browser version of the add-on player (the Android app uses ExoPlayer instead). Plays a direct
 * mp4/webm url, or HLS through hls.js. Browsers cannot send custom request headers, so streams
 * that need them, or that block cross-site playback, fail and offer the regular servers.
 */
export function WebAddonPlayer({
  stream,
  title,
  segments,
  autoSkip,
  nextLabel,
  subtitleLang,
  onClose,
  onFailed,
}: {
  stream: AddonStream;
  title: string;
  segments: SkipSegment[];
  autoSkip: boolean;
  /** Set when there is a next episode: shows the next-episode card near the end. */
  nextLabel?: string | undefined;
  /** Remembered subtitle language ("off" for none). */
  subtitleLang: string | null;
  onClose: (positionSeconds: number, durationSeconds: number, playNext?: boolean) => void;
  onFailed: () => void;
}) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  const [silent, setSilent] = useState(false);
  const [now, setNow] = useState({ time: 0, duration: 0 });
  const autoSkipped = useRef<Set<number>>(new Set());

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let hls: import("hls.js").default | null = null;
    let cancelled = false;
    const mixed = location.protocol === "https:" && /^http:\/\//i.test(stream.url);
    const fail = () => {
      if (cancelled) return;
      const code = video.error?.code;
      setError(
        mixed
          ? t("This source uses an insecure link, which browsers block on this site.")
          : code === 4
            ? t("The browser cannot play this format. Try another source.")
            : t("This source would not play in the browser."),
      );
    };
    video.addEventListener("error", fail);
    video.muted = false;
    video.volume = 1;

    // Many add-on files carry Dolby (AC-3/E-AC-3) or DTS audio, which browsers cannot decode:
    // the picture plays and the sound is silently missing. Chrome reports how many audio bytes
    // were decoded, so a few seconds into playback zero means the audio format is unsupported.
    const silenceCheck = window.setInterval(() => {
      const probe = video as HTMLVideoElement & {
        webkitAudioDecodedByteCount?: number;
        mozHasAudio?: boolean;
      };
      if (video.paused || video.currentTime < 3) return;
      const noAudio = probe.webkitAudioDecodedByteCount === 0 || probe.mozHasAudio === false;
      if (noAudio && !video.muted && video.volume > 0) setSilent(true);
      window.clearInterval(silenceCheck);
    }, 1500);

    void (async () => {
      const isHls = /\.m3u8(\?|$)/i.test(stream.url);
      if (isHls && !video.canPlayType("application/vnd.apple.mpegurl")) {
        const { default: Hls } = await import("hls.js");
        if (cancelled) return;
        if (!Hls.isSupported()) return fail();
        hls = new Hls();
        hls.on(Hls.Events.ERROR, (_event, data) => data.fatal && fail());
        hls.loadSource(stream.url);
        hls.attachMedia(video);
      } else {
        video.src = stream.url;
      }
      void video.play().catch(() => undefined);
    })();

    return () => {
      cancelled = true;
      window.clearInterval(silenceCheck);
      video.removeEventListener("error", fail);
      hls?.destroy();
    };
  }, [stream.url, t]);

  // Track position for the skip button and the next-episode card; honour auto-skip.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const onTime = () => {
      setNow({
        time: video.currentTime,
        duration: Number.isFinite(video.duration) ? video.duration : 0,
      });
      if (!autoSkip) return;
      segments.forEach((segment, index) => {
        if (
          video.currentTime >= segment.start &&
          video.currentTime < segment.end - 1 &&
          !autoSkipped.current.has(index)
        ) {
          autoSkipped.current.add(index);
          video.currentTime = segment.end;
        }
      });
    };
    video.addEventListener("timeupdate", onTime);
    return () => video.removeEventListener("timeupdate", onTime);
  }, [segments, autoSkip]);

  // Remember the subtitle choice (language, or off) and restore it next time.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const tracks = video.textTracks;
    const apply = () => {
      if (!subtitleLang) return;
      for (let i = 0; i < tracks.length; i += 1) {
        const track = tracks[i];
        if (!track) continue;
        track.mode =
          subtitleLang !== "off" && track.language === subtitleLang ? "showing" : "disabled";
      }
    };
    apply();
    tracks.addEventListener("addtrack", apply);
    const onChange = () => {
      let showing: string | null = "off";
      for (let i = 0; i < tracks.length; i += 1) {
        const track = tracks[i];
        if (track?.mode === "showing") showing = track.language || "off";
      }
      setPlayerPrefs({ subtitleLang: showing });
    };
    // Only user changes should be remembered, so start listening after the restore settled.
    const timer = window.setTimeout(() => tracks.addEventListener("change", onChange), 1500);
    return () => {
      window.clearTimeout(timer);
      tracks.removeEventListener("addtrack", apply);
      tracks.removeEventListener("change", onChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream.url]);

  const activeSegment = segments.find((s) => now.time >= s.start && now.time < s.end - 1);
  const nearEnd = now.duration > 0 && now.duration - now.time < 40;

  const close = (playNext = false) => {
    const video = videoRef.current;
    onClose(
      video?.currentTime ?? 0,
      Number.isFinite(video?.duration) ? (video?.duration ?? 0) : 0,
      playNext,
    );
  };

  return (
    <div
      className="force-dark fixed inset-0 z-[80] flex flex-col bg-black text-white"
      role="dialog"
      aria-label={title}
    >
      <video ref={videoRef} controls playsInline autoPlay className="min-h-0 flex-1 bg-black">
        {stream.subtitles.map((sub, index) => (
          <track
            key={sub.url}
            kind="subtitles"
            src={sub.url}
            srcLang={sub.lang ?? "en"}
            label={sub.label ?? sub.lang ?? `Subtitle ${index + 1}`}
          />
        ))}
      </video>
      <button
        type="button"
        onClick={() => close()}
        aria-label={t("Close")}
        className="absolute left-4 top-[max(1rem,env(safe-area-inset-top))] flex size-12 items-center justify-center rounded-full bg-black/60 active:scale-90"
      >
        <X className="size-6" />
      </button>
      {activeSegment && (
        <button
          type="button"
          onClick={() => {
            const video = videoRef.current;
            if (video) video.currentTime = activeSegment.end;
          }}
          className="absolute bottom-24 right-5 flex h-12 items-center gap-2 rounded-full bg-white px-5 text-[15px] font-bold text-black shadow-lg active:scale-95"
        >
          <SkipForward className="size-4" /> {t(skipLabel(activeSegment.type))}
        </button>
      )}
      {nextLabel && nearEnd && (
        <button
          type="button"
          onClick={() => close(true)}
          className="absolute bottom-40 right-5 max-w-[16rem] rounded-[22px] bg-white px-5 py-3 text-left text-black shadow-lg active:scale-95"
        >
          <span className="block text-[12px] font-semibold uppercase tracking-wide text-black/50">
            {t("Next episode")}
          </span>
          <span className="block truncate text-[15px] font-bold">{nextLabel}</span>
        </button>
      )}
      {silent && !error && (
        <div className="absolute inset-x-4 top-[max(1rem,env(safe-area-inset-top))] ml-14 rounded-[24px] bg-[#121212]/95 p-4 text-[14px] text-white/80">
          {t(
            "No sound: this file's audio format (Dolby or DTS) is not supported by the browser. Pick another source, or copy the link into MX Player, VLC or any compatible player.",
          )}
          <button
            type="button"
            onClick={onFailed}
            className="mt-3 block h-11 rounded-full bg-white px-6 text-[15px] font-bold text-black active:scale-95"
          >
            {t("Pick another source")}
          </button>
        </div>
      )}
      {error && (
        <div className="absolute inset-x-4 bottom-8 rounded-[28px] bg-[#121212] p-5 text-center">
          <p className="text-[15px] text-white/75">{error}</p>
          <button
            type="button"
            onClick={onFailed}
            className="mt-4 h-[52px] rounded-full bg-white px-8 text-[16px] font-bold text-black active:scale-95"
          >
            {t("Pick another source")}
          </button>
        </div>
      )}
    </div>
  );
}
