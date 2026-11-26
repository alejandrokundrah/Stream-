import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Minus, Plus } from "lucide-react";
import { PageShell, StateMessage } from "../components/page";
import { tmdbFetch } from "../lib/tmdb-client";
import { posterUrl } from "../lib/tmdb-browse";
import { triggerHaptic } from "../lib/haptics";
import { useProfiles } from "../lib/profiles-supabase";
import { CinemaPlan } from "../components/cinema/CinemaPlan";
import { useCinemaSkinAnywhere as useCinemaSkin } from "../lib/skin";
import {
  addDays,
  buildSchedule,
  formatDay,
  formatMinutes,
  fromDateString,
  perDayToFinishBy,
  savePlan,
  toDateString,
  totalMinutes,
  type PlanEpisode,
} from "../lib/watch-plan";

import { useTranslation } from "../lib/i18n";
export const Route = createFileRoute("/calendar/plan/$id")({
  head: () => ({
    meta: [
      { title: "Plan to watch | STREAM+" },
      { name: "description", content: "Spread a series over the days you choose." },
    ],
  }),
  component: PlanPage,
});

type Show = {
  name?: string;
  poster_path?: string | null;
  number_of_seasons?: number;
  episode_run_time?: number[];
};
type SeasonData = {
  episodes?: {
    episode_number: number;
    name: string;
    runtime?: number | null;
    air_date?: string | null;
  }[];
};

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// Shown Monday-first.
const ORDER = [1, 2, 3, 4, 5, 6, 0];

async function loadEpisodes(
  id: string,
): Promise<{ show: Show; episodes: PlanEpisode[]; unaired: number }> {
  const show = await tmdbFetch<Show>(`tv/${encodeURIComponent(id)}`);
  const fallback = show.episode_run_time?.[0] ?? 40;
  const seasons = await Promise.all(
    Array.from({ length: show.number_of_seasons ?? 0 }, (_, i) =>
      tmdbFetch<SeasonData>(`tv/${encodeURIComponent(id)}/season/${i + 1}`)
        .then((data) => ({ season: i + 1, data }))
        .catch(() => ({ season: i + 1, data: {} as SeasonData })),
    ),
  );
  const today = toDateString(new Date());
  const episodes: PlanEpisode[] = [];
  let unaired = 0;
  for (const { season, data } of seasons) {
    for (const ep of data.episodes ?? []) {
      // Episodes that haven't aired can't be watched yet, so they stay out of the plan.
      if (ep.air_date && ep.air_date > today) {
        unaired++;
        continue;
      }
      episodes.push({
        season,
        episode: ep.episode_number,
        name: ep.name,
        runtime: ep.runtime || fallback,
      });
    }
  }
  return { show, episodes, unaired };
}

