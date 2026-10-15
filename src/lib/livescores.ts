/** Football live scores from Sportmonks, trimmed to what the Sports page shows. */

export type LiveScoreTeam = { id: number; name: string; logo: string | null; goals: number | null };

export type LiveScoreMatch = {
  id: number;
  league: { id: number; name: string; logo: string | null };
  startingAt: string;
  /** "NS" not started, "1H", "HT", "2H", "FT", "ET", "PEN", … straight from Sportmonks. */
  status: string;
  statusName: string;
  live: boolean;
  /** Minute on the clock while a half is running. */
  minute: number | null;
  home: LiveScoreTeam;
  away: LiveScoreTeam;
};

type Raw = Record<string, unknown>;
const obj = (value: unknown): Raw => (value && typeof value === "object" ? (value as Raw) : {});
const arr = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : []);
const str = (value: unknown): string | null => (typeof value === "string" ? value : null);
const num = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

const LIVE_STATES = new Set([
  "1H",
  "2H",
  "HT",
  "ET",
  "BREAK",
  "ET-BREAK",
  "PEN_BREAK",
  "PEN",
  "INT",
  "LIVE",
  "AET-LIVE",
]);

/** Turns the raw Sportmonks `livescores` response into a small, stable list. */
export function normalizeLiveScores(payload: unknown): LiveScoreMatch[] {
  const matches: LiveScoreMatch[] = [];
  for (const raw of arr(obj(payload)["data"])) {
    const id = num(raw["id"]);
    const participants = arr(raw["participants"]);
    const homeRaw = participants.find((p) => obj(p["meta"])["location"] === "home");
    const awayRaw = participants.find((p) => obj(p["meta"])["location"] === "away");
    if (id === null || !homeRaw || !awayRaw) continue;

    const goalsFor = (participantId: number | null) => {
      const current = arr(raw["scores"]).filter(
        (score) => score["description"] === "CURRENT" && score["participant_id"] === participantId,
      );
      const last = current[current.length - 1];
      return last ? num(obj(last["score"])["goals"]) : null;
    };
    const team = (team: Raw): LiveScoreTeam => ({
      id: num(team["id"]) ?? 0,
      name: str(team["name"]) ?? "Unknown",
      logo: str(team["image_path"]),
      goals: goalsFor(num(team["id"])),
    });

    const state = obj(raw["state"]);
    const status = str(state["short_name"]) ?? "NS";
    const ticking = arr(raw["periods"]).find((period) => period["ticking"] === true);
    const league = obj(raw["league"]);
    matches.push({
      id,
      league: {
        id: num(league["id"]) ?? 0,
        name: str(league["name"]) ?? "Football",
        logo: str(league["image_path"]),
      },
      startingAt: str(raw["starting_at"]) ?? "",
      status,
      statusName: str(state["name"]) ?? status,
      live: LIVE_STATES.has(status),
      minute: ticking ? num(ticking["minutes"]) : null,
      home: team(homeRaw),
      away: team(awayRaw),
    });
  }
  // Live games first, then by kick-off time.
  return matches.sort(
    (a, b) => Number(b.live) - Number(a.live) || a.startingAt.localeCompare(b.startingAt),
  );
}
