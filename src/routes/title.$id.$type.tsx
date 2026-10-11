import {
  createFileRoute,
  Link,
  useNavigate,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Bookmark, Check, Film, Play, Share2, ShieldAlert, Star } from "lucide-react";
import { tmdbFetch } from "../lib/tmdb-client";
import {
  addToWatchlist,
  isMatureTitle,
  canAccessAdultContent,
  loadWatchlist,
  recordWatch,
  removeFromWatchlist,
  toMediaKind,
} from "../lib/library";
import { registerOverlayClose } from "../lib/overlay";
import { triggerHaptic } from "../lib/haptics";
import { StreamPlayerModal } from "../components/StreamPlayerModal";
import { PinGateSheet } from "../components/PinGateSheet";
import { useProfiles } from "../lib/profiles";
import { isTitleAllowedForProfile, useProfileSettings } from "../lib/settings";

export const Route = createFileRoute("/title/$id/$type")({
  ssr: false,
  component: TitleDetailsPage,
  errorComponent: TitleErrorComponent,
});

const PRIMARY_SERVER = "vidsrc";

function TitleErrorComponent({ error, reset }: ErrorComponentProps) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-6 text-center text-foreground">
      <div className="size-16 rounded-full bg-red-500/20 flex items-center justify-center text-red-500 mb-4">
        <Film className="size-8" />
      </div>
      <h1 className="font-display text-2xl font-bold">Unable to Load Title</h1>
      <p className="mt-2 max-w-sm text-xs text-muted-foreground">
        {error instanceof Error ? error.message : "Something went wrong loading this title."}
      </p>
      <div className="mt-6 flex gap-3">
        <button
          onClick={() => reset()}
          className="rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-primary/30"
        >
          Try Again
        </button>
        <Link
          to="/"
          className="rounded-xl bg-foreground/10 px-5 py-2.5 text-xs font-bold text-foreground hover:bg-foreground/20"
        >
          Go Home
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
  adult?: boolean;
  maturity_rating?: string;
  kid_friendly?: boolean;
  number_of_seasons?: number;
  number_of_episodes?: number;
  credits?: {
    cast?: { id: number; name: string; character?: string; profile_path?: string | null }[];
    crew?: { id: number; name: string; job: string }[];
  };
};

