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

const BLOB =
  "M50 5 C60 0 72 6 78 15 C88 16 97 26 95 37 C102 46 99 60 92 67 C94 79 85 90 73 91 C66 100 52 102 44 95 C32 98 20 90 18 78 C6 72 1 58 8 48 C2 37 10 25 20 22 C24 10 38 3 50 5 Z";

/** A small phone screen drawn in each skin's real style, so the two choices are easy to tell apart. */
function Preview({ skin }: { skin: Skin }) {
  if (skin === "cinema") {
    return (
      <span
        aria-hidden="true"
        className="relative block h-56 w-full overflow-hidden rounded-[22px] bg-black p-3 text-white"
      >
        <span className="flex items-center gap-2">
          <span className="h-6 w-16 rounded-full ring-1 ring-white/30" />
          <span className="h-6 flex-1 rounded-full ring-1 ring-white/30" />
        </span>
        <span className="mt-3 block text-[15px] leading-none">
          <span className="font-extrabold">Welcome</span>{" "}
          <span className="font-light text-white/80">Back</span>
        </span>
        <span className="mt-3 flex items-end justify-between">
          <span className="text-[12px] leading-none">
            <span className="font-extrabold">Continue</span>{" "}
            <span className="font-light text-white/80">Watching</span>
          </span>
          <span className="rounded-full px-2 py-0.5 text-[8px] ring-1 ring-white/30">See All</span>
        </span>
        <span className="mt-3 flex justify-between gap-2">
          {["#7c3aed", "#0ea5e9", "#f59e0b"].map((color) => (
            <span key={color} className="block w-1/3">
              <svg viewBox="0 0 100 100" className="block w-full">
                <path d={BLOB} fill={color} opacity="0.85" />
              </svg>
              <span className="mx-auto mt-1 block h-1.5 w-3/4 rounded-full bg-white/40" />
            </span>
          ))}
        </span>
        <span className="absolute inset-x-6 bottom-2 flex justify-around rounded-full bg-[#161616] py-1.5 ring-1 ring-white/10">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={`size-3.5 rounded-full ${i === 0 ? "bg-white" : "bg-white/30"}`} />
          ))}
        </span>
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="relative block h-56 w-full overflow-hidden rounded-[22px] bg-background p-3 ring-1 ring-foreground/10"
    >
      <span className="flex items-center gap-2">
        <span className="size-6 rounded-full bg-foreground/20" />
        <span className="h-3 w-14 rounded-full bg-foreground/25" />
        <span className="ml-auto size-5 rounded-full bg-foreground/10" />
      </span>
      <span className="mt-2.5 flex gap-1.5">
        {["bg-primary", "bg-foreground/10", "bg-foreground/10"].map((cls, i) => (
          <span key={i} className={`h-4 flex-1 rounded-full ${cls}`} />
        ))}
      </span>
      <span className="mt-2.5 block h-[68px] rounded-[18px] bg-gradient-to-br from-violet-600 to-fuchsia-500 p-2">
        <span className="block h-2 w-16 rounded-full bg-white/80" />
        <span className="mt-1.5 block h-1.5 w-24 rounded-full bg-white/40" />
        <span className="mt-2 block h-4 w-12 rounded-full bg-white" />
      </span>
      <span className="mt-2.5 block h-2 w-20 rounded-full bg-foreground/30" />
      <span className="mt-2 flex gap-1.5">
        {["#7c3aed", "#ec4899", "#0ea5e9"].map((color) => (
          <span key={color} className="block flex-1">
            <span className="block h-[46px] rounded-[10px]" style={{ background: color, opacity: 0.8 }} />
            <span className="mt-1 block h-1.5 w-3/4 rounded-full bg-foreground/30" />
          </span>
        ))}
      </span>
      <span className="absolute inset-x-6 bottom-2 flex justify-around rounded-full bg-surface py-1.5 shadow ring-1 ring-foreground/10">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`size-3.5 rounded-full ${i === 0 ? "bg-primary" : "bg-foreground/25"}`} />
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
    { value: "classic", label: t("Classic"), hint: t("Colourful, follows your light or dark theme") },
    { value: "cinema", label: t("Cinema"), hint: t("Always black, outlined buttons, round posters") },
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
        <div className="mt-5 max-h-[52vh] space-y-3 overflow-y-auto pr-0.5">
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
                className={`block w-full rounded-[28px] p-2.5 text-left transition active:scale-[0.98] ${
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
