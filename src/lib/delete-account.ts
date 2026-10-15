import { supabase } from "./supabase";

export type DeleteAccountResult = { ok: true } | { ok: false; reason: string };

/** Clears everything this app keeps on the device for the account: profiles, PINs, caches. */
function clearDeviceData(): void {
  for (const storage of [window.localStorage, window.sessionStorage]) {
    try {
      const keys: string[] = [];
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index);
        if (key && (key.startsWith("streamplus:") || key.startsWith("sb-"))) keys.push(key);
      }
      keys.forEach((key) => storage.removeItem(key));
    } catch {
      /* storage can be unavailable (private mode); there is nothing to clear then */
    }
  }
}

/**
 * Permanently deletes the signed-in account.
 *
 * The password is checked first by signing in with it, the same way "Change password" does, so a
 * stolen unlocked phone can't be used to wipe an account. Only then is the server asked to
 * delete it, and the device is signed out and wiped afterwards.
 */
export async function deleteAccount(email: string, password: string): Promise<DeleteAccountResult> {
  try {
    const check = await supabase.auth.signInWithPassword({ email, password });
    if (check.error) return { ok: false, reason: "Your password is not correct." };

    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) return { ok: false, reason: "You need to be signed in to delete your account." };

    const apiOrigin = import.meta.env.VITE_SECURITY_API_ORIGIN?.replace(/\/+$/, "") ?? "";
    const response = await fetch(`${apiOrigin}/api/account`, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ confirm: "DELETE" }),
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      return {
        ok: false,
        reason: body?.error ?? "We couldn’t delete your account. Please try again.",
      };
    }

    // The auth user no longer exists, so this only drops the local session.
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    clearDeviceData();
    return { ok: true };
  } catch (error) {
    console.error("Account deletion failed", error);
    return { ok: false, reason: "We couldn’t reach the account service. Please try again." };
  }
}
