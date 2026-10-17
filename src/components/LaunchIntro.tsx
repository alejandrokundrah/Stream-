import { useCallback, useEffect, useRef, useState } from "react";
import { isTvActive } from "../lib/display-mode";

const SEEN_KEY = "streamplus:intro-seen";
/** Must match the `desk` variant in styles.css: those screens do not get the phone intro. */
const DESK_QUERY =
  "(min-width: 1600px), ((min-width: 768px) and (hover: hover) and (pointer: fine))";
/** If the video has not started by now (slow network, blocked playback) get out of the way. */
const START_TIMEOUT_MS = 6000;
const FADE_MS = 350;

/**
 * Runs in <head> before first paint, so a reload in the same launch (or a signed-in person) never
 * sees the cover. Supabase keeps a signed-in session in localStorage under sb-<project>-auth-token.
 */
export const introBootScript = `try{var s=0;for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(/^sb-.+-auth-token$/.test(k)&&localStorage.getItem(k)){s=1;break}}if(s||sessionStorage.getItem("${SEEN_KEY}")==="1"||matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.dataset.introDone="1"}catch(e){}`;

function markSeen() {
  try {
    window.sessionStorage.setItem(SEEN_KEY, "1");
  } catch {
    // Storage unavailable: the intro may replay on a reload, which is harmless.
  }
  document.documentElement.setAttribute("data-intro-done", "1");
}

/**
 * The STREAM+ intro film, played full screen once each time the app is opened on a phone or
 * tablet by someone who is not signed in, before the "Who's watching?" screen. Desktop and TV layouts never show it (CSS hides
 * the cover and this component removes itself on mount).
 *
 * Browsers only allow sound without a tap in some cases (an installed app, a returning visitor),
 * so playback is tried with sound first and falls back to muted with a "Tap for sound" button.
 */
export function LaunchIntro() {
  // Rendered on the server too, so the cover is already there on first paint.
  const [active, setActive] = useState(true);
  const [leaving, setLeaving] = useState(false);
  const [needsSound, setNeedsSound] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const finished = useRef(false);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    markSeen();
    setLeaving(true);
    window.setTimeout(() => setActive(false), FADE_MS);
  }, []);

  useEffect(() => {
    const skip =
      document.documentElement.hasAttribute("data-intro-done") ||
      window.matchMedia(DESK_QUERY).matches ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      isTvActive();
    if (skip) {
      finished.current = true;
      setActive(false);
      return;
    }

    const video = videoRef.current;
    if (!video) return;
    const giveUp = window.setTimeout(finish, START_TIMEOUT_MS);
    const started = () => window.clearTimeout(giveUp);
    video.addEventListener("playing", started, { once: true });

    video.muted = false;
    video.play().catch(() => {
      // Sound is blocked without a tap: play silently and offer to turn it on.
      video.muted = true;
      setNeedsSound(true);
      video.play().catch(finish);
    });

    return () => {
      window.clearTimeout(giveUp);
      video.removeEventListener("playing", started);
    };
  }, [finish]);

  if (!active) return null;

  const enableSound = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    setNeedsSound(false);
    void video.play().catch(() => undefined);
  };

  return (
    <div
      role="dialog"
      aria-label="STREAM+ intro"
      className="launch-intro fixed inset-0 z-[400] bg-black"
      style={{
        // Stays visible while html.launch-pending hides the rest of the app.
        visibility: "visible",
        opacity: leaving ? 0 : 1,
        transition: `opacity ${FADE_MS}ms ease`,
      }}
      onClick={needsSound ? enableSound : undefined}
    >
      <video
        ref={videoRef}
        src="/intro/stream-intro.mp4"
        className="h-full w-full object-contain"
        playsInline
        preload="auto"
        disablePictureInPicture
        onEnded={finish}
        onError={finish}
      />
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          finish();
        }}
        className="absolute right-4 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white/90 backdrop-blur active:scale-95"
        style={{ top: "calc(env(safe-area-inset-top, 0px) + 1rem)" }}
      >
        Skip
      </button>
      {needsSound && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            enableSound();
          }}
          className="absolute left-1/2 -translate-x-1/2 rounded-full bg-white/10 px-5 py-2.5 text-sm font-semibold text-white backdrop-blur active:scale-95"
          style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 2.5rem)" }}
        >
          Tap for sound
        </button>
      )}
    </div>
  );
}
