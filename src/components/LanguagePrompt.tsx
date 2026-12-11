import { useEffect, useState } from "react";
import { Check, Globe } from "lucide-react";
import { useLocation } from "@tanstack/react-router";
import { triggerHaptic } from "../lib/haptics";
import { isProfileFlowPath } from "../lib/profiles-supabase";
import { updateProfileSettings } from "../lib/settings-supabase";

const OPTIONS = [
  { value: "English", label: "English", hint: "Continue in English" },
  { value: "French", label: "Français", hint: "Continuer en français" },
  { value: "Spanish", label: "Español", hint: "Continuar en español" },
  { value: "Portuguese", label: "Português", hint: "Continuar em português" },
] as const;

export const LANGUAGE_ASKED_EVENT = "streamplus:language-asked";
export const languageAsked = (profileId: string) => alreadyAskedFor(profileId);

const key = (profileId: string) => `streamplus:language-asked:${profileId}`;

function alreadyAskedFor(profileId: string) {
  try {
    return localStorage.getItem(key(profileId)) === "1";
  } catch {
    return true;
  }
}

/**
 * Asks once per profile, the first time it is opened (a new install or a new sign-up), which
 * language the app should use. The choice is saved as the profile's interface and content language.
 */
export function LanguagePrompt({
  profileId,
  ready,
  current,
}: {
  profileId: string | undefined;
  /** The profile's settings have loaded. */
  ready: boolean;
  current: string | undefined;
}) {
  const pathname = useLocation().pathname;
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string>("English");

  useEffect(() => {
    if (!profileId || !ready || isProfileFlowPath(pathname) || pathname === "/download") return;
    if (alreadyAskedFor(profileId)) return;
    setSelected(current ?? "English");
    setOpen(true);
  }, [profileId, ready, pathname, current]);

  if (!open || !profileId) return null;

  const finish = async (language: string | null) => {
    triggerHaptic("medium");
    try {
      localStorage.setItem(key(profileId), "1");
    } catch {
      /* private mode: the prompt may reappear */
    }
    setOpen(false);
    window.dispatchEvent(new Event(LANGUAGE_ASKED_EVENT));
    if (language && language !== current) {
      await updateProfileSettings(profileId, {
        interface_language: language as never,
        content_language: language as never,
      }).catch(() => undefined);
    }
  };

  return (
    <div className="fixed inset-0 z-[300] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="language-prompt-title"
        className="w-full max-w-sm rounded-[32px] bg-surface p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-foreground shadow-2xl ring-1 ring-foreground/10"
      >
        <span className="flex size-14 items-center justify-center rounded-full bg-primary/15 text-primary">
          <Globe className="size-7" strokeWidth={1.8} />
        </span>
        <h2 id="language-prompt-title" className="mt-4 font-display text-2xl font-extrabold">
          Choose your language
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          You can change it later in Settings.
        </p>
        <div className="mt-5 space-y-2.5">
          {OPTIONS.map((option) => {
            const active = selected === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => {
                  triggerHaptic("selection");
                  setSelected(option.value);
                }}
                aria-pressed={active}
                className={`flex min-h-16 w-full items-center gap-3 rounded-full px-6 text-left transition active:scale-[0.98] ${
                  active
                    ? "bg-primary text-primary-foreground shadow-md shadow-primary/30"
                    : "bg-foreground/[0.06]"
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-bold">{option.label}</span>
                  <span className={`block text-xs ${active ? "opacity-80" : "text-muted-foreground"}`}>
                    {option.hint}
                  </span>
                </span>
                {active && <Check className="size-5 shrink-0" strokeWidth={2.4} />}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => void finish(selected)}
          className="mt-5 min-h-14 w-full rounded-full bg-primary text-base font-bold text-primary-foreground shadow-md shadow-primary/30 transition active:scale-[0.98]"
        >
          {selected === "French" ? "Continuer" : selected === "Spanish" ? "Continuar" : selected === "Portuguese" ? "Continuar" : "Continue"}
        </button>
      </div>
    </div>
  );
}
