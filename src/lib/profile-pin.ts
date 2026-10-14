import { sha256 } from "./library";
import {
  getProfilePin as getProfilePinDb,
  incrementProfilePinAttempts,
  resetProfilePinAttempts,
  setProfilePin as setProfilePinDb,
  removeProfilePin as removeProfilePinDb,
} from "./supabase-repository";
import { sendSecurityAlert } from "./security-alerts";

export const PROFILE_PIN_LENGTH = 4;
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 30_000;

const hashKey = (profileId: string) => `streamplus:profile-pin:${profileId}:hash`;
const attemptsKey = (profileId: string) => `streamplus:profile-pin:${profileId}:attempts`;
const lockKey = (profileId: string) => `streamplus:profile-pin:${profileId}:locked-until`;

function read(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function remove(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* storage unavailable */
  }
}

/** Salting with the profile id keeps two profiles with the same PIN from sharing a hash. */
const hashPin = (profileId: string, pin: string) => sha256(`${profileId}:${pin}`);

export async function hasProfilePin(profileId: string): Promise<boolean> {
  const stored = await getProfilePinDb(profileId);
  if (stored) return true;

  // Upgrade PIN hashes saved by older app versions from local storage to the account.
  const legacyHash = read(hashKey(profileId));
  if (!legacyHash) return false;
  await setProfilePinDb(profileId, legacyHash);
  return true;
}

export function isValidProfilePin(pin: string): boolean {
  return new RegExp(`^\\d{${PROFILE_PIN_LENGTH}}$`).test(pin);
}

export async function setProfilePin(
  profileId: string,
  pin: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isValidProfilePin(pin))
    return { ok: false, error: `PIN must be ${PROFILE_PIN_LENGTH} digits.` };
  const existing = await getProfilePinDb(profileId);
  const legacyHash = existing ? null : read(hashKey(profileId));
  const wasSet = Boolean(existing || legacyHash);
  const hash = await hashPin(profileId, pin);
  await setProfilePinDb(profileId, hash);
  remove(hashKey(profileId));
  remove(attemptsKey(profileId));
  remove(lockKey(profileId));
  void sendSecurityAlert(wasSet ? "profile_pin_changed" : "profile_pin_created", profileId);
  return { ok: true };
}

export async function getProfilePinLockRemaining(profileId: string): Promise<number> {
  const stored = await getProfilePinDb(profileId);
  if (stored?.locked_until) {
    return Math.max(0, new Date(stored.locked_until).getTime() - Date.now());
  }
  return Math.max(0, Number(read(lockKey(profileId)) ?? 0) - Date.now());
}

export async function verifyProfilePin(profileId: string, pin: string): Promise<boolean> {
  try {
    const stored = await getProfilePinDb(profileId);
    if (!stored || (await getProfilePinLockRemaining(profileId)) > 0) return false;
    if ((await hashPin(profileId, pin)) === stored.pin_hash) {
      await resetProfilePinAttempts(profileId);
      remove(attemptsKey(profileId));
      remove(lockKey(profileId));
      return true;
    }

    const attempts = await incrementProfilePinAttempts(profileId);
    if (attempts.attempts >= MAX_ATTEMPTS) {
      writeLegacyLock(profileId);
    }
    return false;
  } catch (error) {
    console.error("Could not verify profile PIN:", error);
    throw error;
  }
}

function writeLegacyLock(profileId: string) {
  try {
    window.localStorage.setItem(lockKey(profileId), String(Date.now() + LOCKOUT_MS));
  } catch {
    // The server-side lockout is authoritative when device storage is unavailable.
  }
}

export async function removeProfilePin(profileId: string): Promise<void> {
  const hadPin = await hasProfilePin(profileId);
  await removeProfilePinDb(profileId);
  remove(hashKey(profileId));
  remove(attemptsKey(profileId));
  remove(lockKey(profileId));
  if (hadPin) void sendSecurityAlert("profile_pin_removed", profileId);
}
