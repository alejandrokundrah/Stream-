import { useEffect, useState, type ComponentType } from "react";
import { supabase } from "./supabase";
import { SignInRequiredSheet } from "../components/SignInRequiredSheet";

/** Fired when something tries to play without an account; <SignInRequiredHost /> shows the prompt. */
export const SIGN_IN_REQUIRED_EVENT = "streamplus:sign-in-required";

let signedIn: boolean | null = null;
let watching = false;

function watchAuth(): void {
  if (watching || typeof window === "undefined") return;
  watching = true;
  void supabase.auth.getSession().then(({ data }) => {
    signedIn = Boolean(data.session);
  });
  supabase.auth.onAuthStateChange((_event, session) => {
    signedIn = Boolean(session);
  });
}

/**
 * Synchronous check for click handlers (music must start inside the tap that asked for it).
 * Until the first session lookup finishes, playback is allowed rather than wrongly blocked.
 */
export function isSignedInNow(): boolean {
  watchAuth();
  return signedIn !== false;
}

export function requestSignIn(): void {
  window.dispatchEvent(new Event(SIGN_IN_REQUIRED_EVENT));
}

const RETURN_KEY = "streamplus:return-to";

/** Remembers the page to come back to after the visitor signs in. */
export function rememberReturnPath(): void {
  try {
    const path = window.location.pathname + window.location.search;
    if (!/^\/(signin|signup|reset-password|profiles)/.test(path)) {
      sessionStorage.setItem(RETURN_KEY, path);
    }
  } catch {
    // Storage can be unavailable (private mode); the visitor just lands on the profile screen.
  }
}

/**
 * The page remembered by {@link rememberReturnPath}, or null. Both the auth listener and the form
 * ask for it during one sign-in, so it is cleared a moment later instead of on the first read.
 */
export function takeReturnPath(): string | null {
  try {
    const path = sessionStorage.getItem(RETURN_KEY);
    if (path) window.setTimeout(() => sessionStorage.removeItem(RETURN_KEY), 3000);
    return path && path.startsWith("/") && !path.startsWith("//") ? path : null;
  } catch {
    return null;
  }
}

/** `null` while the session is still being looked up. */
export function useSignedIn(): boolean | null {
  const [state, setState] = useState<boolean | null>(signedIn);
  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active) setState(Boolean(data.session));
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setState(Boolean(session));
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);
  return state;
}

/** Wraps a player modal so signed-out visitors get the sign-in prompt instead of the player. */
export function requireSignIn<P extends { close: () => void }>(
  Player: ComponentType<P>,
): ComponentType<P> {
  function Gated(props: P) {
    const state = useSignedIn();
    if (state === null) return null;
    if (!state) return <SignInRequiredSheet onClose={props.close} />;
    return <Player {...props} />;
  }
  Gated.displayName = `RequireSignIn(${Player.displayName ?? Player.name ?? "Player"})`;
  return Gated;
}

/** Mounted once in the root layout; shows the prompt when music (or anything else) asks for it. */
export function SignInRequiredHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(SIGN_IN_REQUIRED_EVENT, show);
    return () => window.removeEventListener(SIGN_IN_REQUIRED_EVENT, show);
  }, []);
  return open ? <SignInRequiredSheet onClose={() => setOpen(false)} /> : null;
}
