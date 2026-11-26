import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Capacitor } from "@capacitor/core";
import type { LiveScoreMatch } from "./livescores";

/** The last non-empty list, so a blank or failed refresh never wipes the scores people are watching. */
let lastGood: { at: number; matches: LiveScoreMatch[] } | null = null;
const KEEP_MS = 5 * 60_000;

function scoresUrl(): string | null {
  if (!Capacitor.isNativePlatform()) return "/api/livescores";
  // The Android app has no server routes of its own: it reads them from the deployed site.
  const origin = import.meta.env["VITE_MUSIC_API_ORIGIN"] as string | undefined;
  return origin ? `${origin.replace(/\/$/, "")}/api/livescores` : null;
}

async function fetchLiveScores(): Promise<LiveScoreMatch[]> {
  const url = scoresUrl();
  if (!url) throw new Error("unavailable");
  const response = await fetch(url);
  if (!response.ok) throw new Error("unavailable");
  const body = (await response.json()) as { matches?: LiveScoreMatch[] };
  const matches = body.matches ?? [];
  if (matches.length > 0) {
    lastGood = { at: Date.now(), matches };
    return matches;
  }
  // Empty right after a good list is almost always a feed hiccup. Keep what was showing.
  if (lastGood && Date.now() - lastGood.at < KEEP_MS) return lastGood.matches;
  return matches;
}

function kickoff(iso: string): string {
  // Sportmonks sends "YYYY-MM-DD HH:mm:ss" in UTC.
  const date = new Date(`${iso.replace(" ", "T")}Z`);
  if (Number.isNaN(date.getTime())) return "";
  const time = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (date.toDateString() === new Date().toDateString()) return time;
  return `${date.toLocaleDateString([], { weekday: "short" })} ${time}`;
}

export function statusLabel(match: LiveScoreMatch): string {
  if (match.live) {
    if (match.status === "HT") return "HT";
    return match.minute !== null ? `${match.minute}'` : match.status;
  }
  if (match.status === "NS") return kickoff(match.startingAt);
  return match.status === "FT" || match.status === "AET" || match.status === "FT_PEN"
    ? "FT"
    : match.statusName;
}

export type LiveScoreLeague = {
  id: number;
  name: string;
  logo: string | null;
  matches: LiveScoreMatch[];
};

/** Football scores grouped by league, shared by the classic and the Cinema Sports pages. */
export function useLiveScores() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["football-livescores"],
    queryFn: fetchLiveScores,
    refetchInterval: 45_000,
    staleTime: 30_000,
    // A failed refresh keeps the scores already on screen; it only retries quietly.
    retry: 3,
    retryDelay: (attempt) => Math.min(2_000 * 2 ** attempt, 15_000),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
  });
  // Only a page that has never had scores shows the "unavailable" note.
  const showError = Boolean(error) && !data;

  const leagues = new Map<number, LiveScoreLeague>();
  for (const match of data ?? []) {
    const group = leagues.get(match.league.id) ?? { ...match.league, matches: [] };
    group.matches.push(match);
    leagues.set(match.league.id, group);
  }
  const liveCount = (data ?? []).filter((match) => match.live).length;
  return { isLoading, showError, leagues: [...leagues.values()], liveCount };
}
