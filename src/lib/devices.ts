import { supabase } from "./supabase";

/**
 * Devices signed in to the account. Each browser or app makes a random id once and reports in
 * while it is open; the Devices page lists them and can remove one. A removed device notices on
 * its next check-in (its row is gone) and signs itself out.
 */

export type DeviceRow = {
  id: string;
  device_id: string;
  name: string;
  platform: string;
  watching: string | null;
  created_at: string;
  last_seen_at: string;
};

const DEVICE_ID_KEY = "streamplus:device-id";
const REGISTERED_KEY = "streamplus:device-registered";
export const HEARTBEAT_MS = 10 * 60 * 1000;
/** A device that reported in this recently counts as "active now". */
export const ACTIVE_WINDOW_MS = 15 * 60 * 1000;

function store(key: string, value?: string | null): string | null {
  try {
    if (value === undefined) return window.localStorage.getItem(key);
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the device just cannot be recognised between visits.
  }
  return null;
}

let memoryId: string | null = null;

export function getDeviceId(): string {
  const saved = store(DEVICE_ID_KEY);
  if (saved && saved.length >= 8) return saved;
  const created = memoryId ?? crypto.randomUUID();
  memoryId = created;
  store(DEVICE_ID_KEY, created);
  return created;
}

/** "Chrome on Windows", "Safari on iPhone", "STREAM+ app on Android"… */
export function describeDevice(ua = navigator.userAgent): { name: string; platform: string } {
  const platform = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
      ? "iPad"
      : /Android/.test(ua)
        ? /Mobile/.test(ua)
          ? "Android phone"
          : "Android tablet"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X|Macintosh/.test(ua)
            ? "Mac"
            : /CrOS/.test(ua)
              ? "Chromebook"
              : /Linux/.test(ua)
                ? "Linux"
                : "Unknown device";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /SamsungBrowser/.test(ua)
        ? "Samsung Internet"
        : /Firefox|FxiOS/.test(ua)
          ? "Firefox"
          : /Chrome|CriOS/.test(ua)
            ? "Chrome"
            : /Safari/.test(ua)
              ? "Safari"
              : "Browser";
  return { name: `${browser} on ${platform}`, platform };
}

export type HeartbeatResult = "ok" | "removed" | "skipped";

/**
 * Reports this device. Returns "removed" when the owner removed it from the Devices page (it was
 * registered before and its row is now gone); the caller then signs out.
 */
export async function reportDevice(watching?: string | null): Promise<HeartbeatResult> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const userId = session?.user.id;
  if (!userId) return "skipped";

  const deviceId = getDeviceId();
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("user_devices")
    .update({
      last_seen_at: now,
      ...(watching !== undefined ? { watching } : {}),
    })
    .eq("user_id", userId)
    .eq("device_id", deviceId)
    .select("id");
  if (error) throw new Error(error.message);
  if (data && data.length > 0) return "ok";

  // No row for this device: either it is new, or it was removed on purpose.
  if (store(REGISTERED_KEY) === userId) return "removed";
  const { name, platform } = describeDevice();
  const { error: insertError } = await supabase.from("user_devices").insert({
    user_id: userId,
    device_id: deviceId,
    name,
    platform,
    watching: watching ?? null,
    last_seen_at: now,
  });
  if (insertError) throw new Error(insertError.message);
  store(REGISTERED_KEY, userId);
  return "ok";
}

export function clearDeviceRegistration() {
  store(REGISTERED_KEY, null);
}

export async function listDevices(): Promise<DeviceRow[]> {
  const { data, error } = await supabase
    .from("user_devices")
    .select()
    .order("last_seen_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as DeviceRow[];
}

export async function removeDevice(id: string): Promise<void> {
  const { error } = await supabase.from("user_devices").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/** Ends every other session for real (their sign-in tokens stop working) and clears their rows. */
export async function signOutOtherDevices(): Promise<void> {
  const { error } = await supabase.auth.signOut({ scope: "others" });
  if (error) throw new Error(error.message);
  const deviceId = getDeviceId();
  const { error: deleteError } = await supabase
    .from("user_devices")
    .delete()
    .neq("device_id", deviceId);
  if (deleteError) throw new Error(deleteError.message);
}
