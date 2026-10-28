import { useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { Lock, X } from "lucide-react";
import { rememberReturnPath } from "../lib/auth-gate";
import { useTranslation } from "../lib/i18n";

/** Shown instead of a player when the visitor has no account session. */
export function SignInRequiredSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sign-in-required-title"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-sm rounded-3xl border border-border bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-foreground shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <span className="flex size-11 items-center justify-center rounded-full bg-primary/15 text-primary">
            <Lock className="size-5" />
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Close")}
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground/70 transition active:scale-90"
          >
            <X className="size-4" />
          </button>
        </div>
        <h2 id="sign-in-required-title" className="mt-3 font-display text-xl font-extrabold">
          {t("Sign in to keep watching")}
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          {t("Create a free account or sign in to play movies, series, live TV, sports and music.")}
        </p>
        <Link
          to="/signin"
          onClick={() => {
            rememberReturnPath();
            onClose();
          }}
          className="mt-5 flex min-h-12 w-full items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground transition active:scale-[0.98]"
        >
          {t("Sign in")}
        </Link>
        <Link
          to="/signup"
          onClick={onClose}
          className="mt-3 flex min-h-12 w-full items-center justify-center rounded-full bg-foreground/[0.08] text-sm font-bold text-foreground transition active:scale-[0.98]"
        >
          {t("Create account")}
        </Link>
      </div>
    </div>
  );
}
