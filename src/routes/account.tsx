import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent, type ReactNode } from "react";
import { Check, CircleCheck, Eye, EyeOff, LockKeyhole, ShieldCheck, UserRound } from "lucide-react";
import { PageShell } from "../components/page";
import { authClient } from "../lib/auth-client";
import { triggerHaptic } from "../lib/haptics";

export const Route = createFileRoute("/account")({
  head: () => ({
    meta: [
      { title: "Account | STREAM+" },
      { name: "description", content: "Manage your STREAM+ account password." },
    ],
  }),
  component: AccountPage,
});

function AccountPage() {
  const session = authClient.useSession();

  if (session.isPending) {
    return (
      <PageShell title="Account" width="max-w-xl">
        <div className="space-y-4 px-5 pt-4" aria-hidden="true">
          <div className="skeleton h-14 rounded-2xl" />
          <div className="skeleton h-14 rounded-2xl" />
          <div className="skeleton h-14 rounded-2xl" />
        </div>
      </PageShell>
    );
  }

  return session.data ? <ChangePasswordScreen email={session.data.user.email} /> : <SignInScreen />;
}

/* ── Shared building blocks ───────────────────────────────────────────────── */

function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  invalid = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  placeholder?: string;
  invalid?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-semibold text-foreground">{label}</span>
      <span
        className={`flex h-14 items-center gap-3 rounded-2xl border bg-surface px-4 transition focus-within:border-primary ${
          invalid ? "border-destructive" : "border-foreground/15"
        }`}
      >
        <LockKeyhole className="size-5 shrink-0 text-foreground/60" strokeWidth={1.7} />
        <input
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          placeholder={placeholder}
          required
          className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
        <button
          type="button"
          onClick={() => {
            triggerHaptic("selection");
            setVisible((current) => !current);
          }}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="flex size-9 items-center justify-center rounded-full text-foreground/60 transition hover:text-foreground active:scale-90"
        >
          {visible ? (
            <EyeOff className="size-5" strokeWidth={1.7} />
          ) : (
            <Eye className="size-5" strokeWidth={1.7} />
          )}
        </button>
      </span>
    </label>
  );
}

function TextField({
  label,
  type = "text",
  value,
  onChange,
  autoComplete,
  placeholder,
  minLength,
}: {
  label: string;
  type?: "text" | "email";
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  placeholder?: string;
  minLength?: number;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-semibold text-foreground">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete={autoComplete}
        placeholder={placeholder}
        minLength={minLength}
        required
        className="h-14 w-full rounded-2xl border border-foreground/15 bg-surface px-4 text-base outline-none transition placeholder:text-muted-foreground focus:border-primary"
      />
    </label>
  );
}

function SubmitButton({ pending, children }: { pending: boolean; children: ReactNode }) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="flex h-14 w-full items-center justify-center rounded-full bg-primary text-base font-semibold text-primary-foreground transition active:scale-[0.98] disabled:opacity-50"
    >
      {pending ? "Working…" : children}
    </button>
  );
}

/* ── Change password ──────────────────────────────────────────────────────── */

const RULES = [
  { label: "At least 8 characters", test: (value: string) => value.length >= 8 },
  {
    label: "Upper and lower case letters",
    test: (value: string) => /[a-z]/.test(value) && /[A-Z]/.test(value),
  },
  { label: "A number or symbol", test: (value: string) => /[\d\W_]/.test(value) },
];

const STRENGTH = [
  { label: "Too short", bar: "bg-foreground/15", text: "text-muted-foreground" },
  { label: "Weak", bar: "bg-destructive", text: "text-destructive" },
  { label: "Fair", bar: "bg-amber-400", text: "text-amber-400" },
  { label: "Strong", bar: "bg-emerald-400", text: "text-emerald-400" },
];

function strengthOf(password: string) {
  if (password.length < 8) return password ? 1 : 0;
  const passed = RULES.filter((rule) => rule.test(password)).length;
  return Math.min(3, passed + (password.length >= 12 ? 1 : 0));
}

