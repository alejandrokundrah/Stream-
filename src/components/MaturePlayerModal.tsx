import { useEffect, useState } from "react";
import { requireSignIn } from "../lib/auth-gate";
import { AlertCircle, ChevronDown, ExternalLink, RotateCcw, X } from "lucide-react";
import type { MatureVideo } from "../lib/eporner";
import { triggerHaptic } from "../lib/haptics";
import { useTranslation } from "../lib/i18n";
import { useCinemaSkinAnywhere as useCinemaSkin } from "../lib/skin";
import { openExternal } from "../lib/external-link";
import { setImmersiveMode } from "../lib/immersive";
import { registerOverlayClose } from "../lib/overlay";
import { enterLandscapeTheatre, exitLandscapeTheatre } from "../lib/screen-orientation";
import { EmbeddedPlayerFrame } from "./EmbeddedPlayerFrame";

// The embed pulls jQuery, video.js and the media segments before it can play, so
// it can legitimately take well past a few seconds on a mobile connection. The
// watchdog therefore never covers the player: it only raises a dismissible bar,
// because a slow embed and a blocked one look identical from here.
const LOAD_WATCHDOG_MS = 15000;

type MaturePlayerModalProps = {
  video: MatureVideo;
  close: () => void;
};

function MaturePlayerModalInner({ video, close }: MaturePlayerModalProps) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  const [status, setStatus] = useState<"loading" | "ready" | "stalled">("loading");
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    void setImmersiveMode(true);
    void enterLandscapeTheatre().catch(() => undefined);
    return () => {
      void setImmersiveMode(false);
      void exitLandscapeTheatre();
    };
  }, []);

  useEffect(() => {
    registerOverlayClose(close);
    return () => registerOverlayClose(null);
  }, [close]);

  useEffect(() => {
    setStatus("loading");
    const timer = window.setTimeout(() => setStatus("stalled"), LOAD_WATCHDOG_MS);
    return () => window.clearTimeout(timer);
  }, [nonce]);

  const retry = () => {
    triggerHaptic("light");
    setStatus("loading");
    setNonce((value) => value + 1);
  };

  const stalled = status === "stalled";

  return (
    <div
      className="force-dark fixed inset-0 z-[70] flex flex-col bg-black"
      role="dialog"
      aria-modal="true"
      aria-label={t("{title} player", { title: video.title })}
    >
      <header
        className={`flex shrink-0 items-center px-3.5 pt-[max(0.65rem,env(safe-area-inset-top))] ${
          cinema
            ? "gap-3 bg-black pb-3"
            : "gap-2 border-b border-foreground/10 bg-background py-2.5"
        }`}
      >
        <button
          type="button"
          onClick={close}
          className={`flex shrink-0 items-center justify-center rounded-full text-foreground active:scale-90 ${
            cinema ? "size-11 bg-white/[0.12]" : "size-9 bg-foreground/10"
          }`}
          aria-label={t("Close player")}
        >
          <ChevronDown className="size-5" />
        </button>
        <h2
          className={`min-w-0 flex-1 truncate font-display font-bold text-foreground ${
            cinema ? "text-[18px]" : "text-sm"
          }`}
        >
          {video.title}
        </h2>
        <button
          type="button"
          onClick={retry}
          className={`flex shrink-0 items-center justify-center rounded-full text-foreground active:scale-90 ${
            cinema ? "size-11 bg-white/[0.12]" : "size-9 bg-foreground/10"
          }`}
          aria-label={t("Reload video")}
        >
          <RotateCcw className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => void openExternal(video.watchUrl)}
          className={`flex shrink-0 items-center justify-center rounded-full text-foreground active:scale-90 ${
            cinema ? "size-11 bg-white/[0.12]" : "size-9 bg-foreground/10"
          }`}
          aria-label={t("Open video in browser")}
        >
          <ExternalLink className="size-4" />
        </button>
        <button
          type="button"
          onClick={close}
          className={`flex shrink-0 items-center justify-center rounded-full text-foreground active:scale-90 ${
            cinema ? "size-11 bg-white/[0.12]" : "size-9 bg-foreground/10"
          }`}
          aria-label={t("Close player")}
        >
          <X className="size-4" />
        </button>
      </header>

      <div className="relative flex min-h-0 flex-1 items-center justify-center bg-black">
        <div className="relative aspect-video h-auto w-full max-h-full max-w-full">
          {/* Poster sits under the embed so a blocked frame still shows something
              recognisable instead of a bare black rectangle. */}
          {video.thumbnail && (
            <img
              src={video.thumbnail}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 size-full bg-black object-contain opacity-40"
            />
          )}

          {status === "loading" && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/60">
              <div
                className={`size-10 animate-spin rounded-full border-2 border-t-transparent ${
                  cinema ? "border-white" : "border-primary"
                }`}
              />
              <p className="text-[11px] text-foreground/70">{t("Loading video…")}</p>
            </div>
          )}

          <EmbeddedPlayerFrame
            key={`${video.id}-${nonce}`}
            src={video.embedUrl}
            title={video.title}
            onLoad={() => setStatus((current) => (current === "loading" ? "ready" : current))}
            className="absolute inset-0 size-full border-0"
          />

          {status === "ready" && (
            <div className="pointer-events-none absolute bottom-3 right-3 z-10">
              <button
                type="button"
                onClick={() => void openExternal(video.watchUrl)}
                className={`pointer-events-auto inline-flex items-center gap-1.5 bg-black/75 font-bold text-white/80 backdrop-blur hover:text-white ${
                  cinema
                    ? "rounded-full px-3.5 py-2 text-[12px]"
                    : "rounded-lg px-2.5 py-2 text-[10px]"
                }`}
              >
                <ExternalLink className="size-3" />
                {t("Trouble with controls?")}
              </button>
            </div>
          )}

          {/* Recovery affordance. Deliberately not a full-cover error screen:
              hiding a working player behind it is what made every playback look
              broken. */}
          {stalled && (
            <div className="absolute inset-x-0 bottom-0 z-20 flex flex-col gap-2 bg-gradient-to-t from-black via-black/90 to-transparent p-3 pb-4">
              <div className="flex items-center gap-2">
                <AlertCircle className="size-4 shrink-0 text-primary" />
                <p className="min-w-0 flex-1 text-[11px] leading-snug text-foreground/80">
                  {t("Still loading. If nothing plays, retry — or open the video in your browser.")}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={retry}
                  className={`bg-foreground/10 px-4 py-2 text-xs font-bold text-foreground active:scale-95 ${
                    cinema ? "rounded-full bg-white/[0.12]" : "rounded-xl"
                  }`}
                >
                  {t("Retry")}
                </button>
                <button
                  type="button"
                  onClick={() => void openExternal(video.watchUrl)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold active:scale-95 ${
                    cinema ? "rounded-full bg-white text-black" : "rounded-xl bg-primary text-white"
                  }`}
                >
                  <ExternalLink className="size-3.5" />
                  {t("Open in browser")}
                </button>
                <button
                  type="button"
                  onClick={() => setStatus("ready")}
                  className="ml-auto rounded-xl px-3 py-2 text-xs font-bold text-foreground/60 active:scale-95"
                >
                  {t("Dismiss")}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <p
        className={`shrink-0 px-4 py-2 text-[10px] text-foreground/50 ${
          cinema
            ? "bg-black pb-[max(0.5rem,env(safe-area-inset-bottom))]"
            : "border-t border-foreground/10 bg-background"
        }`}
      >
        {video.duration} · {video.watchUrl.replace(/^https:\/\/www\./, "")}
      </p>
    </div>
  );
}

/** Needs an account: signed-out visitors see the sign-in prompt instead. */
export const MaturePlayerModal = requireSignIn(MaturePlayerModalInner);
