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

/* ---------- livescore.com (public app feed) ---------- */

const toNumber = (value: unknown): number | null => {
  const parsed = typeof value === "string" ? Number.parseInt(value, 10) : num(value);
  return parsed === null || Number.isNaN(parsed) ? null : parsed;
};

/** "20261015190000" -> "2026-10-15 19:00:00" (the feed is asked for in UTC). */
function feedTime(value: unknown): string {
  const digits = String(value ?? "");
  if (!/^\d{14}$/.test(digits)) return "";
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)} ${digits.slice(8, 10)}:${digits.slice(10, 12)}:${digits.slice(12, 14)}`;
}

/**
 * Turns the livescore.com day feed ({ Stages: [{ Snm, Events: [...] }] }) into the same shape as the
 * Sportmonks list. Keeps matches that are live, start within six hours, or ended in the last three,
 * so the page is not buried under a whole day of fixtures.
 */
export function normalizeLivescoreCom(payload: unknown, now = Date.now()): LiveScoreMatch[] {
  const matches: LiveScoreMatch[] = [];
  for (const stage of arr(obj(payload)["Stages"])) {
    const league = {
      id: toNumber(stage["Sid"]) ?? 0,
      name: [str(stage["Cnm"]), str(stage["Snm"])].filter(Boolean).join(" · ") || "Football",
      logo: null,
    };
    for (const event of arr(stage["Events"])) {
      const id = toNumber(event["Eid"]);
      const homeRaw = arr(event["T1"])[0];
      const awayRaw = arr(event["T2"])[0];
      if (id === null || !homeRaw || !awayRaw) continue;

      const eps = (str(event["Eps"]) ?? "NS").trim();
      const clock = /^(\d+)(?:\+\d+)?'?$/.exec(eps);
      const finished = ["FT", "AET", "AP", "Pen"].includes(eps);
      const notStarted = eps === "NS" || eps === "";
      const halfTime = eps === "HT";
      const live = Boolean(clock) || halfTime || eps === "ET" || eps === "Pen";
      const startingAt = feedTime(event["Esd"]);
      const startMs = Date.parse(`${startingAt.replace(" ", "T")}Z`);
      if (!live) {
        if (Number.isNaN(startMs)) continue;
        if (notStarted && (startMs < now - 30 * 60_000 || startMs > now + 6 * 3_600_000)) continue;
        if (finished && startMs < now - 3 * 3_600_000 - 2 * 3_600_000) continue;
        if (!notStarted && !finished) continue; // postponed, cancelled…
      }
      const goals = (value: unknown) => (notStarted ? null : toNumber(value));
      matches.push({
        id,
        league,
        startingAt,
        status: live ? (halfTime ? "HT" : "LIVE") : finished ? "FT" : "NS",
        statusName: eps,
        live,
        minute: clock ? Number.parseInt(clock[1] ?? "0", 10) : null,
        home: {
          id: toNumber(homeRaw["ID"]) ?? 0,
          name: str(homeRaw["Nm"]) ?? "Home",
          logo: null,
          goals: goals(event["Tr1"]),
        },
        away: {
          id: toNumber(awayRaw["ID"]) ?? 0,
          name: str(awayRaw["Nm"]) ?? "Away",
          logo: null,
          goals: goals(event["Tr2"]),
        },
      });
    }
  }
  return matches
    .sort((a, b) => Number(b.live) - Number(a.live) || a.startingAt.localeCompare(b.startingAt))
    .slice(0, 150);
}

/* ---------- football-data.org (v4 /matches) ---------- */

/**
 * Turns football-data.org's `matches` list into the shared shape. Keeps live games plus games that
 * start within 48 hours or finished within the last five hours. Postponed and cancelled games are left out.
 */
export function normalizeFootballData(payload: unknown, now = Date.now()): LiveScoreMatch[] {
  const matches: LiveScoreMatch[] = [];
  for (const raw of arr(obj(payload)["matches"])) {
    const id = num(raw["id"]);
    const homeRaw = obj(raw["homeTeam"]);
    const awayRaw = obj(raw["awayTeam"]);
    if (id === null || num(homeRaw["id"]) === null || num(awayRaw["id"]) === null) continue;

    const status = str(raw["status"]) ?? "";
    const notStarted = status === "SCHEDULED" || status === "TIMED";
    const paused = status === "PAUSED";
    const live =
      status === "IN_PLAY" || paused || status === "EXTRA_TIME" || status === "PENALTY_SHOOTOUT";
    const finished = status === "FINISHED" || status === "AWARDED";
    if (!notStarted && !live && !finished) continue;

    const startingAt = (str(raw["utcDate"]) ?? "").replace("T", " ").replace("Z", "");
    const startMs = Date.parse(`${startingAt.replace(" ", "T")}Z`);
    if (!live) {
      if (Number.isNaN(startMs)) continue;
      if (notStarted && (startMs < now - 30 * 60_000 || startMs > now + 48 * 3_600_000)) continue;
      if (finished && startMs < now - 5 * 3_600_000) continue;
    }

    const score = obj(obj(raw["score"])["fullTime"]);
    const competition = obj(raw["competition"]);
    const goals = (side: "home" | "away") => (notStarted ? null : num(score[side]));
    matches.push({
      id,
      league: {
        id: num(competition["id"]) ?? 0,
        name: str(competition["name"]) ?? "Football",
        logo: str(competition["emblem"]),
      },
      startingAt,
      status: paused ? "HT" : live ? "LIVE" : finished ? "FT" : "NS",
      statusName: status,
      live,
      minute: live && !paused ? num(raw["minute"]) : null,
      home: {
        id: num(homeRaw["id"]) ?? 0,
        name: str(homeRaw["shortName"]) ?? str(homeRaw["name"]) ?? "Home",
        logo: str(homeRaw["crest"]),
        goals: goals("home"),
      },
      away: {
        id: num(awayRaw["id"]) ?? 0,
        name: str(awayRaw["shortName"]) ?? str(awayRaw["name"]) ?? "Away",
        logo: str(awayRaw["crest"]),
        goals: goals("away"),
      },
    });
  }
  return matches
    .sort((a, b) => Number(b.live) - Number(a.live) || a.startingAt.localeCompare(b.startingAt))
    .slice(0, 150);
}