function PlanPage() {
  const { t } = useTranslation();
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const { activeProfile } = useProfiles();
  const cinema = useCinemaSkin();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["watch-plan-episodes", id],
    queryFn: () => loadEpisodes(id),
    staleTime: 1000 * 60 * 30,
  });

  const [startDate, setStartDate] = useState(() => toDateString(new Date()));
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [mode, setMode] = useState<"pace" | "deadline">("pace");
  const [perDayPick, setPerDayPick] = useState(2);
  const [endDate, setEndDate] = useState(() => toDateString(addDays(new Date(), 30)));

  const episodes = useMemo(() => data?.episodes ?? [], [data]);
  const deadlinePace = useMemo(
    () => perDayToFinishBy(episodes.length, startDate, endDate, days),
    [episodes.length, startDate, endDate, days],
  );
  const perDay = mode === "pace" ? perDayPick : (deadlinePace ?? 0);
  const schedule = useMemo(
    () => buildSchedule(episodes, startDate, days, Math.max(perDay, 1)),
    [episodes, startDate, days, perDay],
  );
  const lastDay = schedule[schedule.length - 1];
  const busiest = Math.max(0, ...schedule.map((d) => totalMinutes(d.items)));

  const toggleDay = (day: number) => {
    triggerHaptic("selection");
    setDays((current) =>
      current.includes(day) ? current.filter((d) => d !== day) : [...current, day],
    );
  };

  const save = () => {
    if (!data || schedule.length === 0) return;
    triggerHaptic("medium");
    savePlan(activeProfile?.id, {
      id: `${id}-${Date.now()}`,
      mediaId: id,
      title: data.show.name ?? "Series",
      posterPath: data.show.poster_path,
      startDate,
      days,
      perDay,
      episodes,
      done: [],
      createdAt: Date.now(),
    });
    void navigate({ to: "/calendar" });
  };

  const field =
    "h-12 w-full rounded-2xl border border-foreground/15 bg-surface px-4 text-base outline-none focus:border-primary";
  const label = "mb-2 block text-sm font-semibold text-foreground/80";

  if (cinema) {
    return (
      <CinemaPlan
        loading={isLoading}
        error={isError}
        nothingAired={Boolean(data) && episodes.length === 0}
        show={data ? { name: data.show.name, posterPath: data.show.poster_path } : null}
        episodes={episodes}
        unaired={data?.unaired ?? 0}
        startDate={startDate}
        onStartDate={setStartDate}
        days={days}
        onToggleDay={toggleDay}
        mode={mode}
        onMode={setMode}
        perDayPick={perDayPick}
        onPerDayPick={setPerDayPick}
        endDate={endDate}
        onEndDate={setEndDate}
        perDay={perDay}
        schedule={schedule}
        busiest={busiest}
        onSave={save}
      />
    );
  }

  return (
    <PageShell title={t("Plan to watch")} width="max-w-3xl">
      {isLoading && (
        <p className="px-5 py-10 text-sm text-muted-foreground">{t("Loading episodes…")}</p>
      )}
      {isError && (
        <StateMessage title={t("Couldn't load this series")} text="Please try again in a moment." />
      )}
      {data && episodes.length === 0 && (
        <StateMessage
          icon={CalendarDays}
          title={t("No episodes to plan yet")}
          text="None of this series' episodes have aired."
        />
      )}
      {data && episodes.length > 0 && (
        <div className="space-y-6 px-5 pb-10 pt-3 desk:px-2 desk:pt-6">
          <div className="flex items-center gap-4">
            {posterUrl(data.show.poster_path) && (
              <img
                src={posterUrl(data.show.poster_path) ?? ""}
                alt=""
                className="h-24 w-16 rounded-xl object-cover"
              />
            )}
            <div className="min-w-0">
              <h2 className="truncate font-display text-xl font-bold desk:text-3xl">
                {data.show.name}
              </h2>
              <p className="text-sm text-muted-foreground">
                {episodes.length} episodes · {formatMinutes(totalMinutes(episodes))} in total
                {data.unaired > 0 ? ` · ${data.unaired} not aired yet` : ""}
              </p>
            </div>
          </div>

          <div className="grid gap-5 desk:grid-cols-2">
            <div>
              <label className={label} htmlFor="plan-start">
                {t("Start on")}
              </label>
              <input
                id="plan-start"
                type="date"
                value={startDate}
                onChange={(e) => e.target.value && setStartDate(e.target.value)}
                className={field}
              />
            </div>

            <div>
              <span className={label}>{t("Watch on")}</span>
              <div className="flex flex-wrap gap-2">
                {ORDER.map((day) => (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={days.includes(day)}
                    onClick={() => toggleDay(day)}
                    className={`h-11 min-w-12 rounded-full border px-3 text-sm font-semibold transition active:scale-95 ${
                      days.includes(day)
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-foreground/15 text-foreground/80"
                    }`}
                  >
                    {WEEK[day]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <div className="mb-3 flex gap-2">
              {(
                [
                  ["pace", "Set my pace"],
                  ["deadline", "Finish by a date"],
                ] as const
              ).map(([value, text]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={mode === value}
                  onClick={() => setMode(value)}
                  className={`h-11 rounded-full px-5 text-sm font-semibold transition ${
                    mode === value
                      ? "bg-foreground/[0.12] shadow-[inset_0_0_0_1px_var(--border)]"
                      : "text-foreground/70"
                  }`}
                >
                  {text}
                </button>
              ))}
            </div>

            {mode === "pace" ? (
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  aria-label={t("Fewer episodes per day")}
                  onClick={() => setPerDayPick((n) => Math.max(1, n - 1))}
                  className="flex size-12 items-center justify-center rounded-full border border-foreground/15 active:scale-90"
                >
                  <Minus className="size-5" />
                </button>
                <p className="min-w-32 text-center text-lg font-bold">
                  {perDayPick} {perDayPick === 1 ? "episode" : "episodes"} / day
                </p>
                <button
                  type="button"
                  aria-label={t("More episodes per day")}
                  onClick={() => setPerDayPick((n) => Math.min(12, n + 1))}
                  className="flex size-12 items-center justify-center rounded-full border border-foreground/15 active:scale-90"
                >
                  <Plus className="size-5" />
                </button>
              </div>
            ) : (
              <div className="max-w-xs">
                <label className={label} htmlFor="plan-end">
                  {t("Finish by")}
                </label>
                <input
                  id="plan-end"
                  type="date"
                  min={startDate}
                  value={endDate}
                  onChange={(e) => e.target.value && setEndDate(e.target.value)}
                  className={field}
                />
              </div>
            )}
          </div>

          <div className="card-soft rounded-3xl p-5">
            {days.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t("Pick at least one day to watch on.")}
              </p>
            ) : perDay === 0 || !lastDay ? (
              <p className="text-sm text-muted-foreground">
                {t("That finish date has no watching days. Pick a later date or more days.")}
              </p>
            ) : (
              <>
                <p className="text-lg font-bold">
                  You'll finish on {formatDay(lastDay.date, { year: "numeric" })}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {schedule.length} watching days · {perDay} {perDay === 1 ? "episode" : "episodes"}{" "}
                  a day · up to {formatMinutes(busiest)} on your busiest day
                </p>
              </>
            )}
          </div>

          <button
            type="button"
            disabled={schedule.length === 0}
            onClick={save}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-primary text-base font-semibold text-primary-foreground transition active:scale-[0.98] disabled:opacity-40"
          >
            <CalendarDays className="size-5" />
            {t("Create watch calendar")}
          </button>
        </div>
      )}
    </PageShell>
  );
}
