import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { LockKeyhole, TriangleAlert, UserRound } from "lucide-react";
import { PageShell } from "../components/page";
import { PasswordField } from "../components/PasswordField";
import { authClient, type AuthSession } from "../lib/auth-client";
import { deleteAccount } from "../lib/delete-account";
import { triggerHaptic } from "../lib/haptics";

import { useTranslation } from "../lib/i18n";
export const Route = createFileRoute("/delete-account")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Delete Account | STREAM+" },
      { name: "description", content: "Permanently delete your STREAM+ account." },
    ],
  }),
  component: DeleteAccountPage,
});

const TITLE = "Delete Account";

const LOSSES = [
  "All of your profiles, including Kids profiles",
  "My List and viewing history for every profile",
  "Settings, PINs and your signed-in devices",
];

function DeleteAccountPage() {
  const { t } = useTranslation();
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
      <PageShell title={TITLE} width="max-w-xl" cinemaSettings>
        <div className="space-y-4 px-5 pt-4" aria-hidden="true">
          <div className="skeleton h-32 rounded-3xl" />
          <div className="skeleton h-14 rounded-2xl" />
          <div className="skeleton h-14 rounded-2xl" />
        </div>
      </PageShell>
    );
  }

  if (!session?.user.email) {
    return (
      <PageShell title={TITLE} width="max-w-xl" cinemaSettings>
        <div className="flex flex-col items-center px-5 pt-16 text-center">
          <div className="flex size-20 items-center justify-center rounded-full bg-primary/10 text-primary">
            <LockKeyhole className="size-10" strokeWidth={1.5} />
          </div>
          <h2 className="mt-6 font-display text-2xl font-bold">{t("Sign in to continue")}</h2>
          <p className="mt-2 max-w-xs text-sm text-muted-foreground">
            {t("You need to be signed in to delete your account.")}
          </p>
          <Link
            to="/signin"
            className="mt-8 flex h-14 w-full max-w-xs items-center justify-center rounded-full bg-primary text-base font-semibold text-primary-foreground transition active:scale-[0.98]"
          >
            {t("Sign in")}
          </Link>
        </div>
      </PageShell>
    );
  }

  return <DeleteAccountScreen email={session.user.email} />;
}

function DeleteAccountScreen({ email }: { email: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const canSubmit = Boolean(password) && confirmation.trim().toUpperCase() === "DELETE";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit || pending) return;
    setPending(true);
    setError("");
    const result = await deleteAccount(email, password);
    if (!result.ok) {
      triggerHaptic("heavy");
      setError(result.reason);
      setPending(false);
      return;
    }
    triggerHaptic("medium");
    void navigate({ to: "/signin", replace: true });
  }

  return (
    <PageShell title={TITLE} width="max-w-xl" cinemaSettings>
      <form onSubmit={submit} className="space-y-6 px-5 pt-4">
        <div className="card-soft flex items-center gap-4 rounded-3xl p-4">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <UserRound className="size-6" strokeWidth={1.7} />
          </div>
          <div className="min-w-0">
            <p className="eyebrow">{t("Signed in as")}</p>
            <p className="mt-1 truncate text-[15px] font-semibold">{email}</p>
          </div>
        </div>

        <div className="rounded-3xl border border-destructive/40 bg-destructive/10 p-5">
          <div className="flex items-center gap-3">
            <TriangleAlert className="size-6 shrink-0 text-destructive" strokeWidth={1.8} />
            <h2 className="font-display text-lg font-bold">{t("This can’t be undone")}</h2>
          </div>
          <p className="mt-3 text-sm text-foreground/80">
            {t("Deleting your account permanently removes:")}
          </p>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-foreground/80">
            {LOSSES.map((loss) => (
              <li key={loss}>{loss}</li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-foreground/80">
            {t(
              "You can create a new account with the same email later, but none of this comes back.",
            )}
          </p>
        </div>

        <PasswordField
          label={t("Your password")}
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          placeholder={t("Enter your password")}
        />

        <label className="block">
          <span className="mb-2 block text-sm font-semibold text-foreground">
            {t("Type DELETE to confirm")}
          </span>
          <input
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder={t("DELETE")}
            className="h-14 w-full rounded-2xl border border-foreground/15 bg-surface px-4 text-base outline-none transition placeholder:text-muted-foreground focus:border-destructive"
          />
        </label>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <div className="space-y-3 pb-4">
          <button
            type="submit"
            disabled={pending || !canSubmit}
            className="flex h-14 w-full items-center justify-center rounded-full bg-destructive text-base font-semibold text-white transition active:scale-[0.98] disabled:opacity-40"
          >
            {pending ? "Deleting…" : "Permanently delete account"}
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("light");
              void navigate({ to: "/profile" });
            }}
            className="flex h-14 w-full items-center justify-center rounded-full border border-foreground/15 text-base font-semibold transition active:scale-[0.98]"
          >
            {t("Keep my account")}
          </button>
        </div>
      </form>
    </PageShell>
  );
}
