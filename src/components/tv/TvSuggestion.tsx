import { useEffect, useState } from "react";
import { DISPLAY_MODE_EVENT, isTvActive, setDisplayMode } from "../../lib/display-mode";
import { useTranslation } from "../../lib/i18n";

const HINT_KEY = "streamplus:tv-hint-dismissed";

/**
 * A television whose browser does not say it is one still lands on the phone layout. On a wide,
 * landscape screen without a mouse, offer the TV layout once.
 */
export function TvSuggestion() {
  const { t } = useTranslation();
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
      className="fixed inset-x-4 bottom-24 z-[60] mx-auto flex max-w-md flex-col gap-3 rounded-3xl border border-border bg-surface p-4 text-foreground shadow-2xl"
    >
      <p className="text-sm font-semibold">{t("Watching on a TV?")}</p>
      <p className="text-xs text-muted-foreground">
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
          className="min-h-11 flex-1 rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground"
        >
          {t("Use TV layout")}
        </button>
        <button
          type="button"
          onClick={dismiss}
          className="min-h-11 flex-1 rounded-full bg-foreground/[0.08] px-4 text-sm font-bold"
        >
          {t("Not now")}
        </button>
      </div>
    </div>
  );
}
