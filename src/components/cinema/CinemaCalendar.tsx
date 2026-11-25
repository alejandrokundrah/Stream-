import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { CalendarDays, Check, ChevronDown, Download, Play, Trash2 } from "lucide-react";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import { useProfiles } from "../../lib/profiles-supabase";
import { posterUrl } from "../../lib/tmdb-browse";
import {
  buildSchedule,
  deletePlan,
  downloadPlan,
  episodeKey,
  formatDay,
  formatMinutes,
  toDateString,
  toggleDone,
  totalMinutes,
  useWatchPlans,
  type WatchPlan,
} from "../../lib/watch-plan";
import { CinemaBackButton, CinemaBell, CinemaMessage, CinemaScreen } from "./CinemaChrome";

/** Cinema skin Watch calendar: the same plans and schedule as the classic page, drawn like the skin. */
export function CinemaCalendar() {
  const { t } = useTranslation();
  const { activeProfile } = useProfiles();
  const { plans, ready } = useWatchPlans(activeProfile?.id);

  return (
    <CinemaScreen>
      <header className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center px-5 pb-5 pt-2">
        <CinemaBackButton />
        <h1 className="text-center text-[30px] font-bold tracking-tight">{t("Watch calendar")}</h1>
        <div className="flex justify-end">
          <CinemaBell />
        </div>
      </header>

      {ready && plans.length === 0 ? (
        <CinemaMessage
          icon={CalendarDays}
          title={t("No watch calendars yet")}
          text={t("Open a series and tap Plan to spread its episodes over the days you choose.")}
        />
      ) : (
        <div className="space-y-5 px-5">
          {plans.map((plan) => (
            <PlanCard key={plan.id} plan={plan} profileId={activeProfile?.id} />
          ))}
        </div>
      )}
    </CinemaScreen>
  );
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
  const first = next?.items.find((e) => !done.has(episodeKey(e)));
  const poster = posterUrl(plan.posterPath);

  const roundButton =
    "flex size-10 items-center justify-center rounded-full bg-white/[0.09] transition active:scale-90";

  return (
    <section className="overflow-hidden rounded-[32px] bg-[#121212]">
      <div className="p-4">
        <div className="flex items-start gap-3.5">
          <Link
            to="/title/$id/$type"
            params={{ id: plan.mediaId, type: "tv" }}
            aria-label={plan.title}
            onClick={() => triggerHaptic("light")}
            className="block aspect-[0.67] w-[68px] shrink-0 overflow-hidden rounded-[18px] bg-white/[0.08] transition active:scale-95"
          >
            {poster ? (
              <img src={poster} alt="" loading="lazy" className="size-full object-cover" />
            ) : (
              <span className="flex size-full items-center justify-center p-1.5 text-center text-[10px] font-semibold text-white/60">
                {plan.title}
              </span>
            )}
          </Link>

          <div className="min-w-0 flex-1 pt-0.5">
            <h2 className="line-clamp-2 text-[22px] font-bold leading-tight tracking-tight">
              {plan.title}
            </h2>
            <p className="mt-1 text-[14px] text-white/55">
              {finished
                ? t("All caught up. Nice work!")
                : `${watched}/${plan.episodes.length} watched · ${formatMinutes(totalMinutes(remaining))} left`}
            </p>
          </div>

          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              aria-label={`Download ${plan.title} calendar file`}
              onClick={() => {
                triggerHaptic("light");
                downloadPlan(plan);
              }}
              className={roundButton}
            >
              <Download className="size-[18px]" />
            </button>
            <button
              type="button"
              aria-label={`Delete ${plan.title} plan`}
              onClick={() => {
                triggerHaptic("light");
                deletePlan(profileId, plan.id);
              }}
              className={roundButton}
            >
              <Trash2 className="size-[18px]" />
            </button>
          </div>
        </div>

        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="mt-5 h-2 overflow-hidden rounded-full bg-white/10"
        >
          <div className="h-full rounded-full bg-white" style={{ width: `${percent}%` }} />
        </div>

        {next && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-[24px] bg-white/[0.07] p-4">
            <div className="min-w-0">
              <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-white/45">
                {behind ? t("Catch up") : next.date === today ? t("Today") : t("Next up")}
              </p>
              <p className="mt-1 truncate text-[15px] font-semibold">
                {next.date === today ? "" : `${formatDay(next.date)} · `}
                {next.items
                  .filter((e) => !done.has(episodeKey(e)))
                  .map((e) => `S${e.season}E${e.episode}`)
                  .join(", ")}
              </p>
            </div>
            {first && (
              <Link
                to="/title/$id/$type"
                params={{ id: plan.mediaId, type: "tv" }}
                search={{ play: true, s: first.season, e: first.episode }}
                onClick={() => triggerHaptic("medium")}
                className="flex h-11 shrink-0 items-center gap-2 rounded-full bg-white px-5 text-[15px] font-bold text-black transition active:scale-95"
              >
                <Play className="size-4 fill-current" />
                {t("Watch")}
              </Link>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            triggerHaptic("light");
            setOpen((value) => !value);
          }}
          aria-expanded={open}
          className="mt-4 flex min-h-11 items-center gap-1 text-[16px] font-semibold transition active:opacity-60"
        >
          {open ? t("Hide full schedule") : t("Show full schedule")}
          <ChevronDown
            className={`size-5 transition-transform ${open ? "rotate-180" : ""}`}
            strokeWidth={2.4}
          />
        </button>
      </div>

      {open && (
        <ol className="space-y-1 border-t border-white/10 p-3">
          {schedule.map((day) => (
            <li
              key={day.date}
              className={`rounded-[22px] px-3 py-2.5 ${day.date === today ? "bg-white/[0.07]" : ""}`}
            >
              <p className="text-[15px] font-bold">
                {formatDay(day.date)}
                {day.date === today && (
                  <span className="ml-2 rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-black">
                    {t("Today")}
                  </span>
                )}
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
                        className="flex min-h-12 w-full items-center gap-3 text-left"
                      >
                        <span
                          className={`flex size-7 shrink-0 items-center justify-center rounded-full border-2 transition ${
                            checked ? "border-white bg-white text-black" : "border-white/30"
                          }`}
                        >
                          {checked && <Check className="size-4" strokeWidth={3} />}
                        </span>
                        <span
                          className={`min-w-0 flex-1 truncate text-[15px] ${
                            checked ? "text-white/40 line-through" : ""
                          }`}
                        >
                          S{ep.season} E{ep.episode} · {ep.name}
                        </span>
                        <span className="shrink-0 text-[13px] text-white/45">{ep.runtime}m</span>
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
