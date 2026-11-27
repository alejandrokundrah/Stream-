import { useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { Lock, X } from "lucide-react";
import { rememberReturnPath } from "../lib/auth-gate";
import { useTranslation } from "../lib/i18n";
import { useCinemaSkin } from "../lib/skin";

/** Shown instead of a player when the visitor has no account session. */
export function SignInRequiredSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className={`fixed inset-0 z-[80] flex items-end justify-center p-4 backdrop-blur-sm sm:items-center ${
        cinema ? "bg-black/75 backdrop-blur-md" : "bg-black/70"
      }`}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sign-in-required-title"
        onClick={(event) => event.stopPropagation()}
        className={`w-full max-w-sm pb-[max(1.25rem,env(safe-area-inset-bottom))] text-foreground shadow-2xl ${
          cinema
            ? "force-dark rounded-[32px] bg-[#121212] p-6 text-white"
            : "rounded-3xl border border-border bg-surface p-5"
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <span
            className={`flex items-center justify-center rounded-full ${
              cinema ? "size-14 bg-white/10 text-white" : "size-11 bg-primary/15 text-primary"
            }`}
          >
            <Lock className="size-5" />
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Close")}
            className={`flex shrink-0 items-center justify-center rounded-full transition active:scale-90 ${
              cinema
                ? "size-11 bg-white/[0.12] text-white"
                : "size-10 bg-foreground/[0.06] text-foreground/70"
            }`}
          >
            <X className="size-4" />
          </button>
        </div>
        <h2
          id="sign-in-required-title"
          className={`mt-3 font-display font-extrabold ${cinema ? "text-[26px] tracking-tight" : "text-xl"}`}
        >
          {t("Sign in to keep watching")}
        </h2>
        <p
          className={`mt-2 leading-relaxed text-muted-foreground ${cinema ? "text-[15px]" : "text-xs"}`}
        >
          {t("Create a free account or sign in to play movies, series, live TV, sports and music.")}
        </p>
        <Link
          to="/signin"
          onClick={() => {
            rememberReturnPath();
            onClose();
          }}
          className={`mt-5 flex w-full items-center justify-center rounded-full font-bold transition active:scale-[0.98] ${
            cinema
              ? "min-h-[56px] bg-white text-[18px] text-black"
              : "min-h-12 bg-primary text-sm text-primary-foreground"
          }`}
        >
          {t("Sign in")}
        </Link>
        <Link
          to="/signup"
          onClick={onClose}
          className={`mt-3 flex w-full items-center justify-center rounded-full font-bold transition active:scale-[0.98] ${
            cinema
              ? "min-h-[56px] bg-white/[0.09] text-[18px] text-white"
              : "min-h-12 bg-foreground/[0.08] text-sm text-foreground"
          }`}
        >
          {t("Create account")}
        </Link>
      </div>
    </div>
  );
}
