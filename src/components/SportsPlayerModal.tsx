import { useEffect, useState } from "react";
import { requireSignIn } from "../lib/auth-gate";
import { Capacitor } from "@capacitor/core";
import { ChevronDown, ExternalLink, Server, X } from "lucide-react";
import { openExternal } from "../lib/external-link";
import { registerOverlayClose } from "../lib/overlay";
import { triggerHaptic } from "../lib/haptics";
import { EmbeddedPlayerFrame } from "./EmbeddedPlayerFrame";

import { useTranslation } from "../lib/i18n";
export type SportsStream = { name: string; url: string };

type SportsPlayerModalProps = {
  title: string;
  streams: SportsStream[];
  close: () => void;
};

function SportsPlayerModalInner({ title, streams, close }: SportsPlayerModalProps) {
  const { t } = useTranslation();
  const [streamIndex, setStreamIndex] = useState(0);
  const [showSources, setShowSources] = useState(false);
  const [nonce, setNonce] = useState(0);
  const activeStream = streams[streamIndex] ?? streams[0];
  const isNative = Capacitor.isNativePlatform();
  // iPhone/iPad (Safari and Chrome both use WebKit): some embed providers
  // fail there with "video file cannot be played (224003)", so offer a way out.
  const isIOS =
    typeof navigator !== "undefined" &&
    (/iP(hone|ad|od)/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

  useEffect(() => {
    registerOverlayClose(close);
    return () => registerOverlayClose(null);
  }, [close]);

  if (!activeStream) return null;

  return (
    <div
      className="force-dark fixed inset-0 z-[70] flex flex-col bg-black"
      role="dialog"
      aria-modal="true"
      aria-label={`${title} live player`}
    >
      <header className="flex shrink-0 items-center gap-2 border-b border-foreground/10 bg-background px-3.5 py-2.5 pt-[max(0.65rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={close}
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground/10 text-foreground"
          aria-label={t("Close player")}
        >
          <ChevronDown className="size-5" />
        </button>
        <h2 className="min-w-0 flex-1 truncate font-display text-sm font-bold text-foreground">
          {title}
        </h2>
        <button
          type="button"
          onClick={() => setShowSources((value) => !value)}
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground/10 text-foreground"
          aria-label={t("Choose stream source")}
          aria-expanded={showSources}
        >
          <Server className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => void openExternal(activeStream.url)}
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground/10 text-foreground"
          aria-label={t("Open stream in browser")}
        >
          <ExternalLink className="size-4" />
        </button>
        <button
          type="button"
          onClick={close}
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground/10 text-foreground"
          aria-label={t("Close player")}
        >
          <X className="size-4" />
        </button>
      </header>

      {showSources && (
        <div className="absolute right-3 top-[calc(env(safe-area-inset-top)+3.65rem)] z-20 w-56 rounded-xl border border-foreground/15 bg-surface p-1.5 shadow-2xl">
          {streams.map((stream, index) => (
            <button
              key={`${stream.name}-${index}`}
              type="button"
              onClick={() => {
                triggerHaptic("selection");
                setStreamIndex(index);
                setNonce((value) => value + 1);
                setShowSources(false);
              }}
              className={`block w-full rounded-lg px-3 py-2 text-left text-xs font-bold ${index === streamIndex ? "bg-primary text-white" : "text-white/80 hover:bg-foreground/10"}`}
            >
              {stream.name}
            </button>
          ))}
        </div>
      )}

      <div className="flex min-h-0 flex-1 items-center justify-center bg-black">
        <div className="relative aspect-video h-auto w-full max-h-full max-w-full">
          <EmbeddedPlayerFrame
            key={`${activeStream.url}-${nonce}`}
            src={isNative ? "about:blank" : activeStream.url}
            title={`${title} — ${activeStream.name}`}
            className={isNative ? "hidden" : "absolute inset-0 size-full border-0"}
          />
          {isNative && (
            <div className="absolute inset-0 flex items-center justify-center p-5">
              <div className="w-full max-w-sm rounded-3xl border border-foreground/10 bg-surface p-6 text-center shadow-2xl">
                <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                  <ExternalLink className="size-7" />
                </div>
                <h3 className="mt-4 font-display text-lg font-bold text-foreground">
                  {t("Continue in browser")}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-foreground/60">
                  {t(
                    "This live provider does not allow playback inside Android’s embedded web view. Opening it in your browser is required for the player controls to work.",
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => void openExternal(activeStream.url)}
                  className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-white shadow-lg shadow-primary/20 active:scale-[0.98]"
                >
                  <ExternalLink className="size-4" />
                  {t("Open live match")}
                </button>
                <p className="mt-3 text-[10px] text-foreground/35">Source: {activeStream.name}</p>
              </div>
            </div>
          )}
          <div className="pointer-events-none absolute bottom-3 right-3 z-10">
            <button
              type="button"
              onClick={() => void openExternal(activeStream.url)}
              className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg bg-black/75 px-2.5 py-2 text-[10px] font-bold text-white/80 backdrop-blur hover:text-white"
            >
              <ExternalLink className="size-3" />
              {t("Trouble with controls?")}
            </button>
          </div>
        </div>
      </div>

      {isIOS && !isNative && (
        <div className="flex shrink-0 items-center gap-2 border-t border-foreground/10 bg-background px-3.5 py-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))]">
          <p className="min-w-0 flex-1 text-[11px] leading-snug text-foreground/60">
            {t("Video not playing on iPhone? Try another source.")}
          </p>
          {streams.length > 1 && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic("selection");
                setStreamIndex((value) => (value + 1) % streams.length);
                setNonce((value) => value + 1);
              }}
              className="shrink-0 rounded-lg bg-primary px-3 py-2 text-[11px] font-bold text-white active:scale-[0.98]"
            >
              {t("Next source")}
            </button>
          )}
          <button
            type="button"
            onClick={() => void openExternal(activeStream.url)}
            className="shrink-0 rounded-lg bg-foreground/10 px-3 py-2 text-[11px] font-bold text-foreground active:scale-[0.98]"
          >
            {t("Open in browser")}
          </button>
        </div>
      )}
    </div>
  );
}

/** Needs an account: signed-out visitors see the sign-in prompt instead. */
export const SportsPlayerModal = requireSignIn(SportsPlayerModalInner);
