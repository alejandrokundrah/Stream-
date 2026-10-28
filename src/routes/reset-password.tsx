import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useTranslation } from "../lib/i18n";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Reset Password | STREAM+" },
      { name: "description", content: "Set a new password for your STREAM+ account." },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [checking, setChecking] = useState(true);
  const [hasRecoverySession, setHasRecoverySession] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState(false);

  useEffect(() => {
    let active = true;
    const checkSession = async () => {
      try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (active) setHasRecoverySession(Boolean(data.session));
      } catch (sessionError) {
        console.error("Could not validate password recovery session:", sessionError);
        if (active) setError(t("This password reset link is invalid or has expired."));
      } finally {
        if (active) setChecking(false);
      }
    };
    void checkSession();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active && session) setHasRecoverySession(true);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (password.length < 8) return setError(t("Password must be at least 8 characters."));
    if (password !== confirmPassword) return setError(t("The passwords do not match."));
    setBusy(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setUpdated(true);
    } catch (updateError) {
      console.error("Could not update password:", updateError);
      setError(
        updateError instanceof Error
          ? updateError.message
          : t("Could not update your password. Please try again."),
      );
    } finally {
      setBusy(false);
    }
  };

  if (checking) {
    return (
      <main className="grid min-h-dvh place-items-center bg-[#13171f] text-white">
        <Loader2 className="size-7 animate-spin" aria-label={t("Checking reset link")} />
      </main>
    );
  }

  return (
    <main className="flex min-h-dvh justify-center bg-[#13171f] text-white">
      <div className="flex w-full max-w-md flex-col px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(4.5rem,calc(env(safe-area-inset-top)+3rem))]">
        <header className="text-center">
          <h1 className="text-lg font-semibold">
            {updated ? t("Password updated") : t("Choose a new password")}
          </h1>
          <img
            src="/stream-logo.svg"
            alt="STREAM+"
            width={206}
            height={34}
            className="mx-auto mt-14 h-9 w-auto"
          />
        </header>

        {updated ? (
          <div className="mt-20 text-center">
            <p role="status" className="text-sm text-emerald-300">
              {t("Your password has been changed.")}
            </p>
            <button
              type="button"
              onClick={() => void navigate({ to: "/profiles", replace: true })}
              className="mt-6 h-14 w-full rounded-full bg-[#ff0a16] text-base font-semibold"
            >
              {t("Continue")}
            </button>
          </div>
        ) : hasRecoverySession ? (
          <form onSubmit={submit} noValidate className="mt-20 flex flex-col gap-4">
            <label className="flex h-14 flex-col justify-center rounded-full bg-[#1e232d] px-6">
              <span className="text-[10px] text-white/50">{t("New password")}</span>
              <input
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={t("At least 8 characters")}
                className="w-full border-0 bg-transparent p-0 text-[15px] text-white outline-none placeholder:text-white/30"
              />
            </label>
            <label className="flex h-14 flex-col justify-center rounded-full bg-[#1e232d] px-6">
              <span className="text-[10px] text-white/50">{t("Confirm password")}</span>
              <input
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder={t("Enter your new password again")}
                className="w-full border-0 bg-transparent p-0 text-[15px] text-white outline-none placeholder:text-white/30"
              />
            </label>
            <p role="alert" aria-live="polite" className="min-h-5 text-sm text-[#ff4d55]">
              {error}
            </p>
            <button
              type="submit"
              disabled={busy}
              className="flex h-14 items-center justify-center gap-2 rounded-full bg-[#ff0a16] text-base font-semibold disabled:opacity-70"
            >
              {busy && <Loader2 className="size-5 animate-spin" aria-hidden="true" />}
              {t("Update password")}
            </button>
          </form>
        ) : (
          <div className="mt-20 text-center">
            <p role="alert" className="text-sm text-[#ff4d55]">
              {error || t("This password reset link is invalid or has expired.")}
            </p>
            <Link to="/signin" className="mt-6 inline-block text-sm font-medium text-[#ff0a16]">
              {t("Return to sign in")}
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
