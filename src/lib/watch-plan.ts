/**
 * Watch calendar: spreads a series' episodes over real dates.
 *
 * Plans live in this device's storage, one list per profile, so they need no
 * database changes. The scheduling maths is pure and has no UI in it.
 */
import { useCallback, useEffect, useState } from "react";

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

export function readPlans(profileId: string | undefined): WatchPlan[] {
  try {
    const raw = localStorage.getItem(keyFor(profileId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as WatchPlan[]) : [];
  } catch {
    return [];
  }
}

function writePlans(profileId: string | undefined, plans: WatchPlan[]) {
  try {
    localStorage.setItem(keyFor(profileId), JSON.stringify(plans));
  } catch {
    // Storage full or blocked: the plan just won't persist.
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** One plan per series: saving again replaces it. */
export function savePlan(profileId: string | undefined, plan: WatchPlan) {
  const rest = readPlans(profileId).filter((p) => p.mediaId !== plan.mediaId);
  writePlans(profileId, [plan, ...rest]);
}

export function deletePlan(profileId: string | undefined, id: string) {
  writePlans(
    profileId,
    readPlans(profileId).filter((p) => p.id !== id),
  );
}

export function toggleDone(profileId: string | undefined, id: string, key: string) {
  writePlans(
    profileId,
    readPlans(profileId).map((p) =>
      p.id === id
        ? { ...p, done: p.done.includes(key) ? p.done.filter((k) => k !== key) : [...p.done, key] }
        : p,
    ),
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
  writePlans(
    profileId,
    plans.map((p) => (p.id === plan.id ? { ...p, done: [...p.done, ...fresh] } : p)),
  );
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
    window.addEventListener(CHANGED, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(CHANGED, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [refresh]);
  return { plans, ready };
}
