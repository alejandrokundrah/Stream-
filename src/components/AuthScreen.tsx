import { useEffect, useId, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { authClient } from "../lib/auth-client";
import { triggerHaptic } from "../lib/haptics";
import { sendSecurityAlert } from "../lib/security-alerts";
import { takeReturnPath } from "../lib/auth-gate";
import { supabase } from "../lib/supabase";
import { useTranslation } from "../lib/i18n";

type AuthMode = "signin" | "signup";

const copy = {
  signin: {
    heading: "Let's Sign You In!",
    submit: "Sign in",
    prompt: "Don't have an account?",
    switchLabel: "Create one",
    switchTo: "/signup",
  },
  signup: {
    heading: "Let's Create Your Account!",
    submit: "Create account",
    prompt: "Already have an account?",
    switchLabel: "Sign in",
    switchTo: "/signin",
  },
} as const;

export function AuthScreen({ mode }: { mode: AuthMode }) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const text = copy[mode];
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [forgotPassword, setForgotPassword] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);

  useEffect(() => {
    let active = true;
    const redirectIfSignedIn = (session: { user: { id: string } } | null) => {
      if (!active || !session) return;
      const back = mode === "signin" ? takeReturnPath() : null;
      void navigate(back ? { to: back, replace: true } : { to: "/profiles", replace: true });
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      redirectIfSignedIn(session);
    });

    void supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (!active) return;
        setAuthChecked(true);
        redirectIfSignedIn(session);
      })
      .catch((err: unknown) => {
        console.error("Could not check authentication status:", err);
        if (active) {
          setAuthChecked(true);
          setError(t("Could not verify your sign-in status. Please try again."));
        }
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [navigate, mode, t]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    setMessage("");
    const trimmedEmail = email.trim();
    if (mode === "signup" && !name.trim()) return setError(t("Enter your name."));
    if (!/^\S+@\S+\.\S+$/.test(trimmedEmail)) return setError(t("Enter a valid email address."));
    if (forgotPassword) {
      setBusy(true);
      try {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (resetError) {
          setError(resetError.message || "Could not send the password reset email.");
          return;
        }
        setMessage(t("If an account exists for that email, a password reset link has been sent."));
      } catch (err) {
        console.error("Password recovery error:", err);
        setError(t("Could not send the password reset email. Please try again."));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (password.length < 8) return setError(t("Password must be at least 8 characters."));

    setBusy(true);
    triggerHaptic("light");
    try {
      const result =
        mode === "signup"
          ? await authClient.signUp({
              email: trimmedEmail,
              password,
              options: {
                data: {
                  name: name.trim(),
                },
              },
            })
          : await authClient.signInWithPassword({ email: trimmedEmail, password });
      if (result.error) {
        triggerHaptic("heavy");
        setError(
          result.error.message ??
            (mode === "signup" ? "Could not create your account." : "Incorrect email or password."),
        );
        return;
      }
      if (mode === "signin") void sendSecurityAlert("sign_in");
      triggerHaptic("medium");
      const back = mode === "signin" ? takeReturnPath() : null;
      void navigate(back ? { to: back } : { to: "/profiles" });
    } catch (err) {
      console.error("Auth error:", err);
      const message = err instanceof Error ? err.message : "Unknown error";
      setError(t("Something went wrong: {message}", { message }));
    } finally {
      setBusy(false);
    }
  };

  if (!authChecked) {
    return (
      <main className="grid min-h-dvh place-items-center bg-[#13171f] text-white">
        <Loader2 className="size-7 animate-spin" aria-label={t("Checking sign-in status")} />
      </main>
    );
  }

  return (
    <main className="flex min-h-dvh justify-center bg-[#13171f] text-white">
      <div className="flex w-full max-w-md flex-col px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(4.5rem,calc(env(safe-area-inset-top)+3rem))]">
        <header className="text-center">
          <p className="text-xs font-medium text-white">{t("Welcome To Streamplus")}</p>
          <h1 className="mt-2 text-lg font-semibold text-balance">
            {forgotPassword ? t("Reset your password") : t(text.heading)}
          </h1>
          <img
            src="/stream-logo.svg"
            alt="STREAM+"
            width={206}
            height={34}
            className="mx-auto mt-14 h-9 w-auto"
          />
        </header>

        <form onSubmit={submit} noValidate className="mt-24 flex flex-col gap-4">
          {mode === "signup" && (
            <PillField
              label={t("Name")}
              value={name}
              onChange={setName}
              autoComplete="name"
              placeholder={t("Your name")}
            />
          )}
          <PillField
            label={t("Email")}
            type="email"
            value={email}
            onChange={setEmail}
            autoComplete="email"
            inputMode="email"
            placeholder={t("you@example.com")}
          />
          {!forgotPassword && (
            <PillField
              label={t("Password")}
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={setPassword}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              placeholder={mode === "signup" ? t("At least 8 characters") : t("Your password")}
              trailing={
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? t("Hide password") : t("Show password")}
                  aria-pressed={showPassword}
                  className="grid size-10 place-items-center rounded-full text-white/50 transition hover:text-white"
                >
                  {showPassword ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
                </button>
              }
            />
          )}

          <p role="alert" aria-live="polite" className="min-h-5 text-sm text-[#ff4d55]">
            {t(error)}
          </p>
          {message && (
            <p role="status" className="text-sm text-emerald-300">
              {t(message)}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex h-14 items-center justify-center gap-2 rounded-full bg-[#ff0a16] text-base font-semibold text-white transition active:scale-[0.98] disabled:opacity-70"
          >
            {busy && <Loader2 className="size-5 animate-spin" aria-hidden="true" />}
            {busy ? t("Please wait…") : forgotPassword ? t("Send reset link") : t(text.submit)}
          </button>
        </form>

        {mode === "signin" && (
          <button
            type="button"
            onClick={() => {
              setForgotPassword((value) => !value);
              setError("");
              setMessage("");
            }}
            className="mt-5 self-center text-sm font-medium text-white/70 hover:text-white"
          >
            {forgotPassword ? t("Back to sign in") : t("Forgot password?")}
          </button>
        )}

        {!forgotPassword && (
          <p className="mt-10 text-center text-sm text-white/90">
            {t(text.prompt)}{" "}
            <Link to={text.switchTo} className="font-medium text-[#ff0a16] hover:underline">
              {t(text.switchLabel)}
            </Link>
          </p>
        )}
      </div>
    </main>
  );
}

function PillField({
  label,
  value,
  onChange,
  trailing,
  type = "text",
  ...inputProps
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  trailing?: React.ReactNode;
  type?: string;
  autoComplete?: string;
  inputMode?: "email" | "text";
  placeholder?: string;
}) {
  const id = useId();
  const { t } = useTranslation();
  return (
    <div className="flex h-14 items-center gap-2 rounded-full bg-[#1e232d] pl-6 pr-2 focus-within:ring-2 focus-within:ring-[#ff0a16]/60">
      <div className="flex min-w-0 flex-1 flex-col">
        <label htmlFor={id} className="text-[10px] leading-tight text-white/50">
          {t(label)}
        </label>
        <input
          id={id}
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="w-full appearance-none border-0 !bg-transparent p-0 text-[15px] shadow-none text-white outline-none placeholder:text-white/30"
          {...inputProps}
          placeholder={inputProps.placeholder ? t(inputProps.placeholder) : undefined}
        />
      </div>
      {trailing}
    </div>
  );
}
