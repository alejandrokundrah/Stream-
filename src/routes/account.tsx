import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Check, CircleCheck, Eye, EyeOff, LockKeyhole, ShieldCheck, UserRound } from "lucide-react";
import { PageShell } from "../components/page";
import { authClient, type AuthSession } from "../lib/auth-client";
import { triggerHaptic } from "../lib/haptics";

export const Route = createFileRoute("/account")({
  head: () => ({
    meta: [
      { title: "Change Password | STREAM+" },
      { name: "description", content: "Manage your STREAM+ account password." },
    ],
  }),
  component: AccountPage,
});

function AccountPage() {
  const [session, setSession] = useState<AuthSession | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    void authClient
      .getSession()
      .then(({ data }) => active && setSession(data.session))
      .catch(() => active && setSession(null));
    const {
      data: { subscription },
    } = authClient.onAuthStateChange((_event, next) => {
      if (active) setSession(next);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  if (session === undefined) {
    return (
      <PageShell title="Change Password" width="max-w-xl">
        <div className="space-y-4 px-5 pt-4" aria-hidden="true">
          <div className="skeleton h-14 rounded-2xl" />
          <div className="skeleton h-14 rounded-2xl" />
          <div className="skeleton h-14 rounded-2xl" />
        </div>
      </PageShell>
    );
  }

  return session?.user.email ? <ChangePasswordScreen email={session.user.email} /> : <SignedOut />;
}

function SignedOut() {
  return (
    <PageShell title="Change Password" width="max-w-xl">
      <div className="flex flex-col items-center px-5 pt-16 text-center">
        <div className="flex size-20 items-center justify-center rounded-full bg-primary/10 text-primary">
          <LockKeyhole className="size-10" strokeWidth={1.5} />
        </div>
        <h2 className="mt-6 font-display text-2xl font-bold">Sign in to continue</h2>
        <p className="mt-2 max-w-xs text-sm text-muted-foreground">
          You need to be signed in to change your account password.
        </p>
        <Link
          to="/signin"
          className="mt-8 flex h-14 w-full max-w-xs items-center justify-center rounded-full bg-primary text-base font-semibold text-primary-foreground transition active:scale-[0.98]"
        >
          Sign in
        </Link>
      </div>
    </PageShell>
  );
}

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
      // Supabase has no "change password" call that checks the old one, so confirm it by signing in
      // with it first; a wrong current password stops here and nothing changes.
      const check = await authClient.signInWithPassword({ email, password: current });
      if (check.error) {
        triggerHaptic("heavy");
        setError("Your current password is not correct.");
        return;
      }
      const update = await authClient.updateUser({ password: next });
      if (update.error) {
        setError(update.error.message || "We couldn’t update your password. Please try again.");
        return;
      }
      if (signOutOthers) await authClient.signOut({ scope: "others" }).catch(() => undefined);
      triggerHaptic("medium");
      setCurrent("");
      setNext("");
      setConfirm("");
      setDone(true);
    } catch (caught) {
      console.error("Password change request failed", caught);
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
