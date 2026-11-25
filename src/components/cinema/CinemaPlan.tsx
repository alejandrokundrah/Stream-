import { CalendarDays, Minus, Plus } from "lucide-react";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import { posterUrl } from "../../lib/tmdb-browse";
import {
  formatDay,
  formatMinutes,
  totalMinutes,
  type PlanDay,
  type PlanEpisode,
} from "../../lib/watch-plan";
import { CinemaBackButton, CinemaBell, CinemaMessage, CinemaScreen } from "./CinemaChrome";

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// Shown Monday-first.
const ORDER = [1, 2, 3, 4, 5, 6, 0];

type CinemaPlanProps = {
  loading: boolean;
  error: boolean;
  /** The series has episodes, but none have aired yet. */
  nothingAired: boolean;
  show: { name?: string | undefined; posterPath?: string | null | undefined } | null;
  episodes: PlanEpisode[];
  unaired: number;
  startDate: string;
  onStartDate: (date: string) => void;
  days: number[];
  onToggleDay: (day: number) => void;
  mode: "pace" | "deadline";
  onMode: (mode: "pace" | "deadline") => void;
  perDayPick: number;
  onPerDayPick: (count: number) => void;
  endDate: string;
  onEndDate: (date: string) => void;
  /** Episodes per day in the current mode; 0 when a deadline leaves no watching days. */
  perDay: number;
  schedule: PlanDay[];
  busiest: number;
  onSave: () => void;
};

const dateField =
  "h-12 w-full rounded-full bg-white/[0.09] px-5 text-[17px] text-white outline-none transition [color-scheme:dark] focus:bg-white/[0.14]";
const fieldLabel =
  "mb-2.5 block px-1 text-[12px] font-bold uppercase tracking-[0.14em] text-white/45";