function ChangePasswordScreen({ email }: { email: string }) {
  const navigate = useNavigate();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [signOutOthers, setSignOutOthers] = useState(true);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  const strength = strengthOf(next);
  const meter = STRENGTH[strength]!;
  const rulesMet = RULES.every((rule) => rule.test(next));
  const mismatch = confirm.length > 0 && confirm !== next;
  const sameAsCurrent = next.length > 0 && next === current;
  const canSubmit = Boolean(current) && rulesMet && !mismatch && !sameAsCurrent && Boolean(confirm);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setPending(true);
    setError("");
    try {
      const result = await authClient.changePassword({
        currentPassword: current,
        newPassword: next,
        revokeOtherSessions: signOutOthers,
      });
      if (result.error) {
        setError("We couldn’t update your password. Check your current password and try again.");
        return;
      }
      triggerHaptic("medium");
      setCurrent("");
      setNext("");
      setConfirm("");
      setDone(true);
    } catch (caught) {
      console.error("[v0] Password change request failed", caught);
      setError("We couldn’t reach the account service. Please try again.");
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <PageShell title="Change Password" width="max-w-xl">
        <div className="flex flex-col items-center px-5 pt-16 text-center">
          <div className="flex size-20 items-center justify-center rounded-full bg-emerald-400/10 text-emerald-400">
            <CircleCheck className="size-10" strokeWidth={1.6} />
          </div>
          <h2 className="mt-6 font-display text-2xl font-bold">Password updated</h2>
          <p className="mt-2 max-w-xs text-sm text-muted-foreground">
            Use your new password the next time you sign in on any device.
          </p>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("light");
              void navigate({ to: "/profile" });
            }}
            className="mt-8 flex h-14 w-full max-w-xs items-center justify-center rounded-full bg-primary text-base font-semibold text-primary-foreground transition active:scale-[0.98]"
          >
            Back to settings
          </button>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell title="Change Password" width="max-w-xl">
      <form onSubmit={submit} className="space-y-6 px-5 pt-4">
        <div className="card-soft flex items-center gap-4 rounded-3xl p-4">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <UserRound className="size-6" strokeWidth={1.7} />
          </div>
          <div className="min-w-0">
            <p className="eyebrow">Signed in as</p>
            <p className="mt-1 truncate text-[15px] font-semibold">{email}</p>
          </div>
        </div>

        <PasswordField
          label="Current password"
          value={current}
          onChange={setCurrent}
          autoComplete="current-password"
          placeholder="Enter current password"
        />

        <div className="space-y-3">
          <PasswordField
            label="New password"
            value={next}
            onChange={setNext}
            autoComplete="new-password"
            placeholder="Create a new password"
            invalid={sameAsCurrent}
          />
          {sameAsCurrent && (
            <p className="text-xs text-destructive">
              Your new password must be different from the current one.
            </p>
          )}
          <div aria-live="polite">
            <div className="flex gap-1.5" aria-hidden="true">
              {[1, 2, 3].map((step) => (
                <span
                  key={step}
                  className={`h-1.5 flex-1 rounded-full transition-colors ${step <= strength ? meter.bar : "bg-foreground/10"}`}
                />
              ))}
            </div>
            <p className={`mt-2 text-xs font-semibold ${meter.text}`}>
              {next ? `Password strength: ${meter.label}` : "Choose a strong password"}
            </p>
          </div>
          <ul className="card-soft space-y-2.5 rounded-2xl p-4">
            {RULES.map((rule) => {
              const met = rule.test(next);
              return (
                <li
                  key={rule.label}
                  className={`flex items-center gap-3 text-sm transition-colors ${met ? "text-foreground" : "text-muted-foreground"}`}
                >
                  <span
                    className={`flex size-5 shrink-0 items-center justify-center rounded-full transition-colors ${met ? "bg-emerald-400 text-black" : "border border-foreground/25"}`}
                  >
                    {met && <Check className="size-3.5" strokeWidth={3} />}
                  </span>
                  {rule.label}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="space-y-2">
          <PasswordField
            label="Confirm new password"
            value={confirm}
            onChange={setConfirm}
            autoComplete="new-password"
            placeholder="Repeat new password"
            invalid={mismatch}
          />
          {mismatch && <p className="text-xs text-destructive">The passwords don’t match.</p>}
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={signOutOthers}
          onClick={() => {
            triggerHaptic("selection");
            setSignOutOthers((value) => !value);
          }}
          className="card-soft flex min-h-16 w-full items-center gap-4 rounded-2xl px-4 py-3 text-left transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <ShieldCheck className="size-6 shrink-0 text-foreground" strokeWidth={1.7} />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold">Sign out other devices</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              Anyone using your old password is signed out.
            </span>
          </span>
          <span
            className={`relative h-6 w-11 shrink-0 rounded-full p-1 transition ${signOutOthers ? "bg-primary" : "bg-foreground/15"}`}
          >
            <span
              className={`block size-4 rounded-full bg-white shadow transition ${signOutOthers ? "translate-x-5" : "translate-x-0"}`}
            />
          </span>
        </button>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <div className="pb-4">
          <button
            type="submit"
            disabled={pending || !canSubmit}
            className="flex h-14 w-full items-center justify-center rounded-full bg-primary text-base font-semibold text-primary-foreground transition active:scale-[0.98] disabled:opacity-40"
          >
            {pending ? "Updating…" : "Update password"}
          </button>
        </div>
      </form>
    </PageShell>
  );
}

/* ── Signed-out: sign in / create account ─────────────────────────────────── */

function SignInScreen() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const result =
        mode === "sign-in"
          ? await authClient.signIn.email({ email, password })
          : await authClient.signUp.email({ email, password, name });
      if (result.error) {
        setError("We couldn’t authenticate you. Check your details and try again.");
        return;
      }
      void navigate({ to: "/watchlist" });
    } catch (caught) {
      console.error("[v0] Authentication request failed", caught);
      setError("We couldn’t reach the account service. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <PageShell title={mode === "sign-in" ? "Sign In" : "Create Account"} width="max-w-xl">
      <div className="px-5 pt-4">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="flex size-16 items-center justify-center rounded-full bg-primary/10 text-primary">
            <LockKeyhole className="size-8" strokeWidth={1.6} />
          </div>
          <h2 className="mt-4 font-display text-2xl font-bold">
            {mode === "sign-in" ? "Welcome back" : "Create your account"}
          </h2>
          <p className="mt-2 max-w-xs text-sm text-muted-foreground">
            Sign in to sync your list across devices and manage your password.
          </p>
        </div>

        <form onSubmit={submit} className="space-y-5">
          {mode === "sign-up" && (
            <TextField
              label="Name"
              value={name}
              onChange={setName}
              autoComplete="name"
              placeholder="Your name"
            />
          )}
          <TextField
            label="Email"
            type="email"
            value={email}
            onChange={setEmail}
            autoComplete="email"
            placeholder="you@example.com"
          />
          <PasswordField
            label="Password"
            value={password}
            onChange={setPassword}
            autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
            placeholder={mode === "sign-in" ? "Enter your password" : "At least 8 characters"}
          />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <SubmitButton pending={pending}>
            {mode === "sign-in" ? "Sign in" : "Create account"}
          </SubmitButton>
        </form>

        <button
          type="button"
          onClick={() => {
            triggerHaptic("light");
            setError("");
            setMode(mode === "sign-in" ? "sign-up" : "sign-in");
          }}
          className="mt-5 flex min-h-11 w-full items-center justify-center text-sm font-semibold text-muted-foreground hover:text-foreground"
        >
          {mode === "sign-in" ? "Need an account? Create one" : "Already have an account? Sign in"}
        </button>

        <div className="card-soft mt-6 rounded-3xl p-5">
          <p className="eyebrow">Personal library</p>
          <h3 className="mt-2 font-display text-lg font-bold">Saved on this device</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Without an account, your list stays in this browser or app and remains until you clear
            this device’s site data.
          </p>
          <Link
            to="/watchlist"
            onClick={() => triggerHaptic("light")}
            className="mt-4 inline-flex min-h-11 items-center rounded-full bg-foreground/[0.08] px-5 text-sm font-semibold transition active:scale-95"
          >
            Open my watchlist
          </Link>
        </div>
      </div>
    </PageShell>
  );
}
