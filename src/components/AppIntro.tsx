import { useEffect, useState } from "react";

const SEEN_KEY = "stream-intro-seen";
const LETTERS = ["S", "t", "r", "e", "a", "m", "+"];
const SHOW_MS = 2900;
const FADE_MS = 500;

const PLAY_EVENT = "stream:play-intro";

/** Plays the logo intro again, e.g. right after a profile PIN is accepted. */
export function playAppIntro() {
  window.dispatchEvent(new Event(PLAY_EVENT));
}

function alreadySeen(): boolean {
  try {
    return sessionStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

/** Logo animation shown once each time the app is opened, before anything else. */
export function AppIntro() {
  const [phase, setPhase] = useState<"show" | "fade" | "done">("show");
  // Bumped on every replay so the animation restarts from the beginning.
  const [run, setRun] = useState(0);
  const [forced, setForced] = useState(false);

  useEffect(() => {
    const replay = () => {
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      setForced(true);
      setRun((value) => value + 1);
      setPhase("show");
    };
    window.addEventListener(PLAY_EVENT, replay);
    return () => window.removeEventListener(PLAY_EVENT, replay);
  }, []);

  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!forced && (reduce || alreadySeen())) {
      setPhase("done");
      return;
    }
    try {
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      // ignore
    }
    const fade = window.setTimeout(() => setPhase("fade"), SHOW_MS);
    const done = window.setTimeout(() => setPhase("done"), SHOW_MS + FADE_MS);
    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(done);
    };
  }, [run, forced]);

  if (phase === "done") return null;

  return (
    <div
      key={run}
      className="app-intro"
      data-phase={phase}
      role="presentation"
      aria-hidden="true"
      onClick={() => setPhase("done")}
    >
      <div className="loader-wrapper">
        {LETTERS.map((letter, index) => (
          <span key={index} className="loader-letter">
            {letter}
          </span>
        ))}
        <div className="loader" />
      </div>
    </div>
  );
}