async function fetchDetails(id: string, type: string): Promise<Detail> {
  return tmdbFetch<Detail>(`${type === "tv" ? "tv" : "movie"}/${encodeURIComponent(id)}`, {
    append_to_response: "credits",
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

function TitleDetailsPage() {
  const navigate = useNavigate();
  const { id, type } = Route.useParams();
  const mediaType = toMediaKind(type);
  const { activeProfile } = useProfiles();
  const kidsOnly = activeProfile?.isKids === true;
  const { settings: activeProfileSettings } = useProfileSettings(activeProfile?.id);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["title-details", id, mediaType],
    queryFn: () => fetchDetails(id, mediaType),
  });

  const [selectedSeason, setSelectedSeason] = useState(1);
  const [selectedEpisode, setSelectedEpisode] = useState(1);
  const [saved, setSaved] = useState(false);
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

  const handleShare = async () => {
    triggerHaptic("light");
    if (navigator.share && data) {
      try {
        await navigator.share({
          title: data.title ?? data.name ?? "Untitled",
          text: `Check out ${data.title ?? data.name ?? "Untitled"} on STREAM+`,
          url: window.location.href,
        });
      } catch {
        // User cancelled or unsupported
      }
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background pb-24 text-foreground">
        {/* Floating top bar skeleton */}
        <div className="fixed inset-x-0 top-0 z-30 flex items-center justify-between p-4 pointer-events-none">
          <div className="size-10 rounded-full skeleton" />
          <div className="flex items-center gap-2">
            <div className="size-10 rounded-full skeleton" />
            <div className="size-10 rounded-full skeleton" />
          </div>
        </div>

        {/* Backdrop hero skeleton */}
        <div className="relative aspect-[16/10] w-full skeleton sm:aspect-[21/9]">
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="size-16 rounded-full bg-foreground/10" />
          </div>
        </div>

        {/* Metadata section skeleton */}
        <div className="relative z-10 -mt-6 px-4 space-y-4 sm:px-6">
          <div className="h-8 w-3/4 rounded-xl skeleton" />
          <div className="flex items-center gap-2">
            <div className="h-4 w-12 rounded skeleton" />
            <div className="h-4 w-16 rounded skeleton" />
            <div className="h-4 w-10 rounded skeleton" />
            <div className="h-4 w-14 rounded skeleton" />
          </div>
          <div className="flex gap-2">
            <div className="h-7 w-20 rounded-full skeleton" />
            <div className="h-7 w-24 rounded-full skeleton" />
            <div className="h-7 w-20 rounded-full skeleton" />
          </div>
          <div className="h-12 w-full rounded-2xl skeleton" />
          <div className="space-y-2 pt-2">
            <div className="h-3 w-full rounded skeleton" />
            <div className="h-3 w-11/12 rounded skeleton" />
            <div className="h-3 w-4/5 rounded skeleton" />
          </div>
          {/* Tabs skeleton */}
          <div className="pt-4 flex gap-4 border-b border-foreground/10 pb-3">
            <div className="h-5 w-24 rounded skeleton" />
            <div className="h-5 w-16 rounded skeleton" />
            <div className="h-5 w-20 rounded skeleton" />
          </div>
          {/* Episode cards skeleton */}
          <div className="space-y-3 pt-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="flex gap-3 rounded-xl border border-foreground/5 bg-foreground/[0.03] p-2.5"
              >
                <div className="aspect-video w-28 shrink-0 rounded-lg skeleton" />
                <div className="flex-1 space-y-2 py-1">
                  <div className="h-3 w-3/4 rounded skeleton" />
                  <div className="h-2 w-1/2 rounded skeleton" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (data && ((!kidAllowed && kidsOnly) || !profileTitleAllowed)) return null;

  if (isError || !data) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-6 text-center">
        <div>
          <p className="font-display text-2xl font-bold text-foreground">Title unavailable</p>
          <Link
            to="/"
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-foreground/10 px-4 py-2 text-xs font-bold text-foreground hover:bg-foreground/20"
          >
            <ArrowLeft className="size-4" /> Return to Home
          </Link>
        </div>
      </div>
    );
  }

  const name = data.title ?? data.name ?? "Untitled";
  const libraryEntry = {
    mediaId: id,
    mediaType,
    title: name,
    posterPath: data.poster_path,
  };

  if (isMature && !allowed) {
    return (
      <div className="relative min-h-screen bg-background pb-24 text-foreground">
        {/* Hinted blurred backdrop so user glimpses the content (but can't read) */}
        {data.backdrop_path ? (
          <div
            aria-hidden
            className="absolute inset-0 h-[55vh] w-full bg-cover bg-top blur-2xl brightness-50 opacity-70"
            style={{
              backgroundImage: `url(https://image.tmdb.org/t/p/original${data.backdrop_path})`,
            }}
          />
        ) : null}

        <div className="fixed top-0 z-20 flex w-full items-center justify-between px-4 pt-[max(0.8rem,env(safe-area-inset-top))]">
          <button
            type="button"
            onClick={() => {
              triggerHaptic("light");
              window.history.back();
            }}
            className="flex size-10 items-center justify-center rounded-full bg-black/50 backdrop-blur text-white hover:bg-black/70 active:scale-95 transition"
            aria-label="Back"
          >
            <ArrowLeft className="size-4" />
          </button>
        </div>

        <main className="relative z-10 flex min-h-[calc(100vh-5rem)] flex-col items-center justify-center px-6 pt-24 pb-12 text-center">
          <div className="mx-auto w-full max-w-md rounded-3xl border border-foreground/10 bg-surface/90 backdrop-blur-xl p-6 shadow-2xl">
            <div className="mx-auto flex size-16 items-center justify-center rounded-3xl bg-primary/15 ring-1 ring-primary/30">
              <ShieldAlert className="size-7 text-primary" />
            </div>
            <h1 className="mt-4 font-display text-xl font-extrabold tracking-tight text-foreground">
              18+ PIN required
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground px-3">
              "{name}" has been flagged as mature (18+) content. To continue you need to enter the
              access PIN.
            </p>

            <div className="mt-6 flex flex-col items-stretch gap-2.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("light");
                  setPinGateOpen(true);
                }}
                className="rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-primary/30 hover:bg-primary/90 active:scale-[0.98] transition"
              >
                Enter 18+ PIN
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("light");
                  void navigate({ to: "/" });
                }}
                className="rounded-xl border border-foreground/10 bg-foreground/[0.04] px-5 py-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-foreground/[0.08] active:scale-[0.98] transition"
              >
                Return to Home
              </button>
            </div>

            <Link
              to="/profile"
              onClick={() => triggerHaptic("light")}
              className="mt-5 inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground underline-offset-2 hover:underline"
            >
              Manage PIN settings
              <ArrowLeft className="size-3" style={{ transform: "scaleX(-1)" }} />
            </Link>
          </div>
        </main>

        <PinGateSheet
          open={pinGateOpen}
          mode="verify"
          context="Enter your 4–8 digit access PIN to view this mature title."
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
  const runtime = data.runtime ?? data.episode_run_time?.[0];
  const rating = data.vote_average && data.vote_average > 0 ? data.vote_average.toFixed(1) : "8.2";
  const directors =
    data.credits?.crew
      ?.filter((person) => person.job === "Director" || person.job === "Executive Producer")
      .slice(0, 3) ?? [];
  const cast = data.credits?.cast?.slice(0, 10) ?? [];

  return (
    <main className="min-h-screen bg-background pb-24 text-foreground">
      {/* Top Floating Nav Bar */}
      <div className="fixed inset-x-0 top-0 z-40 flex items-center justify-between px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-md bg-gradient-to-b from-background/90 via-background/40 to-transparent">
        <button
          type="button"
          onClick={() => {
            triggerHaptic("light");
            window.history.back();
          }}
          aria-label="Back"
          className="flex size-10 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white backdrop-blur-xl transition active:scale-90 hover:bg-black/70"
        >
          <ArrowLeft className="size-4" />
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleShare}
            aria-label="Share"
            className="flex size-10 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white backdrop-blur-xl transition active:scale-90 hover:bg-black/70"
          >
            <Share2 className="size-4" />
          </button>
          <button
            type="button"
            onClick={async () => {
              triggerHaptic("light");
              const next = !saved;
              setSaved(next);
              const ok = next
                ? await addToWatchlist(libraryEntry)
                : await removeFromWatchlist(libraryEntry);
              if (!ok) setSaved(!next);
            }}
            aria-label={saved ? "Remove from watchlist" : "Add to watchlist"}
            className={`flex size-10 items-center justify-center rounded-full border backdrop-blur-xl transition active:scale-90 ${
              saved
                ? "border-primary bg-primary text-white"
                : "border-white/15 bg-black/50 text-white hover:bg-black/70"
            }`}
          >
            {saved ? <Check className="size-4" /> : <Bookmark className="size-4" />}
          </button>
        </div>
      </div>

      {/* Cinematic Backdrop Header */}
      <section className="relative aspect-[16/10] w-full max-h-[460px] overflow-hidden sm:aspect-[21/9]">
        <img
          src={`https://image.tmdb.org/t/p/original${data.backdrop_path ?? data.poster_path}`}
          alt={name}
          className="size-full object-cover object-center brightness-90"
        />
        {/* Gradients */}
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/40 to-transparent" />

        {/* Center play icon overlay */}
        <div className="absolute inset-0 flex items-center justify-center">
          <button
            type="button"
            onClick={() => {
              triggerHaptic("medium");
              void recordWatch(libraryEntry);
              setActivePlayer({
                key: PRIMARY_SERVER,
                episode: type === "tv" ? selectedEpisode : undefined,
              });
            }}
            aria-label="Play title"
            className="flex size-16 items-center justify-center rounded-full bg-primary text-white shadow-2xl shadow-primary/60 transition-transform active:scale-90 hover:scale-105"
          >
            <Play className="size-7 fill-current translate-x-0.5" />
          </button>
        </div>
      </section>

      {/* Title Details & Action Bar */}
      <section className="relative z-10 -mt-6 px-4 sm:px-8">
        <div className="mx-auto max-w-4xl">
          {/* Metadata badges row */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1 rounded bg-black/70 px-2 py-0.5 text-xs font-bold text-emerald-400 border border-emerald-500/30">
              <Star className="size-3 fill-current" /> {rating}
            </span>
            <span className="rounded bg-foreground/10 px-2 py-0.5 text-xs font-semibold text-foreground/90">
              {year || "2026"}
            </span>
            <span className="rounded border border-foreground/20 px-1.5 py-0.5 text-[10px] font-bold text-foreground/80">
              {type === "tv" ? "TV-MA" : "PG-13"}
            </span>
            <span className="rounded bg-foreground/10 px-2 py-0.5 text-xs text-foreground/80">
              {runtime
                ? `${runtime} min`
                : type === "tv"
                  ? `${data.number_of_seasons ?? "—"} Seasons`
                  : "Feature"}
            </span>
            <span className="rounded border border-foreground/20 px-1.5 py-0.5 text-[9px] font-bold text-foreground/70">
              4K ULTRA HD
            </span>
          </div>

          {/* Title Heading */}
          <h1 className="font-display mt-3 text-2xl font-black tracking-tight text-foreground sm:text-4xl md:text-5xl">
            {name}
          </h1>

          {/* Genre tags */}
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {data.genres?.map((genre) => (
              <span
                key={genre.id}
                className="rounded-full bg-foreground/[0.08] px-3 py-0.5 text-[11px] font-medium text-foreground/80"
              >
                {genre.name}
              </span>
            ))}
          </div>

          {/* Primary Action Buttons */}
          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                triggerHaptic("medium");
                void recordWatch(libraryEntry);
                setActivePlayer({
                  key: PRIMARY_SERVER,
                  episode: type === "tv" ? selectedEpisode : undefined,
                });
              }}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary py-3.5 px-6 text-sm font-black text-white shadow-lg shadow-primary/30 transition-all active:scale-95"
            >
              <Play className="size-4 fill-current" />
              {type === "tv" ? `Play S${selectedSeason} E${selectedEpisode}` : "Play Now"}
            </button>

            <button
              type="button"
              onClick={async () => {
                triggerHaptic("light");
                const next = !saved;
                setSaved(next);
                const ok = next
                  ? await addToWatchlist(libraryEntry)
                  : await removeFromWatchlist(libraryEntry);
                if (!ok) setSaved(!next);
              }}
              className={`flex items-center gap-2 rounded-xl border py-3.5 px-4 text-xs font-bold transition-all active:scale-95 ${
                saved
                  ? "border-primary bg-primary/20 text-foreground"
                  : "border-foreground/20 bg-foreground/10 text-foreground hover:bg-foreground/20"
              }`}
            >
              {saved ? <Check className="size-4 text-primary" /> : <Bookmark className="size-4" />}
              <span>{saved ? "Saved" : "Watchlist"}</span>
            </button>
          </div>

          {/* Synopsis */}
          <p className="mt-4 text-xs leading-relaxed text-foreground/80 sm:text-sm">
            {data.overview || "No overview available for this title."}
          </p>

          {/* Navigation Tabs for Series vs Movies */}
          <div className="mt-8 flex border-b border-foreground/10">
            {mediaType === "tv" && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("selection");
                  setActiveTab("episodes");
                }}
                className={`pb-3 text-xs font-bold tracking-wider uppercase transition-all ${
                  activeTab === "episodes"
                    ? "border-b-2 border-primary text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Episodes
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                triggerHaptic("selection");
                setActiveTab("cast");
              }}
              className={`${mediaType === "tv" ? "ml-6" : ""} pb-3 text-xs font-bold tracking-wider uppercase transition-all ${
                activeTab === "cast"
                  ? "border-b-2 border-primary text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Cast & Crew
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic("selection");
                setActiveTab("details");
              }}
              className={`ml-6 pb-3 text-xs font-bold tracking-wider uppercase transition-all ${
                activeTab === "details"
                  ? "border-b-2 border-primary text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Details
            </button>
          </div>

          {/* Tab Content: Episodes */}
          {mediaType === "tv" && activeTab === "episodes" && (
            <div className="mt-4">
              {/* Seasons scrollable pill bar */}
              <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-3 [scrollbar-width:none]">
                {seasons.map((season) => (
                  <button
                    key={season.season_number}
                    type="button"
                    onClick={() => {
                      triggerHaptic("selection");
                      setSelectedSeason(season.season_number);
                      setSelectedEpisode(1);
                    }}
                    className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold transition-all active:scale-95 ${
                      selectedSeason === season.season_number
                        ? "bg-primary text-white shadow-md shadow-primary/20"
                        : "bg-foreground/10 text-foreground/70 hover:bg-foreground/20"
                    }`}
                  >
                    Season {season.season_number}
                  </button>
                ))}
              </div>

              {/* Episode list */}
              <div className="mt-2 space-y-3">
                {episodesLoading ? (
                  <div className="py-8 text-center text-xs text-muted-foreground">
                    Loading season episodes…
                  </div>
                ) : (
                  episodes.map((ep) => {
                    const isSelected = selectedEpisode === ep.episode_number;
                    return (
                      <div
                        key={ep.episode_number}
                        onClick={() => {
                          triggerHaptic("medium");
                          setSelectedEpisode(ep.episode_number);
                          void recordWatch(libraryEntry);
                          setActivePlayer({ key: PRIMARY_SERVER, episode: ep.episode_number });
                        }}
                        className={`flex gap-3 rounded-xl border p-2.5 transition-all cursor-pointer active:scale-98 ${
                          isSelected
                            ? "border-primary/60 bg-primary/10"
                            : "border-foreground/10 bg-foreground/[0.04] hover:bg-foreground/[0.08]"
                        }`}
                      >
                        {/* Episode Still */}
                        <div className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-surface">
                          <img
                            src={
                              ep.still_path
                                ? `https://image.tmdb.org/t/p/w300${ep.still_path}`
                                : `https://image.tmdb.org/t/p/w300${data.backdrop_path ?? data.poster_path}`
                            }
                            alt={ep.name}
                            loading="lazy"
                            className="size-full object-cover"
                          />
                          <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                            <Play className="size-4 fill-white text-foreground drop-shadow" />
                          </div>
                        </div>

                        {/* Episode Text Info */}
                        <div className="flex flex-1 flex-col justify-center min-w-0 pr-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-black uppercase text-primary">
                              EP {ep.episode_number}
                            </span>
                            {ep.air_date && (
                              <span className="text-[9px] text-muted-foreground">
                                {ep.air_date}
                              </span>
                            )}
                          </div>
                          <h4 className="truncate text-xs font-bold text-foreground mt-0.5">
                            {ep.name || `Episode ${ep.episode_number}`}
                          </h4>
                          <p className="mt-1 line-clamp-2 text-[10px] text-foreground/60">
                            {ep.overview || "No overview available for this episode."}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Tab Content: Cast */}
          {activeTab === "cast" && (
            <div className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
              {cast.map((person) => (
                <div key={person.id} className="text-center">
                  <div className="aspect-square overflow-hidden rounded-full border border-foreground/10 bg-surface">
                    <img
                      src={
                        person.profile_path
                          ? `https://image.tmdb.org/t/p/w185${person.profile_path}`
                          : "/placeholder.svg"
                      }
                      alt={person.name}
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  </div>
                  <p className="mt-1.5 truncate text-xs font-bold text-foreground">{person.name}</p>
                  <p className="truncate text-[10px] text-muted-foreground">{person.character}</p>
                </div>
              ))}
            </div>
          )}

          {/* Tab Content: Details */}
          {activeTab === "details" && (
            <div className="mt-5 rounded-xl border border-foreground/10 bg-foreground/[0.04] p-4 text-xs space-y-3">
              <div>
                <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                  Directors / Creators
                </span>
                <span className="text-foreground font-medium">
                  {directors.map((d) => d.name).join(", ") || "Information not available"}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                  Audio & Subtitles
                </span>
                <span className="text-foreground font-medium">
                  English [Original], Spanish, Multi-Language Subtitles
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                  Production Studio
                </span>
                <span className="text-foreground font-medium">TMDB Verified Content</span>
              </div>
            </div>
          )}
        </div>
      </section>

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
            setActivePlayer({ key: activePlayer.key, episode: epNumber });
          }}
          close={() => setActivePlayer(null)}
          isSaved={saved}
          onToggleWatchlist={async () => {
            triggerHaptic("light");
            const next = !saved;
            setSaved(next);
            const ok = next
              ? await addToWatchlist(libraryEntry)
              : await removeFromWatchlist(libraryEntry);
            if (!ok) setSaved(!next);
          }}
        />
      )}

      {/* PIN gate sheet — appears when mature content is opened without bypass */}
      <PinGateSheet
        open={pinGateOpen}
        mode="verify"
        context="Enter your 4–8 digit access PIN to view this mature title."
        onOpenChange={(open) => {
          setPinGateOpen(open);
          if (!open && canAccessAdultContent()) setBypassTick((n) => n + 1);
        }}
        onSuccess={() => {
          setPinGateOpen(false);
          setBypassTick((n) => n + 1);
        }}
      />
    </main>
  );
}