/** Cinema skin Plan to watch: the same form and live preview as the classic page, drawn like the skin. */
export function CinemaPlan({
  loading,
  error,
  nothingAired,
  show,
  episodes,
  unaired,
  startDate,
  onStartDate,
  days,
  onToggleDay,
  mode,
  onMode,
  perDayPick,
  onPerDayPick,
  endDate,
  onEndDate,
  perDay,
  schedule,
  busiest,
  onSave,
}: CinemaPlanProps) {
  const { t } = useTranslation();
  const lastDay = schedule[schedule.length - 1];
  const poster = posterUrl(show?.posterPath);

  return (
    <CinemaScreen>
      <header className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center px-5 pb-5 pt-2">
        <CinemaBackButton />
        <h1 className="text-center text-[30px] font-bold tracking-tight">{t("Plan to watch")}</h1>
        <div className="flex justify-end">
          <CinemaBell />
        </div>
      </header>

      {loading && (
        <div className="space-y-4 px-5" aria-label={t("Loading episodes…")}>
          <div className="h-24 animate-pulse rounded-[32px] bg-white/[0.07]" />
          <div className="h-40 animate-pulse rounded-[32px] bg-white/[0.07]" />
          <div className="h-48 animate-pulse rounded-[32px] bg-white/[0.07]" />
        </div>
      )}

      {error && (
        <CinemaMessage
          title={t("Couldn't load this series")}
          text={t("Please try again in a moment.")}
        />
      )}

      {nothingAired && (
        <CinemaMessage
          icon={CalendarDays}
          title={t("No episodes to plan yet")}
          text={t("None of this series' episodes have aired.")}
        />
      )}

      {show && episodes.length > 0 && (
        <div className="space-y-5 px-5">
          <div className="flex items-center gap-4">
            <div className="aspect-[0.67] w-[68px] shrink-0 overflow-hidden rounded-[18px] bg-white/[0.08]">
              {poster && <img src={poster} alt="" className="size-full object-cover" />}
            </div>
            <div className="min-w-0">
              <h2 className="line-clamp-2 text-[24px] font-bold leading-tight tracking-tight">
                {show.name}
              </h2>
              <p className="mt-1 text-[14px] text-white/55">
                {episodes.length} episodes · {formatMinutes(totalMinutes(episodes))} in total
                {unaired > 0 ? ` · ${unaired} not aired yet` : ""}
              </p>
            </div>
          </div>

          <section className="space-y-5 rounded-[32px] bg-[#121212] p-5">
            <div>
              <label className={fieldLabel} htmlFor="cinema-plan-start">
                {t("Start on")}
              </label>
              <input
                id="cinema-plan-start"
                type="date"
                value={startDate}
                onChange={(event) => event.target.value && onStartDate(event.target.value)}
                className={dateField}
              />
            </div>

            <div>
              <span className={fieldLabel}>{t("Watch on")}</span>
              <div className="flex flex-wrap gap-2">
                {ORDER.map((day) => {
                  const active = days.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onToggleDay(day)}
                      className={`h-11 min-w-[3.25rem] rounded-full px-3.5 text-[15px] font-semibold transition active:scale-95 ${
                        active ? "bg-white text-black" : "bg-white/[0.09] text-white/75"
                      }`}
                    >
                      {t(WEEK[day]!)}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="space-y-5 rounded-[32px] bg-[#121212] p-5">
            <div className="flex gap-1 rounded-full bg-black/60 p-1">
              {(
                [
                  ["pace", t("Set my pace")],
                  ["deadline", t("Finish by a date")],
                ] as const
              ).map(([value, text]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={mode === value}
                  onClick={() => {
                    triggerHaptic("selection");
                    onMode(value);
                  }}
                  className={`h-11 flex-1 rounded-full text-[15px] font-semibold transition active:scale-95 ${
                    mode === value ? "bg-white text-black" : "text-white/60"
                  }`}
                >
                  {text}
                </button>
              ))}
            </div>

            {mode === "pace" ? (
              <div className="flex items-center justify-between gap-4">
                <button
                  type="button"
                  aria-label={t("Fewer episodes per day")}
                  onClick={() => {
                    triggerHaptic("light");
                    onPerDayPick(Math.max(1, perDayPick - 1));
                  }}
                  className="flex size-14 items-center justify-center rounded-full bg-white/[0.09] transition active:scale-90"
                >
                  <Minus className="size-6" />
                </button>
                <p className="text-center text-[22px] font-bold">
                  {perDayPick} {perDayPick === 1 ? "episode" : "episodes"} / day
                </p>
                <button
                  type="button"
                  aria-label={t("More episodes per day")}
                  onClick={() => {
                    triggerHaptic("light");
                    onPerDayPick(Math.min(12, perDayPick + 1));
                  }}
                  className="flex size-14 items-center justify-center rounded-full bg-white/[0.09] transition active:scale-90"
                >
                  <Plus className="size-6" />
                </button>
              </div>
            ) : (
              <div>
                <label className={fieldLabel} htmlFor="cinema-plan-end">
                  {t("Finish by")}
                </label>
                <input
                  id="cinema-plan-end"
                  type="date"
                  min={startDate}
                  value={endDate}
                  onChange={(event) => event.target.value && onEndDate(event.target.value)}
                  className={dateField}
                />
              </div>
            )}
          </section>

          {/* Live preview of the schedule */}
          <section className="rounded-[32px] bg-white/[0.07] p-5">
            {days.length === 0 ? (
              <p className="text-[15px] text-white/60">{t("Pick at least one day to watch on.")}</p>
            ) : perDay === 0 || !lastDay ? (
              <p className="text-[15px] text-white/60">
                {t("That finish date has no watching days. Pick a later date or more days.")}
              </p>
            ) : (
              <>
                <p className="text-[22px] font-bold leading-tight">
                  You'll finish on {formatDay(lastDay.date, { year: "numeric" })}
                </p>
                <p className="mt-1.5 text-[14px] leading-snug text-white/55">
                  {schedule.length} watching days · {perDay} {perDay === 1 ? "episode" : "episodes"}{" "}
                  a day · up to {formatMinutes(busiest)} on your busiest day
                </p>
              </>
            )}
          </section>

          <button
            type="button"
            disabled={schedule.length === 0}
            onClick={onSave}
            className="flex h-14 w-full items-center justify-center gap-2.5 rounded-full bg-white text-[18px] font-bold text-black transition active:scale-[0.98] disabled:opacity-40"
          >
            <CalendarDays className="size-5" />
            {t("Create watch calendar")}
          </button>
        </div>
      )}
    </CinemaScreen>
  );
}
