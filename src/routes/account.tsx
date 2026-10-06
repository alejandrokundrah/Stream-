import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "../lib/auth-client";
import { usesDeviceLibrary } from "../lib/library";

export const Route = createFileRoute("/account")({ component: AccountPage });

function AccountPage() {
  return usesDeviceLibrary() ? <DeviceLibrary /> : <SignInForm />;
}

function DeviceLibrary() {
  return (
    <main className="grid min-h-screen place-items-center bg-background px-6 text-foreground">
      <div className="w-full max-w-md">
        <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">
          ← STREAM+
        </Link>
        <div className="mt-10 rounded-xl border border-border bg-surface p-7">
          <p className="eyebrow">Personal library</p>
          <h1 className="font-display mt-3 text-3xl font-extrabold">Saved on this device</h1>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">
            Your list is stored locally in this browser or app. Nothing is uploaded, and your saved
            titles remain available until you clear this device's site data.
          </p>
          <Link
            to="/watchlist"
            className="mt-6 inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Open my watchlist
          </Link>
        </div>
      </div>
    </main>
  );
}

function SignInForm() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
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
      navigate({ to: "/watchlist" });
    } catch (error) {
      console.error("[v0] Authentication request failed", error);
      setError("We couldn’t reach the account service. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-background px-6 text-foreground">
      <div className="w-full max-w-md">
        <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">
          ← STREAM+
        </Link>
        <div className="mt-10 rounded-xl border border-border bg-surface p-7">
          <p className="eyebrow">Personal library</p>
          <h1 className="font-display mt-3 text-3xl font-extrabold">
            {mode === "sign-in" ? "Welcome back" : "Create your account"}
          </h1>
          <form onSubmit={submit} className="mt-7 grid gap-4">
            {mode === "sign-up" && (
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Name"
                required
                className="h-11 rounded-md border border-border bg-background px-3 text-sm"
              />
            )}
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="Email"
              required
              className="h-11 rounded-md border border-border bg-background px-3 text-sm"
            />
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Password"
              required
              minLength={8}
              className="h-11 rounded-md border border-border bg-background px-3 text-sm"
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
            <button
              disabled={pending}
              className="h-11 rounded-md bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60"
            >
              {pending ? "Working…" : mode === "sign-in" ? "Sign in" : "Create account"}
            </button>
          </form>
          <button
            onClick={() => setMode(mode === "sign-in" ? "sign-up" : "sign-in")}
            className="mt-5 text-sm text-muted-foreground hover:text-foreground"
          >
            {mode === "sign-in"
              ? "Need an account? Create one"
              : "Already have an account? Sign in"}
          </button>
        </div>
      </div>
    </main>
  );
}
