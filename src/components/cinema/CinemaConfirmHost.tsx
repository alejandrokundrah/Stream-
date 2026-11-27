import { useEffect, useSyncExternalStore } from "react";
import { getPendingConfirm, subscribeConfirm } from "../../lib/confirm";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";

/** Draws the Cinema skin's confirm dialog for `confirmAction()`. Mounted once, in the root layout. */
export function CinemaConfirmHost() {
  const { t } = useTranslation();
  const pending = useSyncExternalStore(subscribeConfirm, getPendingConfirm, () => null);

  useEffect(() => {
    if (!pending) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") pending.resolve(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending]);

  if (!pending) return null;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-5 backdrop-blur-md animate-in fade-in duration-150"
      onClick={() => pending.resolve(false)}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="cinema-confirm-title"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-sm rounded-[32px] bg-[#121212] p-6 text-center text-white shadow-2xl animate-in zoom-in-95 duration-150"
      >
        <h2 id="cinema-confirm-title" className="text-[22px] font-bold leading-snug">
          {pending.title}
        </h2>
        {pending.detail && (
          <p className="mt-2 text-[15px] leading-relaxed text-white/55">{pending.detail}</p>
        )}
        <div className="mt-6 grid gap-3">
          <button
            type="button"
            autoFocus
            onClick={() => {
              triggerHaptic(pending.destructive ? "heavy" : "medium");
              pending.resolve(true);
            }}
            className={`h-[54px] rounded-full text-[17px] font-bold transition active:scale-[0.98] ${
              pending.destructive ? "bg-[#e5192d] text-white" : "bg-white text-black"
            }`}
          >
            {pending.confirmLabel ?? t("Confirm")}
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("light");
              pending.resolve(false);
            }}
            className="h-[54px] rounded-full bg-white/[0.09] text-[17px] font-semibold text-white transition active:scale-[0.98]"
          >
            {pending.cancelLabel ?? t("Cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}
