import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { triggerHaptic } from "../lib/haptics";
import { useTranslation } from "../lib/i18n";

/** Phone app bar: back arrow and a centred title. Desktop uses the main header instead. */
export function ScreenHeader({ title }: { title: string }) {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const goBack = () => {
    triggerHaptic("light");
    if (window.history.length > 1) window.history.back();
    else void navigate({ to: "/" });
  };

  return (
    <header className="sticky top-0 z-20 bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur-xl desk:hidden">
      <div className="grid h-16 grid-cols-[2.75rem_1fr_2.75rem] items-center px-4">
        <button
          type="button"
          onClick={goBack}
          aria-label={t("Go back")}
          className="flex size-11 items-center justify-center rounded-full transition hover:bg-foreground/[0.06] active:scale-90"
        >
          <ArrowLeft className="size-6" strokeWidth={1.8} />
        </button>
        <h1 className="text-center font-display text-lg font-semibold">{title}</h1>
        <span aria-hidden="true" />
      </div>
    </header>
  );
}
