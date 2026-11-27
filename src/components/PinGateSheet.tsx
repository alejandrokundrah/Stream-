"use client";

import React, { useEffect, useMemo, useRef, useState, forwardRef } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import { triggerHaptic } from "../lib/haptics";
import { useAdultPinGate } from "../lib/library-supabase";
import { useTranslation } from "../lib/i18n";
import { useCinemaSkinAnywhere as useCinemaSkin } from "../lib/skin";

export type PinGateMode = "create" | "verify" | "change" | "remove";

type PinGateSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: PinGateMode;
  /** Called after a successful verify OR after the PIN has been created/removed. */
  onSuccess?: () => void;
  /** Extra context shown under the title, e.g. "Verify PIN before opening a mature title". */
  context?: string;
};

const MIN_PIN_LEN = 4;
const MAX_PIN_LEN = 8;

export function PinGateSheet({ open, onOpenChange, mode, onSuccess, context }: PinGateSheetProps) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  const gate = useAdultPinGate();
  const [step, setStep] = useState<1 | 2>(1); // create=choose then confirm; change=old then new
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const firstRef = useRef<HTMLInputElement>(null);
  // The submit button disables itself while a save is in flight, and that
  // disabled state only lands after a re-render. A ref guard closes the window
  // where a second tap could start a competing save before the first resolved.
  const submittingRef = useRef(false);
  const [keyboardInset, setKeyboardInset] = useState(0);
  const focusTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (open) {
      triggerHaptic("light");
      setStep(1);
      setPin("");
      setConfirmPin("");
      setShowPin(false);
      setShowConfirm(false);
      setError(null);
      setSuccessMsg(null);
      setSubmitting(false);
      submittingRef.current = false;
      if (focusTimerRef.current) window.clearTimeout(focusTimerRef.current);
      focusTimerRef.current = window.setTimeout(() => firstRef.current?.focus(), 50);
    }
    return () => {
      if (focusTimerRef.current) window.clearTimeout(focusTimerRef.current);
    };
  }, [open, mode]);

  /**
   * Keeps the sheet clear of the soft keyboard.
   *
   * The native shell opts into edge-to-edge (MainActivity calls
   * setDecorFitsSystemWindows(false)) and the activity has no
   * windowSoftInputMode, so Android does not resize the WebView when the
   * keyboard opens. The dialog is `top-1/2 -translate-y-1/2`, so on a phone it
   * stayed centred against the full screen height and the confirm field plus the
   * save button ended up behind the keyboard with the page scroll-locked by
   * Radix. Measuring visualViewport and lifting the panel by the overlap is the
   * one approach that works in both the WebView and mobile Safari, without
   * pulling in the Capacitor Keyboard plugin.
   */
  useEffect(() => {
    if (!open) {
      setKeyboardInset(0);
      return;
    }
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      setKeyboardInset(Math.max(0, window.innerHeight - vv.height - vv.offsetTop));
    };
    update();
    // Do not subscribe to visualViewport scroll. Mobile browsers emit this
    // continuously while the keyboard pans the page, which makes the dialog
    // visibly move under the user's finger.
    vv.addEventListener("resize", update);
    return () => {
      vv.removeEventListener("resize", update);
    };
  }, [open]);

  const title = useMemo(() => {
    switch (mode) {
      case "create":
        return step === 1 ? t("Create 18+ access PIN") : t("Confirm your PIN");
      case "verify":
        return t("Enter 18+ access PIN");
      case "change":
        return step === 1 ? t("Enter current PIN") : t("Choose a new PIN");
      case "remove":
        return t("Turn off PIN protection");
    }
  }, [mode, step, t]);

  const description = useMemo(() => {
    if (context) return context;
    switch (mode) {
      case "create":
        return step === 1
          ? t(
              "Choose a {min}–{max} digit PIN. It will be required to view or enable mature (18+) content.",
              { min: MIN_PIN_LEN, max: MAX_PIN_LEN },
            )
          : t("Re-enter the same PIN to confirm. PINs are stored as a one-way hash.");
      case "verify":
        return t("This content is marked mature. Enter your PIN to continue.");
      case "change":
        return step === 1 ? t("Enter your current PIN to prove ownership.") : t("Pick a new PIN.");
      case "remove":
        return t("Enter your PIN to permanently disable PIN protection for mature content.");
    }
  }, [mode, step, context, t]);

  function validateNumber(val: string): string {
    return val.replace(/\D/g, "").slice(0, MAX_PIN_LEN);
  }

  async function handleSubmit() {
    if (submittingRef.current) return;
    submittingRef.current = true;
    triggerHaptic("light");
    setError(null);
    setSubmitting(true);
    try {
      if (mode === "create") {
        if (step === 1) {
          if (pin.length < MIN_PIN_LEN) {
            setError(t("PIN must be at least {min} digits", { min: MIN_PIN_LEN }));
            return;
          }
          setStep(2);
          return;
        }
        if (pin !== confirmPin) {
          setError(t("PINs don't match — try again"));
          setConfirmPin("");
          return;
        }
        const res = await gate.set(pin);
        if (!res.ok) {
          setError(res.reason);
          return;
        }
        setSuccessMsg(t("PIN created. Mature content is now protected."));
        closeSoon();
      } else if (mode === "verify") {
        if (pin.length < MIN_PIN_LEN) {
          setError(t("Incorrect PIN"));
          return;
        }
        const ok = await gate.verify(pin);
        if (!ok) {
          setError(t("Incorrect PIN. Try again."));
          setPin("");
          return;
        }
        setSuccessMsg(t("Unlocked. Enjoy."));
        closeSoon();
      } else if (mode === "change") {
        if (step === 1) {
          const ok = await gate.verify(pin);
          if (!ok) {
            setError(t("Current PIN was incorrect."));
            setPin("");
            return;
          }
          setPin("");
          setStep(2);
          return;
        }
        if (pin.length < MIN_PIN_LEN) {
          setError(t("New PIN must be {min}–{max} digits", { min: MIN_PIN_LEN, max: MAX_PIN_LEN }));
          return;
        }
        const res = await gate.set(pin);
        if (!res.ok) {
          setError(res.reason);
          return;
        }
        setSuccessMsg(t("PIN updated."));
        closeSoon();
      } else if (mode === "remove") {
        const ok = await gate.verify(pin);
        if (!ok) {
          setError(t("Incorrect PIN — cannot remove."));
          setPin("");
          return;
        }
        gate.remove();
        setSuccessMsg(t("PIN protection turned off."));
        closeSoon();
      }
    } catch {
      // Without this the promise rejected past the caller and the sheet just
      // sat there: no error, no success, button live again. That silent no-op
      // is what users reported as "can't save my PIN" on mobile.
      setError(t("Something went wrong saving your PIN. Please try again."));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  function closeSoon() {
    window.setTimeout(() => {
      onOpenChange(false);
      onSuccess?.();
    }, 650);
  }

  function close() {
    onOpenChange(false);
  }

  const primaryLabel = useMemo(() => {
    if (successMsg) return t("Done");
    if (submitting) return t("Saving…");
    if (mode === "create" && step === 1) return t("Continue");
    if (mode === "change" && step === 1) return t("Verify");
    if (mode === "verify") return t("Unlock");
    if (mode === "remove") return t("Turn off PIN");
    if (mode === "create" && step === 2) return t("Save PIN");
    if (mode === "change" && step === 2) return t("Save new PIN");
    return t("Continue");
  }, [mode, step, successMsg, submitting, t]);

  const secondaryLabel = useMemo(() => {
    if (mode === "change" && step === 2) return t("Cancel");
    if (mode === "create" && step === 2) return t("Back");
    return null;
  }, [mode, step, t]);

  const headerIcon =
    mode === "verify" ? (
      <ShieldAlert className="size-8" strokeWidth={1.6} />
    ) : mode === "remove" ? (
      <AlertCircle className="size-8" strokeWidth={1.6} />
    ) : (
      <ShieldCheck className="size-8" strokeWidth={1.6} />
    );
  const twoStep = mode === "create" || mode === "change";

  function onBack() {
    triggerHaptic("selection");
    if (mode === "change" && step === 2) {
      setStep(1);
      setPin("");
      setError(null);
      return;
    }
    if (mode === "create" && step === 2) {
      setStep(1);
      setConfirmPin("");
      setError(null);
      return;
    }
    close();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        overlayClassName={cinema ? "bg-black/75 backdrop-blur-md" : "bg-black/60 backdrop-blur-sm"}
        className={`w-[92%] max-w-sm max-h-[85dvh] overflow-y-auto overscroll-contain border-0 p-0 shadow-2xl data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 ${
          cinema
            ? "force-dark rounded-[32px] bg-[#121212] text-white"
            : "rounded-3xl bg-surface text-foreground"
        }`}
        style={
          // Keep Radix's translate-x/translate-y centering untouched. Changing
          // transform here overrides those utilities and can send the panel
          // to the upper-left on Android WebView. Move only the anchor point
          // vertically when the keyboard reduces the viewport.
          keyboardInset > 0
            ? {
                maxHeight: `calc(100dvh - ${keyboardInset}px - 1.5rem)`,
                top: `calc(50% - ${keyboardInset / 2}px)`,
              }
            : undefined
        }
      >
        <button
          type="button"
          aria-label={t("Close")}
          onClick={close}
          className={`absolute right-3 top-3 flex size-10 items-center justify-center rounded-full transition active:scale-90 ${
            cinema
              ? "bg-white/[0.09] text-white"
              : "text-foreground/60 hover:bg-foreground/[0.06] hover:text-foreground"
          }`}
        >
          <X className="size-5" strokeWidth={1.8} />
        </button>

        <div className="flex flex-col items-center px-6 pb-2 pt-8 text-center">
          <div
            className={`flex size-16 items-center justify-center rounded-full ${
              mode === "remove"
                ? "bg-destructive/10 text-destructive"
                : cinema
                  ? "bg-white/10 text-white"
                  : "bg-primary/10 text-primary"
            }`}
          >
            {headerIcon}
          </div>
          {twoStep && !successMsg && (
            <p className="eyebrow mt-4">{t("Step {step} of 2", { step })}</p>
          )}
          <DialogHeader
            className={`space-y-2 text-center sm:text-center ${twoStep ? "mt-1.5" : "mt-4"}`}
          >
            <DialogTitle
              className={`font-display font-bold leading-snug tracking-tight text-foreground ${cinema ? "text-[24px]" : "text-xl"}`}
            >
              {title}
            </DialogTitle>
            <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
              {description}
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="space-y-4 px-6 pt-4">
          {successMsg ? (
            <div className="flex items-center gap-3 rounded-2xl bg-emerald-500/10 px-4 py-3.5">
              <CheckCircle2 className="size-5 shrink-0 text-emerald-500" />
              <p className="text-sm font-medium text-foreground">{successMsg}</p>
            </div>
          ) : (
            <>
              <PinField
                ref={firstRef}
                label={
                  mode === "change" && step === 1
                    ? t("Current PIN")
                    : mode === "remove"
                      ? t("PIN")
                      : mode === "verify"
                        ? t("PIN")
                        : mode === "create" && step === 2
                          ? t("Confirm PIN")
                          : t("New PIN")
                }
                value={pin}
                onChange={(v) => setPin(validateNumber(v))}
                show={showPin}
                onToggleShow={() => setShowPin((s) => !s)}
                onSubmit={handleSubmit}
              />
              {(mode === "create" && step === 2) || (mode === "change" && step === 2) ? (
                <PinField
                  label={mode === "change" ? t("Confirm new PIN") : t("Confirm PIN")}
                  value={confirmPin}
                  onChange={(v) => setConfirmPin(validateNumber(v))}
                  show={showConfirm}
                  onToggleShow={() => setShowConfirm((s) => !s)}
                  onSubmit={handleSubmit}
                />
              ) : null}
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-2xl bg-destructive/10 px-4 py-3"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                  <p className="text-sm leading-snug text-destructive">{error}</p>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex flex-col gap-3 px-6 pb-6 pt-5">
          <button
            type="button"
            disabled={submitting || !!successMsg}
            aria-busy={submitting}
            onClick={handleSubmit}
            className={`flex w-full items-center justify-center rounded-full font-semibold transition active:scale-[0.98] disabled:opacity-60 ${
              cinema ? "h-[56px] text-[18px] font-bold" : "h-14 text-base"
            } ${
              mode === "remove" && !successMsg
                ? "bg-destructive text-white"
                : cinema
                  ? "bg-white text-black"
                  : "bg-primary text-primary-foreground"
            }`}
          >
            {primaryLabel}
          </button>
          {secondaryLabel && (
            <button
              type="button"
              onClick={onBack}
              className={`flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold transition active:scale-[0.98] ${
                cinema ? "bg-white/[0.09] text-white" : "bg-foreground/[0.07]"
              }`}
            >
              <ArrowLeft className="size-4" />
              {secondaryLabel}
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

type PinFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  show: boolean;
  onToggleShow: () => void;
  onSubmit?: () => void;
};

const PinField = forwardRef<HTMLInputElement, PinFieldProps>(function PinField(
  { label, value, onChange, show, onToggleShow, onSubmit }: PinFieldProps,
  ref,
) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <label className="eyebrow">{label}</label>
        {/* This used to be a <button onClick={onSubmit}> rendering static hint
            copy. On the confirm field it silently saved the PIN when tapped; on
            the first field it was a dead control that looked clickable. */}
        <span className="text-xs font-medium text-muted-foreground">
          {t("{min}–{max} digits", { min: MIN_PIN_LEN, max: MAX_PIN_LEN })}
        </span>
      </div>
      <div className="relative">
        <input
          ref={ref}
          type={show ? "tel" : "password"}
          inputMode="numeric"
          // Android Chrome and WebView ignore inputmode on type="password" and
          // raise the full alpha keyboard instead. validateNumber then strips
          // every keystroke, so the field stayed empty and the user was told
          // the PIN was "too short". pattern is the attribute that still
          // triggers the numeric keypad.
          pattern="[0-9]*"
          enterKeyHint={onSubmit ? "go" : undefined}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onSubmit?.();
            }
          }}
          placeholder="••••"
          className={`h-14 w-full px-14 text-center font-mono text-xl tracking-[0.5em] text-foreground outline-none transition placeholder:tracking-normal placeholder:text-muted-foreground ${
            cinema
              ? "h-[58px] rounded-full border border-transparent bg-white/[0.08] focus:border-white/60"
              : "rounded-2xl border border-foreground/15 bg-background focus:border-primary"
          }`}
        />
        <button
          type="button"
          onClick={onToggleShow}
          aria-label={show ? t("Hide PIN") : t("Show PIN")}
          className="absolute inset-y-0 right-2 my-auto flex size-10 items-center justify-center rounded-full text-foreground/60 transition hover:text-foreground active:scale-90"
        >
          {show ? (
            <EyeOff className="size-5" strokeWidth={1.7} />
          ) : (
            <Eye className="size-5" strokeWidth={1.7} />
          )}
        </button>
      </div>
      <PinDots length={value.length} max={MAX_PIN_LEN} min={MIN_PIN_LEN} cinema={cinema} />
    </div>
  );
});

function PinDots({
  length,
  max,
  min,
  cinema,
}: {
  length: number;
  max: number;
  min: number;
  cinema: boolean;
}) {
  return (
    <div className="flex items-center justify-center gap-2 pt-1" aria-hidden="true">
      {Array.from({ length: max }).map((_, i) => {
        const filled = i < length;
        const reached = length >= min;
        return (
          <span
            key={i}
            className={`block size-2.5 rounded-full transition-all ${
              filled
                ? reached
                  ? cinema
                    ? "scale-110 bg-white"
                    : "scale-110 bg-primary"
                  : "bg-foreground/40"
                : i < min
                  ? "bg-foreground/15"
                  : "bg-foreground/[0.07]"
            }`}
          />
        );
      })}
    </div>
  );
}
