import {
  createFileRoute,
  Link,
  useNavigate,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  Film,
  Play,
  Share2,
  ShieldAlert,
  Star,
} from "lucide-react";
import { WatchlistIcon } from "@/components/WatchlistIcon";
import { tmdbFetch } from "../lib/tmdb-client";
import {
  addToWatchlist,
  loadHistory,
  loadResumeWatching,
  loadWatchlist,
  removeFromHistory,
  removeFromWatchlist,
  recordWatch,
  getLastEpisode,
  type LibraryEntry,
} from "../lib/library-supabase";
import {
  canAccessAdultContent,
  isMatureTitle,
  toMediaKind,
  usesDeviceLibrary,
} from "../lib/library";
import { registerOverlayClose } from "../lib/overlay";
import { triggerHaptic } from "../lib/haptics";
import { StreamPlayerModal } from "../components/StreamPlayerModal";
import { CinemaAddonStreams } from "../components/cinema/CinemaAddonStreams";
import { useNativePlayerEnabled } from "../lib/native-player";
import { PinGateSheet } from "../components/PinGateSheet";
import { PosterRail, SectionBar } from "../components/browse";
import { DesktopTitleView } from "../components/desktop/DesktopTitleView";
import { CinemaTitle } from "../components/cinema/CinemaTitle";
import { CinemaDesktopTitle } from "../components/cinema/CinemaDesktopTitle";
import { useCinemaDesktop, useCinemaSkin } from "../lib/skin";
import { useAllowMature } from "../lib/mature";
import { useProfiles } from "../lib/profiles-supabase";
import { useTranslation } from "../lib/i18n";
import { isTitleAllowedForProfile, useProfileSettings } from "../lib/settings-supabase";
import { applyBrowseFilters, titlesFromRows, type TmdbRow } from "../lib/tmdb-browse";

export const Route = createFileRoute("/title/$id/$type")({
  ssr: false,
  // `?play=1` (from Continue Watching) opens the player straight away.
  validateSearch: (
    search: Record<string, unknown>,
  ): { play?: boolean | undefined; s?: number | undefined; e?: number | undefined } => {
    const whole = (value: unknown) => {
      const n = Number(value);
      return Number.isInteger(n) && n >= 1 && n < 10000 ? n : undefined;
    };
    return {
      play:
        search["play"] === true || search["play"] === "true" || search["play"] === 1
          ? true
          : undefined,
      // A specific episode to open (from the watch calendar); wins over "last watched".
      s: whole(search["s"]),
      e: whole(search["e"]),
    };
  },
  component: TitleDetailsPage,
  errorComponent: TitleErrorComponent,
});

type TFunction = ReturnType<typeof useTranslation>["t"];

const PRIMARY_SERVER = "vidfast";
const IMAGE_BASE = "https://image.tmdb.org/t/p";

function TitleErrorComponent({ error, reset }: ErrorComponentProps) {
  const { t } = useTranslation();
  return (
    <div className="app-canvas flex min-h-screen flex-col items-center justify-center px-6 text-center text-foreground">
      <div className="mb-5 flex size-20 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Film className="size-10" strokeWidth={1.6} />
      </div>
      <h1 className="font-display text-2xl font-bold">{t("Unable to load title")}</h1>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">
        {error instanceof Error ? error.message : t("Something went wrong loading this title.")}
      </p>
      <div className="mt-8 flex w-full max-w-xs flex-col gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="flex h-14 items-center justify-center rounded-full bg-primary text-base font-semibold text-primary-foreground transition active:scale-[0.98]"
        >
          {t("Try again")}
        </button>
        <Link
          to="/"
          className="card-soft flex h-14 items-center justify-center rounded-full text-base font-semibold transition active:scale-[0.98]"
        >
          {t("Go home")}
        </Link>
      </div>
    </div>
  );
}

type Detail = {
  id: number;
  title?: string;
  name?: string;
  overview?: string;
  backdrop_path?: string | null;
  poster_path?: string | null;
  genres?: { id: number; name: string }[];
  runtime?: number | null;
  episode_run_time?: number[];
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  vote_count?: number;
  adult?: boolean;
  maturity_rating?: string;
  kid_friendly?: boolean;
  number_of_seasons?: number;
  number_of_episodes?: number;
  credits?: {
    cast?: { id: number; name: string; character?: string; profile_path?: string | null }[];
    crew?: { id: number; name: string; job: string }[];
  };
  recommendations?: { results?: TmdbRow[] };
  similar?: { results?: TmdbRow[] };
};

async function fetchDetails(id: string, type: string): Promise<Detail> {
  return tmdbFetch<Detail>(`${type === "tv" ? "tv" : "movie"}/${encodeURIComponent(id)}`, {
    append_to_response: "credits,recommendations,similar",
  });
}

type Season = { season_number: number; episode_count: number; name: string };
type Episode = {
  episode_number: number;
  name: string;
  overview?: string;
  still_path?: string | null;
  air_date?: string | null;
};

async function fetchSeason(id: string, season: number): Promise<{ episodes: Episode[] }> {
  return tmdbFetch<{ episodes: Episode[] }>(`tv/${encodeURIComponent(id)}/season/${season}`);
}

function formatRuntime(minutes: number, t: TFunction) {
  if (minutes < 60) return t("{minutes} min", { minutes });
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? t("{hours}h {minutes}m", { hours, minutes: rest }) : t("{hours}h", { hours });
}

