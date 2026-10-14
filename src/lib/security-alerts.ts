import { supabase } from "./supabase";

export type SecurityAlertEvent =
  | "sign_in"
  | "sign_out"
  | "profile_pin_created"
  | "profile_pin_changed"
  | "profile_pin_removed"
  | "parental_pin_created"
  | "parental_pin_changed"
  | "parental_pin_removed";

export async function sendSecurityAlert(
  event: SecurityAlertEvent,
  profileId?: string,
): Promise<boolean> {
  try {
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (!session) throw new Error("No authenticated session for security alert.");

    const apiOrigin = import.meta.env.VITE_SECURITY_API_ORIGIN?.replace(/\/+$/, "") ?? "";
    const response = await fetch(`${apiOrigin}/api/security-alert`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ event, ...(profileId ? { profileId } : {}) }),
    });
    const result = (await response.json().catch(() => null)) as {
      sent?: boolean;
      reason?: string;
      error?: string;
    } | null;
    if (!response.ok) {
      throw new Error(result?.error ?? `Security alert failed (${response.status}).`);
    }
    if (result?.sent !== true) {
      if (result?.reason === "cooldown") {
        console.info(`Security alert "${event}" was skipped by its delivery cooldown.`);
        return false;
      }
      throw new Error("Security alert was not sent.");
    }
    return true;
  } catch (error) {
    console.error("Could not send security alert:", error);
    return false;
  }
}
