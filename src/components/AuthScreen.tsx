import { useId, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { authClient } from "../lib/auth-client";
import { triggerHaptic } from "../lib/haptics";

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
  const text = copy[mode];
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    const trimmedEmail = email.trim();
    if (mode === "signup" && !name.trim()) return setError("Enter your name.");
    if (!/^\S+@\S+\.\S+$/.test(trimmedEmail)) return setError("Enter a valid email address.");
    if (password.length < 8) return setError("Password must be at least 8 characters.");

    setBusy(true);
    triggerHaptic("light");
    try {
      const result =
        mode === "signup"
          ? await authClient.signUp.email({
              name: name.trim(),
              email: trimmedEmail,
              password,
            })
          : await authClient.signIn.email({ email: trimmedEmail, password });
      if (result.error) {
        triggerHaptic("heavy");
        setError(
          result.error.message ??
            (mode === "signup" ? "Could not create your account." : "Incorrect email or password."),
        );
        return;
      }
      triggerHaptic("medium");
      void navigate({ to: "/profiles" });
    } catch {
      setError("Something went wrong. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-dvh justify-center bg-[#13171f] text-white">
      <div className="flex w-full max-w-md flex-col px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(4.5rem,calc(env(safe-area-inset-top)+3rem))]">
        <header className="text-center">
          <p className="text-xs font-medium text-[#f5e50b]">Welcome To Streamplus</p>
          <h1 className="mt-2 text-lg font-semibold text-balance">{text.heading}</h1>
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
              label="Name"
              value={name}
              onChange={setName}
              autoComplete="name"
              placeholder="Your name"
            />
          )}
          <PillField
            label="Email"
            type="email"
            value={email}
            onChange={setEmail}
            autoComplete="email"
            inputMode="email"
            placeholder="you@example.com"
          />
          <PillField
            label="Password"
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={setPassword}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
            trailing={
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className="grid size-10 place-items-center rounded-full text-white/50 transition hover:text-white"
              >
                {showPassword ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
              </button>
            }
          />

          <p role="alert" aria-live="polite" className="min-h-5 text-sm text-[#ff4d55]">
            {error}
          </p>

          <button
            type="submit"
            disabled={busy}
            className="flex h-14 items-center justify-center gap-2 rounded-full bg-[#ff0a16] text-base font-semibold text-white transition active:scale-[0.98] disabled:opacity-70"
          >
            {busy && <Loader2 className="size-5 animate-spin" aria-hidden="true" />}
            {text.submit}
          </button>
        </form>

        <p className="mt-10 text-center text-sm text-white/90">
          {text.prompt}{" "}
          <Link to={text.switchTo} className="font-medium text-[#ff0a16] hover:underline">
            {text.switchLabel}
          </Link>
        </p>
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
  return (
    <div className="flex h-14 items-center gap-2 rounded-full bg-[#1e232d] pl-6 pr-2 focus-within:ring-2 focus-within:ring-[#ff0a16]/60">
      <div className="flex min-w-0 flex-1 flex-col">
        <label htmlFor={id} className="text-[10px] leading-tight text-white/50">
          {label}
        </label>
        <input
          id={id}
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="w-full appearance-none border-0 !bg-transparent p-0 text-[15px] shadow-none text-white outline-none placeholder:text-white/30"
          {...inputProps}
        />
      </div>
      {trailing}
    </div>
  );
}
