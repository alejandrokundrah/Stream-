import { sha256 } from "./library";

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

function write(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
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

export function hasProfilePin(profileId: string): boolean {
  return Boolean(read(hashKey(profileId)));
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
  const hash = await hashPin(profileId, pin);
  if (!write(hashKey(profileId), hash))
    return { ok: false, error: "This device could not save the PIN." };
  remove(attemptsKey(profileId));
  remove(lockKey(profileId));
  return { ok: true };
}

export function getProfilePinLockRemaining(profileId: string): number {
  return Math.max(0, Number(read(lockKey(profileId)) ?? 0) - Date.now());
}

export async function verifyProfilePin(profileId: string, pin: string): Promise<boolean> {
  const stored = read(hashKey(profileId));
  if (!stored || getProfilePinLockRemaining(profileId) > 0) return false;
  if ((await hashPin(profileId, pin)) === stored) {
    remove(attemptsKey(profileId));
    return true;
  }
  const attempts = Number(read(attemptsKey(profileId)) ?? 0) + 1;
  if (attempts >= MAX_ATTEMPTS) {
    write(lockKey(profileId), String(Date.now() + LOCKOUT_MS));
    remove(attemptsKey(profileId));
  } else {
    write(attemptsKey(profileId), String(attempts));
  }
  return false;
}

export function removeProfilePin(profileId: string) {
  remove(hashKey(profileId));
  remove(attemptsKey(profileId));
  remove(lockKey(profileId));
}
