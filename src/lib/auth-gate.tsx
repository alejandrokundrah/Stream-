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
