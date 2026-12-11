import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { triggerHaptic } from "../lib/haptics";
import { getAdultPinLockRemaining, setAdultPin, verifyAdultPin } from "../lib/library-supabase";
import { getProfilePinLockRemaining, setProfilePin, verifyProfilePin } from "../lib/profile-pin";
import { useTranslation } from "../lib/i18n";
import { useCinemaSkinAnywhere as useCinemaSkin } from "../lib/skin";

type ProfilePinSheetProps = {
  /** `create` asks for a new PIN twice; `verify` checks the existing one. */
  mode: "create" | "verify";
  /**
   * Which PIN this sheet works with:
   * - omitted: the device's parental PIN (Kids Mode and 18+ content)
   * - a profile id: that profile's own secret PIN
   * - `"pending"`: a new profile's PIN, handed to `onSuccess` because the profile does not exist yet
   */
  target?: string;
  title?: string;
  description?: string;
  onClose: () => void;
  onSuccess: (pin: string) => void;
};

const PIN_LENGTH = 4;

/** 4-digit PIN prompt used by the profile screens, for a profile's own PIN or the parental PIN. */
export function ProfilePinSheet({
  mode,
  target,
  title,
  description,
  onClose,
  onSuccess,
}: ProfilePinSheetProps) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const firstField = useRef<HTMLInputElement>(null);
  // Callers pass an inline function; a ref keeps the effect from re-running (and re-focusing) on
  // every render.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    triggerHaptic("light");
    const timer = window.setTimeout(() => firstField.current?.focus(), 50);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const submit = async () => {
    if (busyRef.current) return;
    setError("");
    if (pin.length !== PIN_LENGTH)
      return setError(t("Enter exactly {count} digits.", { count: PIN_LENGTH }));
    if (mode === "create" && pin !== confirm) return setError(t("The two PINs do not match."));
    const profileId = target && target !== "pending" ? target : null;
    busyRef.current = true;
    setBusy(true);
    try {
      const wait = profileId
        ? await getProfilePinLockRemaining(profileId)
        : getAdultPinLockRemaining();
      if (mode === "verify" && wait > 0) {
        setError(t("Too many attempts. Try again in 30 seconds."));
        return;
      }
      if (mode === "create") {
        if (profileId) {
          const result = await setProfilePin(profileId, pin);
          if (!result.ok) return setError(result.error);
        } else if (!target) {
          const result = await setAdultPin(pin);
          if (!result.ok) return setError(result.reason);
        }
      } else {
        const ok = profileId ? await verifyProfilePin(profileId, pin) : await verifyAdultPin(pin);
        if (!ok) {
          triggerHaptic("heavy");
          setPin("");
          const remaining = profileId
            ? await getProfilePinLockRemaining(profileId)
            : getAdultPinLockRemaining();
          return setError(
            remaining > 0
              ? t("Too many attempts. Try again in {seconds} seconds.", {
                  seconds: Math.ceil(remaining / 1000),
                })
              : t("That PIN is not correct."),
          );
        }
      }
      triggerHaptic("medium");
      onSuccess(pin);
    } catch (error) {
      console.error("Could not save or verify PIN:", error);
      const reason = error instanceof Error && error.message ? ` (${error.message.slice(0, 80)})` : "";
      setError(`${t("Could not save or verify the PIN. Please try again.")}${reason}`);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const heading = title
    ? t(title)
    : mode === "create"
      ? t("Create a 4-digit PIN")
      : t("Enter your PIN");
  const body = description
    ? t(description)
    : target
      ? mode === "create"
        ? t("Only this profile uses this PIN. A secure hash is saved to your account.")
        : t("Enter this profile's PIN to open it.")
      : mode === "create"
        ? t(
            "This PIN also protects Kids Mode and 18+ content. A secure hash is saved to your account.",
          )
        : t("Enter the parental PIN to open this profile.");

  return (
    <div
      className={`fixed inset-0 z-[70] flex items-end justify-center p-4 backdrop-blur-sm sm:items-center ${
        cinema ? "bg-black/75 backdrop-blur-md" : "bg-black/70"
      }`}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-pin-title"
        onClick={(event) => event.stopPropagation()}
        className={`w-full max-w-sm p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-foreground shadow-2xl ${
          cinema
            ? "force-dark rounded-[32px] bg-[#121212] p-6 text-white"
            : "rounded-[32px] bg-surface p-6 ring-1 ring-foreground/10"
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow">{target ? t("Profile PIN") : t("Parental controls")}</p>
            <h2
              id="profile-pin-title"
              className={`mt-1 font-display font-extrabold ${cinema ? "text-[24px]" : "text-2xl"}`}
            >
              {heading}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Close")}
            className={`flex shrink-0 items-center justify-center rounded-full transition active:scale-90 ${
              cinema
                ? "size-11 bg-white/[0.12] text-white"
                : "size-11 bg-foreground/[0.08] text-foreground/80"
            }`}
          >
            <X className="size-4" />
          </button>
        </div>
        <p
          className={`mt-2 leading-relaxed text-muted-foreground ${cinema ? "text-[14px]" : "text-sm"}`}
        >
          {body}
        </p>

        <input
          ref={firstField}
          inputMode="numeric"
          autoComplete="off"
          type="password"
          maxLength={PIN_LENGTH}
          value={pin}
          aria-label={t("PIN")}
          onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
          onKeyDown={(event) => {
            if (event.key === "Enter" && mode === "verify") void submit();
          }}
          placeholder="••••"
          className={`mt-5 h-14 w-full text-center text-2xl tracking-[0.5em] text-foreground outline-none ${
            cinema
              ? "h-[58px] rounded-full border border-transparent bg-white/[0.09] focus:border-white/60"
              : "h-16 rounded-full border-2 border-transparent bg-foreground/[0.06] focus:border-primary"
          }`}
        />
        {mode === "create" && (
          <input
            inputMode="numeric"
            autoComplete="off"
            type="password"
            maxLength={PIN_LENGTH}
            value={confirm}
            aria-label={t("Repeat PIN")}
            onChange={(event) => setConfirm(event.target.value.replace(/\D/g, ""))}
            onKeyDown={(event) => {
              if (event.key === "Enter") void submit();
            }}
            placeholder={t("Repeat PIN")}
            className={`mt-3 w-full text-center text-sm tracking-[0.35em] text-foreground outline-none ${
              cinema
                ? "h-[54px] rounded-full border border-transparent bg-white/[0.09] focus:border-white/60"
                : "h-14 rounded-full border-2 border-transparent bg-foreground/[0.06] focus:border-primary"
            }`}
          />
        )}
        {error && (
          <p role="alert" className="mt-3 text-xs font-semibold text-destructive">
            {error}
          </p>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => void submit()}
          className={`mt-5 w-full rounded-full font-bold transition active:scale-[0.98] disabled:opacity-50 ${
            cinema
              ? "min-h-[56px] bg-white text-[18px] text-black"
              : "min-h-14 bg-primary text-base text-primary-foreground shadow-md shadow-primary/30"
          }`}
        >
          {busy ? t("Checking…") : mode === "create" ? t("Save PIN") : t("Continue")}
        </button>
      </div>
    </div>
  );
}
