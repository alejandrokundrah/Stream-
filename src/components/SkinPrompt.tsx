import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { useLocation } from "@tanstack/react-router";
import { triggerHaptic } from "../lib/haptics";
import { isProfileFlowPath } from "../lib/profiles-supabase";
import { setSkin, useDesktopLayout, type Skin } from "../lib/skin";
import { LANGUAGE_ASKED_EVENT, languageAsked } from "./LanguagePrompt";
import { useTranslation } from "../lib/i18n";

const ASKED_KEY = "streamplus:skin-asked";

function skinAsked() {
  try {
    return localStorage.getItem(ASKED_KEY) === "1" || localStorage.getItem("streamplus:skin") !== null;
  } catch {
    return true;
  }
}

/** Mini phone preview of each skin. */
function Preview({ skin }: { skin: Skin }) {
  const cinema = skin === "cinema";
  return (
    <span
      aria-hidden="true"
      className={`mx-auto block h-32 w-full overflow-hidden rounded-2xl p-2 ${cinema ? "bg-black" : "bg-background ring-1 ring-foreground/10"}`}
    >
      <span className={`mb-2 block h-3 w-2/3 rounded-full ${cinema ? "bg-white/25" : "bg-foreground/15"}`} />
      <span className={`mb-2 block h-12 w-full ${cinema ? "rounded-xl bg-white/15" : "rounded-2xl bg-primary/50"}`} />
      <span className="flex gap-1.5">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className={`block h-10 flex-1 ${cinema ? "rounded-xl bg-white/20" : "rounded-2xl bg-foreground/15"}`}
          />
        ))}
      </span>
    </span>
  );
}

/**
 * Asks once per device which look to use (Classic or Cinema), right after the language question.
 * Not shown on desktop and TV, which always use the classic layout.
 */
export function SkinPrompt({ profileId }: { profileId: string | undefined }) {
  const { t } = useTranslation();
  const pathname = useLocation().pathname;
  const desktop = useDesktopLayout();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Skin>("classic");

  useEffect(() => {
    const check = () => {
      if (!profileId || desktop || skinAsked() || isProfileFlowPath(pathname) || pathname === "/download") return;
      if (!languageAsked(profileId)) return;
      setOpen(true);
    };
    check();
    window.addEventListener(LANGUAGE_ASKED_EVENT, check);
    return () => window.removeEventListener(LANGUAGE_ASKED_EVENT, check);
  }, [profileId, desktop, pathname]);

  if (!open) return null;

  const finish = () => {
    triggerHaptic("medium");
    try {
      localStorage.setItem(ASKED_KEY, "1");
    } catch {
      /* ignore */
    }
    setSkin(selected);
    setOpen(false);
  };

  const options: { value: Skin; label: string; hint: string }[] = [
    { value: "classic", label: t("Classic"), hint: t("Light and colourful") },
    { value: "cinema", label: t("Cinema"), hint: t("Dark, poster-first") },
  ];

  return (
    <div className="fixed inset-0 z-[300] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="skin-prompt-title"
        className="w-full max-w-sm rounded-[32px] bg-surface p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-foreground shadow-2xl ring-1 ring-foreground/10"
      >
        <h2 id="skin-prompt-title" className="font-display text-2xl font-extrabold">
          {t("Choose your look")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("You can change it later in Settings.")}
        </p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          {options.map((option) => {
            const active = selected === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  triggerHaptic("selection");
                  setSelected(option.value);
                }}
                className={`rounded-[26px] p-2.5 text-left transition active:scale-[0.97] ${
                  active ? "bg-primary/15 ring-2 ring-primary" : "bg-foreground/[0.05]"
                }`}
              >
                <Preview skin={option.value} />
                <span className="mt-2.5 flex items-center justify-between gap-2 px-1">
                  <span className="min-w-0">
                    <span className="block text-base font-bold">{option.label}</span>
                    <span className="block truncate text-xs text-muted-foreground">{option.hint}</span>
                  </span>
                  {active && <Check className="size-5 shrink-0 text-primary" strokeWidth={2.4} />}
                </span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={finish}
          className="mt-5 min-h-14 w-full rounded-full bg-primary text-base font-bold text-primary-foreground shadow-md shadow-primary/30 transition active:scale-[0.98]"
        >
          {t("Continue")}
        </button>
      </div>
    </div>
  );
}
