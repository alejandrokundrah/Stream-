/**
 * Watch calendar: spreads a series' episodes over real dates.
 *
 * Plans live in this device's storage, one list per profile, so they need no
 * database changes. The scheduling maths is pure and has no UI in it.
 */
import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";

export type PlanEpisode = { season: number; episode: number; name: string; runtime: number };

export type WatchPlan = {
  id: string;
  mediaId: string;
  title: string;
  posterPath?: string | null | undefined;
  /** Local calendar date, YYYY-MM-DD. */
  startDate: string;
  /** Weekdays the person watches on: 0 = Sunday … 6 = Saturday. */
  days: number[];
  perDay: number;
  episodes: PlanEpisode[];
  /** `${season}:${episode}` keys the person has ticked off. */
  done: string[];
  createdAt: number;
  /** Last change, in ms. The newer copy wins when devices sync. */
  updatedAt?: number | undefined;
  /** True once this plan has been stored in the account (so a missing remote copy means "deleted elsewhere"). */
  synced?: boolean | undefined;
};

export type PlanDay = { date: string; items: PlanEpisode[] };

export const episodeKey = (e: { season: number; episode: number }) => `${e.season}:${e.episode}`;

export function toDateString(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${m}-${d}`;
}

/** Parses YYYY-MM-DD as a local date (never UTC, so the day never shifts). */
export function fromDateString(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

/** Hands out `perDay` episodes on each chosen weekday, starting on or after `startDate`. */
export function buildSchedule(
  episodes: PlanEpisode[],
  startDate: string,
  days: number[],
  perDay: number,
): PlanDay[] {
  const weekdays = new Set(days);
  if (episodes.length === 0 || weekdays.size === 0 || perDay < 1) return [];
  const out: PlanDay[] = [];
  let cursor = fromDateString(startDate);
  let index = 0;
  // 7 weeks of slack per episode is far beyond any real plan; it only guards against a bad input.
  for (let guard = 0; index < episodes.length && guard < episodes.length * 7 + 7; guard++) {
    if (weekdays.has(cursor.getDay())) {
      out.push({ date: toDateString(cursor), items: episodes.slice(index, index + perDay) });
      index += perDay;
    }
    cursor = addDays(cursor, 1);
  }
  return out;
}

/** Fewest episodes per watching day that still finishes by `endDate`. */
export function perDayToFinishBy(
  total: number,
  startDate: string,
  endDate: string,
  days: number[],
): number | null {
  const weekdays = new Set(days);
  if (total === 0 || weekdays.size === 0) return null;
  const end = fromDateString(endDate);
  let available = 0;
  for (let cursor = fromDateString(startDate); cursor <= end; cursor = addDays(cursor, 1)) {
    if (weekdays.has(cursor.getDay())) available++;
  }
  return available === 0 ? null : Math.ceil(total / available);
}

export function formatDay(date: string, opts: Intl.DateTimeFormatOptions = {}): string {
  return fromDateString(date).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...opts,
  });
}

export function totalMinutes(items: PlanEpisode[]): number {
  return items.reduce((sum, e) => sum + (e.runtime || 0), 0);
}

export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** All-day calendar events (.ics) so the plan also shows up in Google/Apple Calendar. */
export function planToIcs(plan: WatchPlan): string {
  const esc = (t: string) => t.replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n");
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//STREAM+//Watch calendar//EN"];
  for (const day of buildSchedule(plan.episodes, plan.startDate, plan.days, plan.perDay)) {
    const start = day.date.replaceAll("-", "");
    const end = toDateString(addDays(fromDateString(day.date), 1)).replaceAll("-", "");
    const first = day.items[0];
    const last = day.items[day.items.length - 1];
    if (!first || !last) continue;
    const range =
      first === last
        ? `S${first.season}E${first.episode}`
        : `S${first.season}E${first.episode}–S${last.season}E${last.episode}`;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${plan.id}-${start}@streamplus`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${end}`,
      `SUMMARY:${esc(`${plan.title} ${range}`)}`,
      `DESCRIPTION:${esc(day.items.map((e) => `S${e.season}E${e.episode} ${e.name}`).join("\n"))}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

// ---- storage -------------------------------------------------------------

const keyFor = (profileId: string | undefined) => `streamplus:watch-plans:${profileId ?? "guest"}`;
const CHANGED = "streamplus:watch-plans-changed";

/** Saves the plan as an .ics calendar file, so it can be added to a phone or desktop calendar. */
export function downloadPlan(plan: WatchPlan) {
  const blob = new Blob([planToIcs(plan)], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${plan.title.replace(/[^\w]+/g, "-")}-watch-calendar.ics`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function readPlans(profileId: string | undefined): WatchPlan[] {
  try {
    const raw = localStorage.getItem(keyFor(profileId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as WatchPlan[]) : [];
  } catch {
    return [];
  }
}

function writePlans(profileId: string | undefined, plans: WatchPlan[], notify = true) {
  try {
    localStorage.setItem(keyFor(profileId), JSON.stringify(plans));
  } catch {
    // Storage full or blocked: the plan just won't persist.
  }
  if (notify) window.dispatchEvent(new Event(CHANGED));
}

// ---- account sync --------------------------------------------------------
// Plans are cached on the device and mirrored to the `watch_plans` table. Every sync step swallows
// its errors, so the calendar keeps working offline, signed out, or before the table exists.

const isProfileUuid = (id: string | undefined): id is string =>
  !!id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

type Row = {
  plan_id: string;
  media_id: string;
  title: string;
  poster_path: string | null;
  start_date: string;
  days: number[];
  per_day: number;
  episodes: PlanEpisode[];
  done: string[];
  created_at_ms: number;
  updated_at_ms: number;
};

const toRow = (profileId: string, p: WatchPlan) => ({
  profile_id: profileId,
  plan_id: p.id,
  media_id: p.mediaId,
  title: p.title,
  poster_path: p.posterPath ?? null,
  start_date: p.startDate,
  days: p.days,
  per_day: p.perDay,
  episodes: p.episodes,
  done: p.done,
  created_at_ms: p.createdAt,
  updated_at_ms: p.updatedAt ?? p.createdAt,
});

const fromRow = (r: Row): WatchPlan => ({
  id: r.plan_id,
  mediaId: r.media_id,
  title: r.title,
  posterPath: r.poster_path,
  startDate: r.start_date,
  days: r.days,
  perDay: r.per_day,
  episodes: r.episodes,
  done: r.done,
  createdAt: Number(r.created_at_ms),
  updatedAt: Number(r.updated_at_ms),
  synced: true,
});

/** The profile id when it is a real account profile and someone is signed in, otherwise null. */
async function accountProfile(profileId: string | undefined): Promise<string | null> {
  if (!isProfileUuid(profileId)) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session ? profileId : null;
  } catch {
    return null;
  }
}

async function pushPlan(profileId: string | undefined, plan: WatchPlan) {
  try {
    const account = await accountProfile(profileId);
    if (!account) return;
    const { error } = await supabase
      .from("watch_plans")
      .upsert(toRow(account, plan), { onConflict: "profile_id,media_id" });
    if (error) return;
    // Remember it reached the account, without bumping updatedAt.
    const plans = readPlans(profileId);
    if (plans.some((p) => p.id === plan.id && !p.synced)) {
      writePlans(
        profileId,
        plans.map((p) => (p.id === plan.id ? { ...p, synced: true } : p)),
        false,
      );
    }
  } catch {
    // Offline or table missing: the plan stays on this device and is pushed on the next sync.
  }
}

async function removeRemote(profileId: string | undefined, mediaId: string) {
  try {
    const account = await accountProfile(profileId);
    if (!account) return;
    await supabase.from("watch_plans").delete().eq("profile_id", account).eq("media_id", mediaId);
  } catch {
    // Ignored: see pushPlan.
  }
}

/** Pulls the account's plans, merges them with this device's, and pushes anything newer or new. */
export async function syncPlans(profileId: string | undefined): Promise<void> {
  try {
    const account = await accountProfile(profileId);
    if (!account) return;
    const { data, error } = await supabase.from("watch_plans").select().eq("profile_id", account);
    if (error || !data) return;

    const remote = new Map((data as Row[]).map((r) => [r.media_id, fromRow(r)]));
    const local = readPlans(profileId);
    const merged: WatchPlan[] = [];
    const toPush: WatchPlan[] = [];

    for (const mine of local) {
      const theirs = remote.get(mine.mediaId);
      remote.delete(mine.mediaId);
      if (!theirs) {
        // Never uploaded: upload it. Uploaded before but gone now: deleted on another device.
        if (!mine.synced) {
          merged.push(mine);
          toPush.push(mine);
        }
        continue;
      }
      if ((mine.updatedAt ?? mine.createdAt) > (theirs.updatedAt ?? theirs.createdAt)) {
        merged.push({ ...mine, synced: true });
        toPush.push(mine);
      } else {
        merged.push(theirs);
      }
    }
    merged.push(...remote.values());

    const changed = JSON.stringify(merged) !== JSON.stringify(local);
    if (changed)
      writePlans(
        profileId,
        merged.sort((a, b) => b.createdAt - a.createdAt),
        false,
      );
    await Promise.all(toPush.map((plan) => pushPlan(profileId, plan)));
  } catch {
    // Ignored: the device copy is still correct.
  }
}

/** One plan per series: saving again replaces it. */
export function savePlan(profileId: string | undefined, plan: WatchPlan) {
  const saved = { ...plan, updatedAt: Date.now(), synced: false };
  const rest = readPlans(profileId).filter((p) => p.mediaId !== plan.mediaId);
  writePlans(profileId, [saved, ...rest]);
  void pushPlan(profileId, saved);
}

export function deletePlan(profileId: string | undefined, id: string) {
  const plans = readPlans(profileId);
  const gone = plans.find((p) => p.id === id);
  writePlans(
    profileId,
    plans.filter((p) => p.id !== id),
  );
  if (gone) void removeRemote(profileId, gone.mediaId);
}

function updateDone(
  profileId: string | undefined,
  planId: string,
  change: (done: string[]) => string[],
) {
  const plans = readPlans(profileId);
  let changed: WatchPlan | undefined;
  const next = plans.map((p) => {
    if (p.id !== planId) return p;
    changed = { ...p, done: change(p.done), updatedAt: Date.now() };
    return changed;
  });
  if (!changed) return;
  writePlans(profileId, next);
  void pushPlan(profileId, changed);
}

export function toggleDone(profileId: string | undefined, id: string, key: string) {
  updateDone(profileId, id, (done) =>
    done.includes(key) ? done.filter((k) => k !== key) : [...done, key],
  );
}

/**
 * Keeps a plan in step with what is actually played. An episode counts as watched when the player
 * reports at least 80% of its length, or when the next planned episode is started (the person
 * clearly finished this one). Players that don't report progress are covered by the second rule;
 * the tick boxes always work as a manual override. Never un-ticks anything.
 */
export function syncPlanWithPlayback(
  profileId: string | undefined,
  mediaId: string,
  season: number,
  episode: number,
  progressSeconds: number,
) {
  const plans = readPlans(profileId);
  const plan = plans.find((p) => p.mediaId === mediaId);
  if (!plan) return;
  const index = plan.episodes.findIndex((e) => e.season === season && e.episode === episode);
  const current = plan.episodes[index];
  if (!current) return;

  const finished: string[] = [];
  if (progressSeconds >= current.runtime * 60 * 0.8) finished.push(episodeKey(current));
  const previous = plan.episodes[index - 1];
  if (previous) finished.push(episodeKey(previous));

  const fresh = finished.filter((key) => !plan.done.includes(key));
  if (fresh.length === 0) return;
  updateDone(profileId, plan.id, (done) => [...done, ...fresh.filter((k) => !done.includes(k))]);
}

export function useWatchPlans(profileId: string | undefined) {
  const [plans, setPlans] = useState<WatchPlan[]>([]);
  const [ready, setReady] = useState(false);
  const refresh = useCallback(() => {
    setPlans(readPlans(profileId));
    setReady(true);
  }, [profileId]);
  useEffect(() => {
    refresh();
    void syncPlans(profileId).then(refresh);
    window.addEventListener(CHANGED, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(CHANGED, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [refresh, profileId]);
  return { plans, ready };
}
