import { supabase } from "./supabase";
import {
  ADDONS_EVENT,
  CHANGED_KEY,
  applySyncedAddons,
  refreshAddons,
  getAddons,
  readRemovedAddons,
  writeRemovedAddons,
  type Addon,
} from "./addons";

/**
 * Keeps the viewer's add-ons on their account, so signing in on another device brings them along.
 * The device and the account are merged (nothing is lost): an add-on exists if either side has it,
 * the newest change to it wins, and removals are remembered so they stick on every device.
 */
type Row = {
  addons: SyncedAddon[];
  removed: Record<string, number>;
  updated_at_ms: number;
};

/** Only what is needed to bring an add-on back; its manifest is read again after a sync. */
type SyncedAddon = Pick<Addon, "id" | "name" | "base"> &
  Partial<Pick<Addon, "enabled" | "primary" | "updatedAt">>;

const OWNER_KEY = "streamplus:addons-owner";
let running: Promise<void> | null = null;
/** True while the account list is being written into the device, which must not start a sync. */
let applying = false;
let last = 0;
const MIN_GAP_MS = 20_000;

const slim = (a: Addon): SyncedAddon => ({
  id: a.id,
  name: a.name,
  base: a.base,
  // Always written, so "on" on one device really turns it on on the others.
  enabled: a.enabled !== false,
  ...(a.primary ? { primary: true } : {}),
  ...(a.updatedAt ? { updatedAt: a.updatedAt } : {}),
});

export function mergeAddons(
  local: Addon[],
  localRemoved: Record<string, number>,
  remote: Row | null,
  localChangedAt: number,
) {
  const removed: Record<string, number> = { ...(remote?.removed ?? {}) };
  for (const [base, at] of Object.entries(localRemoved)) {
    removed[base] = Math.max(removed[base] ?? 0, at);
  }
  const byBase = new Map<string, Addon>();
  const horizon = Date.now();
  const on = (a: Addon) => a.enabled !== false;
  // `fromLocal`: this device's copy. A copy stamped far in the future (a wrong device clock)
  // counts as oldest, and on a tie this device's own choice stands.
  const consider = (raw: Addon, fromLocal: boolean) => {
    const stamp = raw.updatedAt ?? 0;
    const at = stamp > horizon + 60_000 ? 0 : Math.min(stamp, horizon);
    const candidate = { ...raw, updatedAt: at, enabled: on(raw) };
    const current = byBase.get(candidate.base);
    if (!current) {
      byBase.set(candidate.base, candidate);
    } else if (at > (current.updatedAt ?? 0) || (fromLocal && at === (current.updatedAt ?? 0))) {
      // Newer wins the on/off choice; manifest data is kept from whichever side has it.
      byBase.set(candidate.base, { ...current, ...candidate });
    } else {
      // Not newer, but it may carry manifest data (catalogs) the account's slim copy lacks.
      byBase.set(candidate.base, { ...candidate, ...current });
    }
  };
  const remoteList = (remote?.addons ?? []) as Addon[];
  // Order follows whichever side was changed most recently.
  const remoteNewer = (remote?.updated_at_ms ?? 0) > localChangedAt;
  const ordered = remoteNewer ? [...remoteList, ...local] : [...local, ...remoteList];
  for (const addon of remoteNewer ? remoteList : local) consider(addon, !remoteNewer);
  for (const addon of remoteNewer ? local : remoteList) consider(addon, remoteNewer);
  const order = [...new Set(ordered.map((a) => a.base))];
  const merged = order
    .map((base) => byBase.get(base))
    .filter((a): a is Addon => !!a)
    .filter(
      (a) => a.primary || (removed[a.base] ?? 0) < (a.updatedAt ?? 0) || !(a.base in removed),
    );
  return { merged, removed };
}

export function syncAddons(force = false): Promise<void> {
  if (running) return running;
  if (!force && Date.now() - last < MIN_GAP_MS) return Promise.resolve();
  running = (async () => {
    try {
      const { data: session } = await supabase.auth.getSession();
      const userId = session.session?.user.id;
      if (!userId) return;
      const { data, error } = await supabase
        .from("user_addons")
        .select()
        .eq("user_id", userId)
        .maybeSingle();
      if (error) return;
      last = Date.now();
      const remote = (data as Row | null) ?? null;

      // A different person signing in on a shared device must not inherit (or upload) the last
      // person's add-ons; a device that never synced adopts its existing add-ons into the account.
      const owner = localStorage.getItem(OWNER_KEY);
      const foreign = owner !== null && owner !== userId;
      const local = foreign ? [] : getAddons();
      const localRemoved = foreign ? {} : readRemovedAddons();
      const changedAt = foreign ? 0 : Number(localStorage.getItem(CHANGED_KEY) ?? 0);

      const { merged, removed } = mergeAddons(local, localRemoved, remote, changedAt);
      writeRemovedAddons(removed);
      applying = true;
      try {
        applySyncedAddons(merged);
      } finally {
        applying = false;
      }
      localStorage.setItem(OWNER_KEY, userId);
      // Add-ons that arrived from the account carry no catalogs yet: read their manifests.
      void refreshAddons();

      const payload = merged.map(slim);
      const same =
        remote &&
        JSON.stringify(remote.addons) === JSON.stringify(payload) &&
        JSON.stringify(remote.removed) === JSON.stringify(removed);
      if (!same) {
        await supabase.from("user_addons").upsert({
          user_id: userId,
          addons: payload,
          removed,
          updated_at_ms: Date.now(),
        });
      }
    } catch {
      // Offline or the table is not there yet: the add-ons stay on this device.
    } finally {
      running = null;
    }
  })();
  return running;
}

export function watchAddonSync(): () => void {
  let timer: number | undefined;
  const later = () => {
    if (applying) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void syncAddons(true), 1500);
  };
  void syncAddons(true);
  window.addEventListener(ADDONS_EVENT, later);
  const onVisible = () => {
    if (!document.hidden) void syncAddons();
  };
  document.addEventListener("visibilitychange", onVisible);
  const { data } = supabase.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_IN") void syncAddons(true);
  });
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener(ADDONS_EVENT, later);
    document.removeEventListener("visibilitychange", onVisible);
    data.subscription.unsubscribe();
  };
}
