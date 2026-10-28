import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CalendarDays, Check, Download, Play, Trash2 } from "lucide-react";
import { PageShell, StateMessage } from "../components/page";
import { triggerHaptic } from "../lib/haptics";
import { useProfiles } from "../lib/profiles-supabase";
import {
  buildSchedule,
  deletePlan,
  episodeKey,
  formatDay,
  formatMinutes,
  planToIcs,
  toDateString,
  toggleDone,
  totalMinutes,
  useWatchPlans,
  type WatchPlan,
} from "../lib/watch-plan";

import { useTranslation } from "../lib/i18n";
export const Route = createFileRoute("/calendar/")({
  head: () => ({
    meta: [
      { title: "Watch calendar | STREAM+" },
      { name: "description", content: "Your day-by-day plan for finishing a series." },
    ],
  }),
  component: CalendarPage,
});

function download(plan: WatchPlan) {
  const blob = new Blob([planToIcs(plan)], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${plan.title.replace(/[^\w]+/g, "-")}-watch-calendar.ics`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function PlanCard({ plan, profileId }: { plan: WatchPlan; profileId: string | undefined }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const today = toDateString(new Date());
  const schedule = buildSchedule(plan.episodes, plan.startDate, plan.days, plan.perDay);
  const done = new Set(plan.done);
  const watched = plan.episodes.filter((e) => done.has(episodeKey(e))).length;
  const percent = Math.round((watched / plan.episodes.length) * 100);
  const remaining = plan.episodes.filter((e) => !done.has(episodeKey(e)));
  const next = schedule.find((d) => d.items.some((e) => !done.has(episodeKey(e))));
  const behind = next !== undefined && next.date < today;
  const finished = remaining.length === 0;

  return (
    <section className="card-soft overflow-hidden rounded-3xl">
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate font-display text-xl font-bold">{plan.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {finished
                ? "All caught up. Nice work!"
                : `${watched}/${plan.episodes.length} watched · ${formatMinutes(totalMinutes(remaining))} left`}
            </p>
          </div>
          <div className="flex shrink-0 gap-1">
            <button
              type="button"
              aria-label={`Download ${plan.title} calendar file`}
              onClick={() => download(plan)}
              className="flex size-10 items-center justify-center rounded-full hover:bg-foreground/10 active:scale-90"
            >
              <Download className="size-5" />
            </button>
            <button
              type="button"
              aria-label={`Delete ${plan.title} plan`}
              onClick={() => {
                triggerHaptic("light");
                deletePlan(profileId, plan.id);
              }}
              className="flex size-10 items-center justify-center rounded-full hover:bg-foreground/10 active:scale-90"
            >
              <Trash2 className="size-5" />
            </button>
          </div>
        </div>

        <div className="mt-4 h-2 overflow-hidden rounded-full bg-foreground/10">
          <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
        </div>

        {next && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-foreground/[0.06] p-4">
            <div className="min-w-0">
              <p className="eyebrow">
                {behind ? "Catch up" : next.date === today ? "Today" : "Next up"}
              </p>
              <p className="mt-1 truncate text-sm font-semibold">
                {next.date === today ? "" : `${formatDay(next.date)} · `}
                {next.items
                  .filter((e) => !done.has(episodeKey(e)))
                  .map((e) => `S${e.season}E${e.episode}`)
                  .join(", ")}
              </p>
            </div>
            {(() => {
              const first = next.items.find((e) => !done.has(episodeKey(e)));
              return first ? (
                <Link
                  to="/title/$id/$type"
                  params={{ id: plan.mediaId, type: "tv" }}
                  search={{ play: true, s: first.season, e: first.episode }}
                  className="flex h-11 shrink-0 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground active:scale-95"
                >
                  <Play className="size-4 fill-current" />
                  {t("Watch")}
                </Link>
              ) : null;
            })()}
          </div>
        )}

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="mt-4 text-sm font-semibold text-primary"
        >
          {open ? "Hide full schedule" : "Show full schedule"}
        </button>
      </div>

      {open && (
        <ol className="divide-y divide-foreground/10 border-t border-foreground/10">
          {schedule.map((day) => (
            <li key={day.date} className={`px-5 py-3 ${day.date === today ? "bg-primary/10" : ""}`}>
              <p className="text-sm font-bold">
                {formatDay(day.date)}
                {day.date === today && <span className="ml-2 text-primary">{t("Today")}</span>}
              </p>
              <ul className="mt-1">
                {day.items.map((ep) => {
                  const key = episodeKey(ep);
                  const checked = done.has(key);
                  return (
                    <li key={key}>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic("selection");
                          toggleDone(profileId, plan.id, key);
                        }}
                        aria-pressed={checked}
                        className="flex min-h-11 w-full items-center gap-3 text-left"
                      >
                        <span
                          className={`flex size-6 shrink-0 items-center justify-center rounded-full border ${
                            checked
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-foreground/30"
                          }`}
                        >
                          {checked && <Check className="size-4" strokeWidth={3} />}
                        </span>
                        <span
                          className={`min-w-0 flex-1 truncate text-sm ${checked ? "text-foreground/45 line-through" : ""}`}
                        >
                          S{ep.season} E{ep.episode} · {ep.name}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {ep.runtime}m
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function CalendarPage() {
  const { t } = useTranslation();
  const { activeProfile } = useProfiles();
  const { plans, ready } = useWatchPlans(activeProfile?.id);

  return (
    <PageShell title={t("Watch calendar")} width="max-w-3xl">
      {ready && plans.length === 0 ? (
        <StateMessage
          icon={CalendarDays}
          title={t("No watch calendars yet")}
          text="Open a series and tap Plan to spread its episodes over the days you choose."
        />
      ) : (
        <div className="space-y-5 px-5 pb-10 pt-3 desk:px-2 desk:pt-6">
          {plans.map((plan) => (
            <PlanCard key={plan.id} plan={plan} profileId={activeProfile?.id} />
          ))}
        </div>
      )}
    </PageShell>
  );
}