function formatDate(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

/** Round glass button that floats over the hero artwork. */
function FloatingButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="pointer-events-auto flex size-11 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-xl transition hover:bg-black/60 active:scale-90"
    >
      {children}
    </button>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-5 py-4">
      <p className="eyebrow">{label}</p>
      <p className="mt-1.5 text-[15px] font-medium leading-snug text-foreground">{value}</p>
    </div>
  );
}

function TitleDetailsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id, type } = Route.useParams();
  const mediaType = toMediaKind(type);
  const { activeProfile } = useProfiles();
  const kidsOnly = activeProfile?.isKids === true;
  const { settings: activeProfileSettings } = useProfileSettings(activeProfile?.id);
  const cinema = useCinemaSkin();
  const cinemaDesktop = useCinemaDesktop();

  const { data, isLoading, isError } = useQuery({
    queryKey: ["title-details", id, mediaType],
    queryFn: () => fetchDetails(id, mediaType),
  });

  const nativePlayerOn = useNativePlayerEnabled();
  const [addonPicker, setAddonPicker] = useState<{
    episode?: number;
    autoplayAddonId?: string;
    resume?: boolean;
  } | null>(null);
  const [selectedSeason, setSelectedSeason] = useState(1);
  const [selectedEpisode, setSelectedEpisode] = useState(1);
  // The episode this profile opened last, offered again as "Resume".
  const [lastWatched, setLastWatched] = useState<{ season: number; episode: number } | null>(null);
  const [lastResolved, setLastResolved] = useState(false);
  const search = Route.useSearch();
  const autoPlayRequested = search.play === true;
  const requested = useRef({ s: search.s, e: search.e });
  requested.current = { s: search.s, e: search.e };
  const autoPlayed = useRef(false);
  const [saved, setSaved] = useState(false);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [activePlayer, setActivePlayer] = useState<{
    key: string;
    episode?: number | undefined;
  } | null>(null);
  const [activeTab, setActiveTab] = useState<"episodes" | "details" | "cast">(
    mediaType === "tv" ? "episodes" : "details",
  );

  // 18+ PIN gate state
  const [pinGateOpen, setPinGateOpen] = useState(false);
  // Bypass refresh counter (toggled by PinGateSheet onSuccess so we re-read canAccessAdultContent)
  const [bypassTick, setBypassTick] = useState(0);

  const isMature = useMemo(() => {
    if (!data) return false;
    return isMatureTitle({
      ...(data.title ? { title: data.title } : {}),
      ...(data.name ? { name: data.name } : {}),
      ...(data.overview ? { overview: data.overview } : {}),
      genres: (data.genres ?? []).map((g) => g.name),
      rating: String(data.vote_average ?? 0),
      ...(data.vote_average === undefined ? {} : { voteAverage: data.vote_average }),
    });
  }, [data]);

  const kidAllowed =
    !kidsOnly ||
    Boolean(
      data &&
      !data.adult &&
      (data.kid_friendly === true ||
        (data.genres ?? []).some((genre) => [16, 10751, 10762].includes(genre.id))),
    );
  const profileTitleAllowed =
    !activeProfileSettings ||
    !data ||
    isTitleAllowedForProfile(activeProfileSettings, {
      id,
      mediaType,
      kidFriendly: (data.genres ?? []).some((genre) => [16, 10751, 10762].includes(genre.id)),
      ...(data.adult === undefined ? {} : { adult: data.adult }),
      ...(data.vote_average === undefined ? {} : { rating: data.vote_average }),
    });

  useEffect(() => {
    if (data && ((!kidAllowed && kidsOnly) || !profileTitleAllowed)) void navigate({ to: "/" });
  }, [data, kidAllowed, kidsOnly, navigate, profileTitleAllowed]);

  // If PIN is configured and session is bypassed -> allow access.
  // This re-checks whenever bypassTick changes (after a successful PinGateSheet)
  const allowed = !isMature || canAccessAdultContent();

  // Auto-open the PIN gate when a mature title is loaded AND the session isn't bypassed
  useEffect(() => {
    if (!data) return;
    if (isMature && !canAccessAdultContent()) {
      setPinGateOpen(true);
    } else {
      setPinGateOpen(false);
    }
  }, [data, isMature, bypassTick]);

  // "More like this" links back into this same route, which keeps the component
  // mounted, so start each title from a clean slate and the top of the page.
  useEffect(() => {
    setSelectedSeason(1);
    setSelectedEpisode(1);
    setOverviewOpen(false);
    setActivePlayer(null);
    setActiveTab(mediaType === "tv" ? "episodes" : "details");
    setLastWatched(null);
    setLastResolved(mediaType !== "tv");
    window.scrollTo(0, 0);

    if (mediaType !== "tv") return;
    let current = true;
    void getLastEpisode(id)
      .then((last) => {
        if (!current) return;
        const { s, e } = requested.current;
        if (s && e) {
          setSelectedSeason(s);
          setSelectedEpisode(e);
          if (last) setLastWatched(last);
          return;
        }
        if (!last) return;
        setLastWatched(last);
        setSelectedSeason(last.season);
        setSelectedEpisode(last.episode);
      })
      .catch(() => undefined)
      .finally(() => {
        if (current) setLastResolved(true);
      });
    return () => {
      current = false;
    };
  }, [id, mediaType]);

  const allowMature = useAllowMature();
  const moreLikeThis = useMemo(() => {
    if (!data) return [];
    const recommended = data.recommendations?.results ?? [];
    const rows = recommended.length > 0 ? recommended : (data.similar?.results ?? []);
    const titles = applyBrowseFilters(titlesFromRows(rows, mediaType), {
      allowMature,
      kidsOnly,
    });
    return titles
      .filter(
        (title) =>
          String(title.id) !== id &&
          (!activeProfileSettings ||
            isTitleAllowedForProfile(activeProfileSettings, {
              id: title.id,
              mediaType: title.type,
              ...(title.rating === undefined ? {} : { rating: title.rating }),
            })),
      )
      .slice(0, 12);
  }, [data, mediaType, allowMature, kidsOnly, id, activeProfileSettings]);

  useEffect(() => {
    if (!activePlayer) {
      registerOverlayClose(null);
      return;
    }
    const close = () => setActivePlayer(null);
    registerOverlayClose(close);
    return () => registerOverlayClose(null);
  }, [activePlayer]);

  useEffect(() => {
    let active = true;
    void loadWatchlist().then((result) => {
      if (!active || result.status !== "ready") return;
      setSaved(result.items.some((item) => item.mediaId === id && item.mediaType === mediaType));
    });
    return () => {
      active = false;
    };
  }, [id, mediaType]);

  const seasons = useMemo<Season[]>(
    () =>
      Array.from({ length: data?.number_of_seasons ?? 0 }, (_, index) => ({
        season_number: index + 1,
        episode_count: 0,
        name: `Season ${index + 1}`,
      })),
    [data?.number_of_seasons],
  );

  const { data: seasonData, isLoading: episodesLoading } = useQuery({
    queryKey: ["title-season", id, selectedSeason],
    queryFn: () => fetchSeason(id, selectedSeason),
    enabled: mediaType === "tv",
    staleTime: 1000 * 60 * 30,
  });

  const episodes = seasonData?.episodes ?? [];

  const handleShare = async (): Promise<"shared" | "copied" | "none"> => {
    triggerHaptic("light");
    if (!data) return "none";
    if (navigator.share) {
      try {
        await navigator.share({
          title: data.title ?? data.name ?? t("Untitled"),
          text: t("Check out {title} on STREAM+", {
            title: data.title ?? data.name ?? t("Untitled"),
          }),
          url: window.location.href,
        });
        return "shared";
      } catch {
        // User cancelled or unsupported
        return "none";
      }
    }
    // Desktop browsers without the share sheet: copy the link instead.
    try {
      await navigator.clipboard.writeText(window.location.href);
      return "copied";
    } catch {
      return "none";
    }
  };

  // Opened from "Continue Watching": start playing once the title and the last episode are known.
  useEffect(() => {
    if (!autoPlayRequested || autoPlayed.current || !data || !lastResolved) return;
    if (isMature && !canAccessAdultContent()) return;
    autoPlayed.current = true;
    // "Use my own add-ons": Continue Watching opens the add-on source picker, not a regular server.
    if (nativePlayerOn) {
      setAddonPicker(
        mediaType === "tv" ? { episode: selectedEpisode, resume: true } : { resume: true },
      );
      return;
    }
    setActivePlayer({
      key: PRIMARY_SERVER,
      episode: mediaType === "tv" ? selectedEpisode : undefined,
    });
  }, [
    nativePlayerOn,
    autoPlayRequested,
    data,
    lastResolved,
    isMature,
    mediaType,
    selectedEpisode,
    bypassTick,
  ]);

  if (isLoading && cinema) {
    return (
      <div className="min-h-screen bg-black pb-36" aria-hidden="true">
        <div className="mx-auto max-w-xl">
          <div className="aspect-[0.86] animate-pulse rounded-b-[40px] bg-white/[0.07]" />
          <div className="space-y-5 px-5 pt-6">
            <div className="h-14 animate-pulse rounded-full bg-white/[0.07]" />
            <div className="space-y-2.5">
              <div className="h-3.5 w-full animate-pulse rounded-full bg-white/[0.07]" />
              <div className="h-3.5 w-11/12 animate-pulse rounded-full bg-white/[0.07]" />
              <div className="h-3.5 w-3/4 animate-pulse rounded-full bg-white/[0.07]" />
            </div>
            <div className="h-14 animate-pulse rounded-full bg-white/[0.07]" />
          </div>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="app-canvas min-h-screen pb-28 text-foreground desk:pb-12">
        {/* Desktop and TV skeleton: hero card, tabs, episode cards */}
        <div className="hidden desk:block" aria-hidden="true">
          <div className="skeleton mx-5 mt-5 h-[36rem] rounded-[2rem]" />
          <div className="mx-5 mt-8 space-y-6">
            <div className="flex gap-2">
              <div className="skeleton h-11 w-28 rounded-full" />
              <div className="skeleton h-11 w-24 rounded-full" />
              <div className="skeleton h-11 w-24 rounded-full" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="card-soft flex gap-4 rounded-[1.5rem] p-3">
                  <div className="skeleton aspect-video w-52 shrink-0 rounded-2xl" />
                  <div className="flex-1 space-y-3 py-2">
                    <div className="skeleton h-3 w-1/3 rounded" />
                    <div className="skeleton h-4 w-3/4 rounded" />
                    <div className="skeleton h-3 w-full rounded" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Floating buttons skeleton */}
        <div className="fixed inset-x-0 top-0 z-30 flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] desk:hidden">
          <div className="skeleton size-11 rounded-full" />
          <div className="skeleton size-11 rounded-full" />
        </div>

        {/* Hero skeleton */}
        <div className="skeleton aspect-[16/11] max-h-[460px] w-full sm:aspect-[21/9] desk:hidden" />

        <div className="relative z-10 mx-auto -mt-10 max-w-3xl space-y-5 px-4 desk:hidden">
          <div className="card-soft space-y-4 rounded-3xl p-5">
            <div className="skeleton h-8 w-3/4 rounded-xl" />
            <div className="flex gap-2">
              <div className="skeleton h-6 w-14 rounded-full" />
              <div className="skeleton h-6 w-12 rounded-full" />
              <div className="skeleton h-6 w-16 rounded-full" />
            </div>
            <div className="skeleton h-14 w-full rounded-full" />
            <div className="space-y-2">
              <div className="skeleton h-3 w-full rounded" />
              <div className="skeleton h-3 w-11/12 rounded" />
              <div className="skeleton h-3 w-4/5 rounded" />
            </div>
          </div>
          <div className="skeleton h-12 w-full rounded-full" />
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="card-soft flex gap-3 rounded-2xl p-3">
              <div className="skeleton aspect-video w-32 shrink-0 rounded-xl" />
              <div className="flex-1 space-y-2 py-1">
                <div className="skeleton h-3 w-3/4 rounded" />
                <div className="skeleton h-2 w-1/2 rounded" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (data && ((!kidAllowed && kidsOnly) || !profileTitleAllowed)) return null;

  if (isError || !data) {
    return (
      <div className="app-canvas grid min-h-screen place-items-center px-6 text-center text-foreground">
        <div>
          <div className="mx-auto mb-5 flex size-20 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Film className="size-10" strokeWidth={1.6} />
          </div>
          <p className="font-display text-2xl font-bold">{t("Title unavailable")}</p>
          <Link
            to="/"
            className="mt-6 inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition active:scale-95"
          >
            <ArrowLeft className="size-4" /> {t("Return to Home")}
          </Link>
        </div>
      </div>
    );
  }

  const name = data.title ?? data.name ?? t("Untitled");
  const libraryEntry = {
    mediaId: id,
    mediaType,
    title: name,
    posterPath: data.poster_path,
  };

  const goBack = () => {
    triggerHaptic("light");
    window.history.back();
  };

  const toggleSaved = async () => {
    triggerHaptic("light");
    const next = !saved;
    setSaved(next);
    const ok = next ? await addToWatchlist(libraryEntry) : await removeFromWatchlist(libraryEntry);
    if (!ok) setSaved(!next);
  };

  const play = (episode?: number) => {
    triggerHaptic("medium");
    const playing = episode ?? selectedEpisode;
    void recordWatch(
      mediaType === "tv"
        ? { ...libraryEntry, season: selectedSeason, episode: playing }
        : libraryEntry,
    );
    if (mediaType === "tv") setLastWatched({ season: selectedSeason, episode: playing });
    // "Use my own add-ons" switch: pick a source from the viewer's add-ons instead.
    if (nativePlayerOn) {
      setAddonPicker(episode === undefined ? {} : { episode });
      return;
    }
    setActivePlayer({ key: PRIMARY_SERVER, episode });
  };

  if (isMature && !allowed) {
    return (
      <div
        className={`relative min-h-screen pb-24 ${cinema ? "bg-black text-white" : "app-canvas text-foreground"}`}
      >
        {/* Hinted blurred backdrop so user glimpses the content (but can't read) */}
        {data.backdrop_path ? (
          <div
            aria-hidden
            className="absolute inset-0 h-[55vh] w-full bg-cover bg-top opacity-70 blur-2xl brightness-50"
            style={{
              backgroundImage: `url(${IMAGE_BASE}/w780${data.backdrop_path})`,
            }}
          />
        ) : null}

        {/* On desktop and TV the sidebar sits above this bar, so start the button right of it. */}
        <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex items-center px-4 pt-[max(0.75rem,env(safe-area-inset-top))] desk:pl-[calc(var(--desk-sidebar-w)+1.5rem)] desk:pt-6">
          <FloatingButton label={t("Back")} onClick={goBack}>
            <ArrowLeft className="size-5" strokeWidth={1.8} />
          </FloatingButton>
        </div>

        <main className="relative z-10 flex min-h-[calc(100vh-5rem)] flex-col items-center justify-center px-5 pb-12 pt-24 text-center">
          <div
            className={`w-full max-w-md p-7 ${cinema ? "rounded-[32px] bg-[#121212]" : "card-soft rounded-3xl"}`}
          >
            <div
              className={`mx-auto flex size-20 items-center justify-center rounded-full ${cinema ? "bg-white/10 text-white" : "bg-primary/10 text-primary"}`}
            >
              <ShieldAlert className="size-10" strokeWidth={1.6} />
            </div>
            <h1 className="mt-5 font-display text-2xl font-extrabold tracking-tight">
              {t("18+ PIN required")}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {t(
                "“{name}” has been flagged as mature (18+) content. To continue you need to enter the access PIN.",
                { name },
              )}
            </p>

            <div className="mt-7 flex flex-col gap-3">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("light");
                  setPinGateOpen(true);
                }}
                className={`flex h-14 items-center justify-center rounded-full text-base font-semibold transition active:scale-[0.98] ${cinema ? "bg-white text-black" : "bg-primary text-primary-foreground"}`}
              >
                {t("Enter 18+ PIN")}
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("light");
                  void navigate({ to: "/" });
                }}
                className={`flex h-14 items-center justify-center rounded-full text-base font-semibold transition active:scale-[0.98] ${cinema ? "bg-white/[0.09]" : "bg-foreground/[0.07]"}`}
              >
                {t("Return to Home")}
              </button>
            </div>

            <Link
              to="/profile"
              onClick={() => triggerHaptic("light")}
              className="mt-5 inline-flex min-h-11 items-center text-sm font-semibold text-muted-foreground hover:text-foreground"
            >
              {t("Manage PIN settings")}
            </Link>
          </div>
        </main>

        <PinGateSheet
          open={pinGateOpen}
          mode="verify"
          context={t("Enter your 4–8 digit access PIN to view this mature title.")}
          onOpenChange={(open) => {
            setPinGateOpen(open);
            if (!open && canAccessAdultContent()) setBypassTick((n) => n + 1);
          }}
          onSuccess={() => {
            setPinGateOpen(false);
            setBypassTick((n) => n + 1);
          }}
        />
      </div>
    );
  }

  const year = (data.release_date ?? data.first_air_date ?? "").slice(0, 4);
  const resuming =
    lastWatched?.season === selectedSeason && lastWatched.episode === selectedEpisode;
  const tvPlayLabel =
    type === "tv"
      ? resuming
        ? t("Resume S{season} E{episode}", { season: selectedSeason, episode: selectedEpisode })
        : t("Play S{season} E{episode}", { season: selectedSeason, episode: selectedEpisode })
      : t("Play now");
  const lastEpisodeInSeason = lastWatched?.season === selectedSeason ? lastWatched.episode : null;
  const runtime = data.runtime ?? data.episode_run_time?.[0];
  const hasRating = typeof data.vote_average === "number" && data.vote_average > 0;
  const rating = hasRating ? data.vote_average!.toFixed(1) : "";
  const directors =
    data.credits?.crew
      ?.filter((person) => person.job === "Director" || person.job === "Executive Producer")
      .slice(0, 3) ?? [];
  const cast = data.credits?.cast?.slice(0, 10) ?? [];
  const heroPath = data.backdrop_path ?? data.poster_path;
  const overview = data.overview || t("No overview available for this title.");
  const longOverview = overview.length > 180;
  const lengthLabel = runtime
    ? formatRuntime(runtime, t)
    : type === "tv" && data.number_of_seasons
      ? data.number_of_seasons === 1
        ? t("{count} Season", { count: data.number_of_seasons })
        : t("{count} Seasons", { count: data.number_of_seasons })
      : "";

  const tabs: { id: "episodes" | "cast" | "details"; label: string }[] = [
    ...(mediaType === "tv" ? [{ id: "episodes" as const, label: t("Episodes") }] : []),
    { id: "cast", label: t("Cast") },
    { id: "details", label: t("Details") },
  ];

  const releaseLabel = formatDate(data.release_date ?? data.first_air_date);
  const seasonsValue = data.number_of_seasons
    ? (() => {
        const seasonsText =
          data.number_of_seasons === 1
            ? t("{count} season", { count: data.number_of_seasons })
            : t("{count} seasons", { count: data.number_of_seasons });
        return data.number_of_episodes
          ? t("{seasons} · {count} episodes", {
              seasons: seasonsText,
              count: data.number_of_episodes,
            })
          : seasonsText;
      })()
    : "";
  const infoUnavailable = t("Information not available");
  const detailRows: { label: string; value: string }[] = [
    ...(releaseLabel ? [{ label: t("Release date"), value: releaseLabel }] : []),
    ...(mediaType === "tv" && data.number_of_seasons
      ? [{ label: t("Seasons"), value: seasonsValue }]
      : []),
    ...(runtime ? [{ label: t("Runtime"), value: formatRuntime(runtime, t) }] : []),
    ...(data.genres && data.genres.length > 0
      ? [{ label: t("Genres"), value: data.genres.map((genre) => genre.name).join(", ") }]
      : []),
    {
      label: t("Directors / Creators"),
      value: directors.map((d) => d.name).join(", ") || infoUnavailable,
    },
    ...(hasRating ? [{ label: t("Rating"), value: t("{rating} / 10 on TMDB", { rating }) }] : []),
  ];

  // The player and the PIN sheet are the same for both skins.
  const overlays = (
    <>
      {/* Redesigned Stream Player Modal */}
      {activePlayer && (
        <StreamPlayerModal
          id={id}
          title={name}
          mediaType={mediaType}
          backdrop={data.backdrop_path ?? data.poster_path}
          season={selectedSeason}
          episode={activePlayer.episode ?? selectedEpisode}
          totalEpisodes={data.number_of_episodes ?? episodes.length}
          episodesList={episodes}
          onSelectEpisode={(epNumber) => {
            setSelectedEpisode(epNumber);
            setLastWatched({ season: selectedSeason, episode: epNumber });
            setActivePlayer({ key: activePlayer.key, episode: epNumber });
          }}
          close={() => setActivePlayer(null)}
          isSaved={saved}
          onToggleWatchlist={toggleSaved}
        />
      )}

      {addonPicker &&
        (() => {
          const current = addonPicker.episode ?? selectedEpisode;
          const upcoming =
            mediaType === "tv" ? episodes.find((e) => e.episode_number === current + 1) : undefined;
          return (
            <CinemaAddonStreams
              key={`${selectedSeason}-${current}`}
              tmdbId={id}
              mediaType={mediaType}
              title={name}
              {...(mediaType === "tv" ? { season: selectedSeason, episode: current } : {})}
              nextLabel={
                upcoming
                  ? `S${selectedSeason}E${upcoming.episode_number} · ${upcoming.name}`
                  : undefined
              }
              autoplayAddonId={addonPicker.autoplayAddonId}
              resume={addonPicker.resume === true}
              posterPath={data.poster_path}
              onClose={() => setAddonPicker(null)}
              onFallback={() => {
                setAddonPicker(null);
                setActivePlayer({ key: PRIMARY_SERVER, episode: addonPicker.episode });
              }}
              onProgress={(position, _duration, next) => {
                if (position > 5) {
                  void recordWatch(
                    mediaType === "tv"
                      ? { ...libraryEntry, season: selectedSeason, episode: current }
                      : libraryEntry,
                    Math.floor(position),
                  );
                }
                if (next?.playNext && upcoming) {
                  setSelectedEpisode(upcoming.episode_number);
                  setLastWatched({ season: selectedSeason, episode: upcoming.episode_number });
                  setAddonPicker({
                    episode: upcoming.episode_number,
                    autoplayAddonId: next.addonId,
                  });
                } else {
                  setAddonPicker(null);
                }
              }}
            />
          );
        })()}

      {/* PIN gate sheet — appears when mature content is opened without bypass */}
      <PinGateSheet
        open={pinGateOpen}
        mode="verify"
        context={t("Enter your 4–8 digit access PIN to view this mature title.")}
        onOpenChange={(open) => {
          setPinGateOpen(open);
          if (!open && canAccessAdultContent()) setBypassTick((n) => n + 1);
        }}
        onSuccess={() => {
          setPinGateOpen(false);
          setBypassTick((n) => n + 1);
        }}
      />
    </>
  );

  if (cinemaDesktop) {
    return (
      <main className="min-h-screen bg-black text-white">
        <CinemaDesktopTitle
          mediaId={id}
          name={name}
          mediaType={mediaType}
          imageBase={IMAGE_BASE}
          heroPath={heroPath}
          posterPath={data.poster_path}
          overview={overview}
          genres={(data.genres ?? []).map((genre) => genre.name)}
          year={year}
          rating={rating}
          maturityRating={data.maturity_rating}
          lengthLabel={lengthLabel}
          saved={saved}
          playLabel={tvPlayLabel}
          onPlay={() => play(type === "tv" ? selectedEpisode : undefined)}
          onToggleSaved={() => void toggleSaved()}
          {...(mediaType === "tv"
            ? { onPlan: () => void navigate({ to: "/calendar/plan/$id", params: { id } }) }
            : {})}
          onBack={goBack}
          onShare={handleShare}
          tabs={tabs}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          seasons={seasons.map((season) => season.season_number)}
          selectedSeason={selectedSeason}
          onSelectSeason={(season) => {
            setSelectedSeason(season);
            setSelectedEpisode(1);
          }}
          episodes={episodes}
          episodesLoading={episodesLoading}
          selectedEpisode={selectedEpisode}
          lastWatchedEpisode={lastEpisodeInSeason}
          onPlayEpisode={(episode) => {
            setSelectedEpisode(episode);
            play(episode);
          }}
          cast={cast}
          details={detailRows}
          moreLikeThis={moreLikeThis}
        />
        {overlays}
      </main>
    );
  }

  if (cinema) {
    return (
      <main className="min-h-screen bg-black text-white">
        <CinemaTitle
          mediaId={id}
          posterPath={data.poster_path}
          name={name}
          mediaType={mediaType}
          imageBase={IMAGE_BASE}
          heroPath={heroPath}
          overview={overview}
          genres={(data.genres ?? []).map((genre) => genre.name)}
          year={year}
          rating={rating}
          voteCount={data.vote_count}
          maturityRating={data.maturity_rating}
          lengthLabel={lengthLabel}
          saved={saved}
          playLabel={tvPlayLabel}
          onPlay={() => play(type === "tv" ? selectedEpisode : undefined)}
          onToggleSaved={() => void toggleSaved()}
          {...(mediaType === "tv"
            ? { onPlan: () => void navigate({ to: "/calendar/plan/$id", params: { id } }) }
            : {})}
          onBack={goBack}
          onShare={handleShare}
          tabs={tabs}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          seasons={seasons.map((season) => season.season_number)}
          selectedSeason={selectedSeason}
          onSelectSeason={(season) => {
            setSelectedSeason(season);
            setSelectedEpisode(1);
          }}
          episodes={episodes}
          episodesLoading={episodesLoading}
          selectedEpisode={selectedEpisode}
          lastWatchedEpisode={lastEpisodeInSeason}
          onPlayEpisode={(episode) => {
            setSelectedEpisode(episode);
            play(episode);
          }}
          cast={cast}
          details={detailRows}
          moreLikeThis={moreLikeThis}
        />
        {overlays}
      </main>
    );
  }

  return (
    <main className="app-canvas min-h-screen pb-28 text-foreground desk:pb-12">
      {/* Desktop and TV layout; phones use the layout below */}
      <DesktopTitleView
        name={name}
        mediaType={mediaType}
        imageBase={IMAGE_BASE}
        heroPath={heroPath}
        posterPath={data.poster_path}
        overview={overview}
        genres={(data.genres ?? []).map((genre) => genre.name)}
        year={year}
        rating={rating}
        maturityRating={data.maturity_rating}
        lengthLabel={lengthLabel}
        saved={saved}
        playLabel={tvPlayLabel}
        onPlay={() => play(type === "tv" ? selectedEpisode : undefined)}
        onToggleSaved={() => void toggleSaved()}
        {...(mediaType === "tv"
          ? { onPlan: () => void navigate({ to: "/calendar/plan/$id", params: { id } }) }
          : {})}
        onBack={goBack}
        onShare={handleShare}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        seasons={seasons.map((season) => season.season_number)}
        selectedSeason={selectedSeason}
        onSelectSeason={(season) => {
          setSelectedSeason(season);
          setSelectedEpisode(1);
        }}
        episodes={episodes}
        episodesLoading={episodesLoading}
        selectedEpisode={selectedEpisode}
        lastWatchedEpisode={lastEpisodeInSeason}
        onPlayEpisode={(episode) => {
          setSelectedEpisode(episode);
          play(episode);
        }}
        cast={cast}
        details={detailRows}
      >
        {moreLikeThis.length > 0 && (
          <section className="pt-8" aria-label={t("More like this")}>
            <SectionBar title={t("More like this")} />
            <PosterRail titles={moreLikeThis} />
          </section>
        )}
      </DesktopTitleView>

      {/* Floating controls over the artwork */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] desk:hidden">
        <FloatingButton label={t("Back")} onClick={goBack}>
          <ArrowLeft className="size-5" strokeWidth={1.8} />
        </FloatingButton>
        <FloatingButton label={t("Share")} onClick={() => void handleShare()}>
          <Share2 className="size-5" strokeWidth={1.8} />
        </FloatingButton>
      </div>

      {/* Hero artwork */}
      <section className="relative aspect-[16/11] max-h-[460px] w-full overflow-hidden bg-surface sm:aspect-[21/9] desk:hidden">
        {heroPath && (
          <img
            src={`${IMAGE_BASE}/w1280${heroPath}`}
            alt={name}
            className="size-full object-cover object-center"
          />
        )}
        <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/50 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/20 to-transparent" />
        <div className="absolute inset-0 flex items-center justify-center pb-8">
          <button
            type="button"
            onClick={() => play(type === "tv" ? selectedEpisode : undefined)}
            aria-label={t("Play title")}
            className="flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-2xl shadow-primary/50 transition-transform hover:scale-105 active:scale-90"
          >
            <Play className="size-7 translate-x-0.5 fill-current" />
          </button>
        </div>
      </section>

      <div className="relative z-10 mx-auto -mt-10 max-w-3xl space-y-5 px-4 desk:hidden">
        {/* Title card */}
        <section className="card-soft rounded-3xl p-5">
          <h1 className="font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
            {name}
          </h1>

          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
            {hasRating && (
              <span className="flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-sm font-bold text-primary">
                <Star className="size-3.5 fill-current" />
                {rating}
              </span>
            )}
            {year && <span className="font-medium">{year}</span>}
            {data.maturity_rating && (
              <span className="rounded-md border border-foreground/25 px-1.5 py-0.5 text-xs font-bold text-foreground/80">
                {data.maturity_rating}
              </span>
            )}
            {lengthLabel && <span className="font-medium">{lengthLabel}</span>}
          </div>

          {data.genres && data.genres.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {data.genres.map((genre) => (
                <span
                  key={genre.id}
                  className="rounded-full bg-foreground/[0.07] px-3 py-1 text-xs font-semibold text-foreground/80"
                >
                  {genre.name}
                </span>
              ))}
            </div>
          )}

          <div className="mt-5 flex items-center gap-3">
            <button
              type="button"
              onClick={() => play(type === "tv" ? selectedEpisode : undefined)}
              className="flex h-14 min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-primary px-6 text-base font-semibold text-primary-foreground shadow-lg shadow-primary/25 transition active:scale-[0.98]"
            >
              <Play className="size-5 fill-current" />
              {tvPlayLabel}
            </button>
            <button
              type="button"
              onClick={() => void toggleSaved()}
              aria-pressed={saved}
              aria-label={saved ? t("Remove from my list") : t("Add to my list")}
              className={`flex h-14 shrink-0 items-center justify-center gap-2 rounded-full border px-[1.125rem] text-sm font-semibold transition active:scale-95 min-[440px]:px-5 ${
                saved
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-foreground/15 bg-transparent text-foreground"
              }`}
            >
              {saved ? (
                <Check className="size-5" strokeWidth={2.2} />
              ) : (
                <WatchlistIcon className="size-5" strokeWidth={1.8} />
              )}
              <span className="hidden min-[440px]:inline">{saved ? t("Saved") : t("My List")}</span>
            </button>
            {mediaType === "tv" && (
              <button
                type="button"
                onClick={() => void navigate({ to: "/calendar/plan/$id", params: { id } })}
                aria-label={t("Plan when to watch this series")}
                className="flex h-14 shrink-0 items-center justify-center gap-2 rounded-full border border-foreground/15 px-[1.125rem] text-sm font-semibold text-foreground transition active:scale-95 min-[440px]:px-5"
              >
                <CalendarDays className="size-5" strokeWidth={1.8} />
                <span className="hidden min-[440px]:inline">{t("Plan")}</span>
              </button>
            )}
          </div>

          <p
            className={`mt-5 text-[15px] leading-relaxed text-foreground/80 ${
              longOverview && !overviewOpen ? "line-clamp-3" : ""
            }`}
          >
            {overview}
          </p>
          {longOverview && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic("selection");
                setOverviewOpen((open) => !open);
              }}
              aria-expanded={overviewOpen}
              className="mt-1 flex min-h-11 items-center text-sm font-semibold text-primary"
            >
              {overviewOpen ? t("Show less") : t("Read more")}
            </button>
          )}
        </section>

        {/* Section tabs */}
        <div
          role="tablist"
          aria-label={t("Title sections")}
          className="card-soft flex gap-1 rounded-full p-1"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => {
                triggerHaptic("selection");
                setActiveTab(tab.id);
              }}
              className={`h-11 flex-1 rounded-full text-sm font-semibold transition active:scale-95 ${
                activeTab === tab.id
                  ? "bg-primary text-primary-foreground shadow-md shadow-primary/20"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Episodes */}
        {mediaType === "tv" && activeTab === "episodes" && (
          <section className="space-y-4">
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
              {seasons.map((season) => (
                <button
                  key={season.season_number}
                  type="button"
                  aria-pressed={selectedSeason === season.season_number}
                  onClick={() => {
                    triggerHaptic("selection");
                    setSelectedSeason(season.season_number);
                    setSelectedEpisode(1);
                  }}
                  className={`shrink-0 rounded-full px-5 py-2.5 text-sm font-semibold transition active:scale-95 ${
                    selectedSeason === season.season_number
                      ? "bg-foreground text-background"
                      : "bg-foreground/[0.07] text-foreground/75"
                  }`}
                >
                  {t("Season {number}", { number: season.season_number })}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              {episodesLoading ? (
                <div className="space-y-3" aria-label={t("Loading episodes")}>
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="card-soft flex gap-3 rounded-2xl p-3">
                      <div className="skeleton aspect-video w-32 shrink-0 rounded-xl" />
                      <div className="flex-1 space-y-2 py-1">
                        <div className="skeleton h-3 w-3/4 rounded" />
                        <div className="skeleton h-2 w-1/2 rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                episodes.map((ep) => {
                  const isSelected = selectedEpisode === ep.episode_number;
                  const still = ep.still_path ?? heroPath;
                  return (
                    <button
                      key={ep.episode_number}
                      type="button"
                      onClick={() => {
                        setSelectedEpisode(ep.episode_number);
                        play(ep.episode_number);
                      }}
                      className={`card-soft flex w-full gap-3 rounded-2xl p-3 text-left transition active:scale-[0.99] ${
                        isSelected ? "ring-2 ring-primary" : ""
                      }`}
                    >
                      <span className="relative block aspect-video w-32 shrink-0 overflow-hidden rounded-xl bg-foreground/10">
                        {still && (
                          <img
                            src={`${IMAGE_BASE}/w300${still}`}
                            alt=""
                            loading="lazy"
                            className="size-full object-cover"
                          />
                        )}
                        <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                          <span className="flex size-8 items-center justify-center rounded-full bg-white/90 text-black">
                            <Play className="size-4 translate-x-px fill-current" />
                          </span>
                        </span>
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col justify-center">
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold uppercase tracking-wide text-primary">
                            {t("Episode {number}", { number: ep.episode_number })}
                            {lastEpisodeInSeason === ep.episode_number && (
                              <span className="ml-2 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] normal-case tracking-normal">
                                {t("Last watched")}
                              </span>
                            )}
                          </span>
                          {ep.air_date && (
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {ep.air_date}
                            </span>
                          )}
                        </span>
                        <span className="mt-1 block truncate text-[15px] font-semibold">
                          {ep.name || t("Episode {number}", { number: ep.episode_number })}
                        </span>
                        <span className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                          {ep.overview || t("No overview available for this episode.")}
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </section>
        )}

        {/* Cast */}
        {activeTab === "cast" &&
          (cast.length > 0 ? (
            <section className="no-scrollbar -mx-4 flex gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
              {cast.map((person) => (
                <div key={person.id} className="w-24 shrink-0 text-center">
                  <div className="mx-auto size-20 overflow-hidden rounded-full bg-surface shadow-[var(--shadow-card)]">
                    <img
                      src={
                        person.profile_path
                          ? `${IMAGE_BASE}/w185${person.profile_path}`
                          : "/placeholder.svg"
                      }
                      alt={person.name}
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  </div>
                  <p className="mt-2 truncate text-sm font-semibold">{person.name}</p>
                  {person.character && (
                    <p className="truncate text-xs text-muted-foreground">{person.character}</p>
                  )}
                </div>
              ))}
            </section>
          ) : (
            <p className="card-soft rounded-3xl p-6 text-center text-sm text-muted-foreground">
              {t("Cast information isn't available for this title.")}
            </p>
          ))}

        {/* Details */}
        {activeTab === "details" && (
          <section className="card-soft divide-y divide-border overflow-hidden rounded-3xl">
            {formatDate(data.release_date ?? data.first_air_date) && (
              <DetailRow
                label={t("Release date")}
                value={formatDate(data.release_date ?? data.first_air_date)}
              />
            )}
            {mediaType === "tv" && data.number_of_seasons ? (
              <DetailRow label={t("Seasons")} value={seasonsValue} />
            ) : null}
            {runtime ? <DetailRow label={t("Runtime")} value={formatRuntime(runtime, t)} /> : null}
            {data.genres && data.genres.length > 0 && (
              <DetailRow
                label={t("Genres")}
                value={data.genres.map((genre) => genre.name).join(", ")}
              />
            )}
            <DetailRow
              label={t("Directors / Creators")}
              value={directors.map((d) => d.name).join(", ") || infoUnavailable}
            />
            {hasRating && (
              <DetailRow label={t("Rating")} value={t("{rating} / 10 on TMDB", { rating })} />
            )}
          </section>
        )}

        {/* More like this */}
        {moreLikeThis.length > 0 && (
          <section className="-mx-4 pt-3" aria-label={t("More like this")}>
            <SectionBar title={t("More like this")} />
            <PosterRail titles={moreLikeThis} />
          </section>
        )}
      </div>

      {overlays}
    </main>
  );
}
