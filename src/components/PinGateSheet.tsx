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
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { triggerHaptic } from "../lib/haptics";
import { useAdultPinGate } from "../lib/library";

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
  const focusTimerRef = useRef<ReturnType<typeof window.setTimeout> | null>(null);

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
        return step === 1 ? "Create 18+ access PIN" : "Confirm your PIN";
      case "verify":
        return "Enter 18+ access PIN";
      case "change":
        return step === 1 ? "Enter current PIN" : "Choose a new PIN";
      case "remove":
        return "Turn off PIN protection";
    }
  }, [mode, step]);

  const description = useMemo(() => {
    if (context) return context;
    switch (mode) {
      case "create":
        return step === 1
          ? `Choose a ${MIN_PIN_LEN}–${MAX_PIN_LEN} digit PIN. It will be required to view or enable mature (18+) content.`
          : "Re-enter the same PIN to confirm. PINs are stored as a one-way hash.";
      case "verify":
        return "This content is marked mature. Enter your PIN to continue.";
      case "change":
        return step === 1 ? "Enter your current PIN to prove ownership." : "Pick a new PIN.";
      case "remove":
        return "Enter your PIN to permanently disable PIN protection for mature content.";
    }
  }, [mode, step, context]);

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
            setError(`PIN must be at least ${MIN_PIN_LEN} digits`);
            return;
          }
          setStep(2);
          return;
        }
        if (pin !== confirmPin) {
          setError("PINs don't match — try again");
          setConfirmPin("");
          return;
        }
        const res = await gate.set(pin);
        if (!res.ok) {
          setError(res.reason);
          return;
        }
        setSuccessMsg("PIN created. Mature content is now protected.");
        closeSoon();
      } else if (mode === "verify") {
        if (pin.length < MIN_PIN_LEN) {
          setError("Incorrect PIN");
          return;
        }
        const ok = await gate.verify(pin);
        if (!ok) {
          setError("Incorrect PIN. Try again.");
          setPin("");
          return;
        }
        setSuccessMsg("Unlocked. Enjoy.");
        closeSoon();
      } else if (mode === "change") {
        if (step === 1) {
          const ok = await gate.verify(pin);
          if (!ok) {
            setError("Current PIN was incorrect.");
            setPin("");
            return;
          }
          setPin("");
          setStep(2);
          return;
        }
        if (pin.length < MIN_PIN_LEN) {
          setError(`New PIN must be ${MIN_PIN_LEN}–${MAX_PIN_LEN} digits`);
          return;
        }
        const res = await gate.set(pin);
        if (!res.ok) {
          setError(res.reason);
          return;
        }
        setSuccessMsg("PIN updated.");
        closeSoon();
      } else if (mode === "remove") {
        const ok = await gate.verify(pin);
        if (!ok) {
          setError("Incorrect PIN — cannot remove.");
          setPin("");
          return;
        }
        gate.remove();
        setSuccessMsg("PIN protection turned off.");
        closeSoon();
      }
    } catch {
      // Without this the promise rejected past the caller and the sheet just
      // sat there: no error, no success, button live again. That silent no-op
      // is what users reported as "can't save my PIN" on mobile.
      setError("Something went wrong saving your PIN. Please try again.");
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
    if (successMsg) return "Done";
    if (submitting) return "Saving…";
    if (mode === "create" && step === 1) return "Continue";
    if (mode === "change" && step === 1) return "Verify";
    if (mode === "verify") return "Unlock";
    if (mode === "remove") return "Turn off PIN";
    if (mode === "create" && step === 2) return "Save PIN";
    if (mode === "change" && step === 2) return "Save new PIN";
    return "Continue";
  }, [mode, step, successMsg, submitting]);

  const secondaryLabel = useMemo(() => {
    if (mode === "change" && step === 2) return "Cancel";
    if (mode === "create" && step === 2) return "Back";
    return null;
  }, [mode, step]);

  const headerIcon =
    mode === "verify" ? (
      <ShieldAlert className="size-6 text-primary" />
    ) : mode === "remove" ? (
      <AlertCircle className="size-6 text-destructive" />
    ) : (
      <ShieldCheck className="size-6 text-primary" />
    );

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
        className="w-[92%] max-w-sm max-h-[85dvh] overflow-y-auto overscroll-contain rounded-2xl border-foreground/10 bg-surface text-foreground p-0 shadow-2xl data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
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
        <div className="flex items-start justify-between gap-3 px-5 pt-5">
          <div className="flex items-start gap-3">
            <div className="flex size-11 items-center justify-center rounded-2xl border border-foreground/10 bg-foreground/[0.04]">
              {headerIcon}
            </div>
            <DialogHeader className="text-left space-y-1.5">
              <DialogTitle className="text-base font-bold tracking-tight text-foreground">
                {title}
              </DialogTitle>
              <DialogDescription className="text-xs leading-relaxed text-muted-foreground pr-4">
                {description}
              </DialogDescription>
            </DialogHeader>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={close}
            className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-foreground/[0.06] active:scale-95 transition"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="space-y-3 px-5 pt-4">
          {successMsg ? (
            <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.07] px-3.5 py-3">
              <CheckCircle2 className="mt-0.5 size-4 text-emerald-400 shrink-0" />
              <p className="text-xs text-emerald-200/90">{successMsg}</p>
            </div>
          ) : (
            <>
              <PinField
                ref={firstRef}
                label={
                  mode === "change" && step === 1
                    ? "Current PIN"
                    : mode === "remove"
                      ? "PIN"
                      : mode === "verify"
                        ? "PIN"
                        : mode === "create" && step === 2
                          ? "Confirm PIN"
                          : "New PIN"
                }
                value={pin}
                onChange={(v) => setPin(validateNumber(v))}
                show={showPin}
                onToggleShow={() => setShowPin((s) => !s)}
                onSubmit={handleSubmit}
              />
              {(mode === "create" && step === 2) || (mode === "change" && step === 2) ? (
                <PinField
                  label={mode === "change" ? "Confirm new PIN" : "Confirm PIN"}
                  value={confirmPin}
                  onChange={(v) => setConfirmPin(validateNumber(v))}
                  show={showConfirm}
                  onToggleShow={() => setShowConfirm((s) => !s)}
                  onSubmit={handleSubmit}
                />
              ) : null}
              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/[0.08] px-3 py-2">
                  <AlertCircle className="mt-0.5 size-3.5 text-destructive shrink-0" />
                  <p className="text-[11px] leading-snug text-destructive-foreground/90">{error}</p>
                </div>
              )}
            </>
          )}
        </div>

        <DialogFooter className="sm:justify-between px-5 py-4 gap-2">
          {secondaryLabel ? (
            <Button variant="ghost" className="text-xs" onClick={onBack}>
              <ArrowLeft className="size-3.5 mr-1" />
              {secondaryLabel}
            </Button>
          ) : (
            <span />
          )}
          <Button
            variant={successMsg ? "secondary" : "default"}
            size="sm"
            disabled={submitting || !!successMsg}
            aria-busy={submitting}
            onClick={handleSubmit}
            // size="sm" is h-8, well under the 44px minimum comfortable touch
            // target, which made the save button easy to miss on a phone.
            className="text-xs rounded-xl px-4 min-h-11 min-w-[7.5rem]"
          >
            {primaryLabel}
          </Button>
        </DialogFooter>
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
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between px-0.5">
        <label className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          {label}
        </label>
        {/* This used to be a <button onClick={onSubmit}> rendering static hint
            copy. On the confirm field it silently saved the PIN when tapped; on
            the first field it was a dead control that looked clickable. */}
        <span className="text-[10px] font-semibold text-muted-foreground">
          {MIN_PIN_LEN}–{MAX_PIN_LEN} digits
        </span>
      </div>
      <div className="relative">
        <Input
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
          className="h-12 rounded-2xl border-foreground/10 bg-foreground/[0.03] pl-4 pr-11 font-mono tracking-[0.5em] text-lg text-foreground placeholder:tracking-normal placeholder:text-muted-foreground focus-visible:ring-primary focus-visible:border-primary/40"
        />
        <button
          type="button"
          onClick={onToggleShow}
          aria-label={show ? "Hide PIN" : "Show PIN"}
          className="absolute inset-y-0 right-1 my-1 flex size-10 items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-foreground/[0.06] active:scale-95 transition"
        >
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      <PinDots length={value.length} max={MAX_PIN_LEN} min={MIN_PIN_LEN} />
    </div>
  );
});

function PinDots({ length, max, min }: { length: number; max: number; min: number }) {
  return (
    <div className="flex items-center gap-1.5 px-1 pt-0.5">
      {Array.from({ length: max }).map((_, i) => {
        const filled = i < length;
        const reached = length >= min;
        return (
          <span
            key={i}
            className={`block h-1.5 flex-1 rounded-full transition-all ${
              filled ? (reached ? "bg-primary" : "bg-white/40") : "bg-foreground/[0.08]"
            } ${i < min ? "opacity-100" : "opacity-40"}`}
          />
        );
      })}
    </div>
  );
}
