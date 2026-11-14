import { useEffect, useState } from "react";

const SEEN_KEY = "stream-intro-seen";
const LETTERS = ["S", "t", "r", "e", "a", "m", "+"];
const SHOW_MS = 2900;
const FADE_MS = 500;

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

  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce || alreadySeen()) {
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
  }, []);

  if (phase === "done") return null;

  return (
    <div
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
