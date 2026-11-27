import { useEffect, useState } from "react";
import { DISPLAY_MODE_EVENT, isTvActive, setDisplayMode } from "../../lib/display-mode";
import { useTranslation } from "../../lib/i18n";
import { useCinemaSkin } from "../../lib/skin";

const HINT_KEY = "streamplus:tv-hint-dismissed";

/**
 * A television whose browser does not say it is one still lands on the phone layout. On a wide,
 * landscape screen without a mouse, offer the TV layout once.
 */
export function TvSuggestion() {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  const [show, setShow] = useState(false);

  useEffect(() => {
    const decide = () => {
      let dismissed = false;
      try {
        dismissed = localStorage.getItem(HINT_KEY) === "1";
      } catch {
        // Treat unreadable storage as "not dismissed".
      }
      const wide = window.innerWidth >= 900 && window.innerWidth > window.innerHeight;
      const fineMouse = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
      setShow(!dismissed && wide && !fineMouse && !isTvActive());
    };
    decide();
    window.addEventListener("resize", decide);
    window.addEventListener(DISPLAY_MODE_EVENT, decide);
    return () => {
      window.removeEventListener("resize", decide);
      window.removeEventListener(DISPLAY_MODE_EVENT, decide);
    };
  }, []);

  if (!show) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(HINT_KEY, "1");
    } catch {
      // Ignore: the prompt may simply reappear next time.
    }
    setShow(false);
  };

  return (
    <div
      role="dialog"
      aria-label={t("Switch to the TV layout")}
      className={`fixed inset-x-4 z-[60] mx-auto flex max-w-md flex-col shadow-2xl ${
        cinema
          ? "bottom-36 gap-4 rounded-[32px] bg-[#121212] p-6 text-white"
          : "bottom-24 gap-3 rounded-3xl border border-border bg-surface p-4 text-foreground"
      }`}
    >
      <p className={cinema ? "text-[24px] font-bold tracking-tight" : "text-sm font-semibold"}>
        {t("Watching on a TV?")}
      </p>
      <p
        className={
          cinema ? "text-[15px] leading-relaxed text-white/60" : "text-xs text-muted-foreground"
        }
      >
        {t(
          "Switch to the TV layout for big text and remote-friendly navigation. You can change this any time in Settings, under Appearance.",
        )}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          autoFocus
          onClick={() => {
            setDisplayMode("tv");
            dismiss();
          }}
          className={`flex-1 rounded-full px-4 font-bold ${
            cinema
              ? "min-h-[56px] bg-white text-[17px] text-black focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-white/70"
              : "min-h-11 bg-primary text-sm text-primary-foreground"
          }`}
        >
          {t("Use TV layout")}
        </button>
        <button
          type="button"
          onClick={dismiss}
          className={`flex-1 rounded-full px-4 font-bold ${
            cinema
              ? "min-h-[56px] bg-white/[0.09] text-[17px] text-white focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-white/70"
              : "min-h-11 bg-foreground/[0.08] text-sm"
          }`}
        >
          {t("Not now")}
        </button>
      </div>
    </div>
  );
}
