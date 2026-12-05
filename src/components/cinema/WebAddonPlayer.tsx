import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useTranslation } from "../../lib/i18n";
import type { AddonStream } from "../../lib/addons";

/**
 * Browser version of the add-on player (the Android app uses ExoPlayer instead). Plays a direct
 * mp4/webm url, or HLS through hls.js. Browsers cannot send custom request headers, so streams
 * that need them, or that block cross-site playback, fail and offer the regular servers.
 */
export function WebAddonPlayer({
  stream,
  title,
  onClose,
  onFailed,
}: {
  stream: AddonStream;
  title: string;
  onClose: (positionSeconds: number, durationSeconds: number) => void;
  onFailed: () => void;
}) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  const [silent, setSilent] = useState(false);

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

  const close = () => {
    const video = videoRef.current;
    onClose(video?.currentTime ?? 0, Number.isFinite(video?.duration) ? (video?.duration ?? 0) : 0);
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
        onClick={close}
        aria-label={t("Close")}
        className="absolute left-4 top-[max(1rem,env(safe-area-inset-top))] flex size-12 items-center justify-center rounded-full bg-black/60 active:scale-90"
      >
        <X className="size-6" />
      </button>
      {silent && !error && (
        <div className="absolute inset-x-4 top-[max(1rem,env(safe-area-inset-top))] ml-14 rounded-[24px] bg-[#121212]/95 p-4 text-[14px] text-white/80">
          {t(
            "No sound: this file's audio format (Dolby or DTS) is not supported by the browser. Pick another source, or use the Android app.",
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
