import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Play,
  Share2,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import { tmdbFetch } from "../../lib/tmdb-client";
import { removeFromWatchlist, useWatchlist, type LibraryEntry } from "../../lib/library-supabase";
import { posterUrl } from "../../lib/tmdb-browse";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import { CinemaBell, CinemaScreen } from "./CinemaChrome";
import { CollectionDetail, CollectionsSection } from "./CinemaCollections";

type FeaturedDetails = {
  backdrop_path?: string | null;
  poster_path?: string | null;
  genres?: { id: number; name: string }[];
  runtime?: number | null;
  episode_run_time?: number[];
  number_of_seasons?: number;
  vote_average?: number;
  vote_count?: number;
};

const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });

function formatRuntime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours > 0 ? `${hours}h ${rest}m` : `${rest}m`;
}

export function CinemaCollection() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { items, status, refresh } = useWatchlist();
  const [expanded, setExpanded] = useState(false);
  const [openCollection, setOpenCollection] = useState<string | null>(null);
  const featured = items[0];

  const handleRemove = async (item: LibraryEntry) => {
    triggerHaptic("light");
    try {
      const removed = await removeFromWatchlist(item);
      if (!removed) await refresh();
    } catch (error) {
      console.error("Could not remove item from watchlist:", error);
      await refresh();
    }
  };

  if (openCollection) {
    return (
      <CinemaScreen>
        <CollectionDetail id={openCollection} onBack={() => setOpenCollection(null)} />
      </CinemaScreen>
    );
  }

  return (
    <CinemaScreen>
      <header className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center px-5 pb-5 pt-2">
        <button
          type="button"
          aria-label={t("Go back")}
          onClick={() => {
            triggerHaptic("light");
            if (window.history.length > 1) window.history.back();
            else void navigate({ to: "/" });
          }}
          className="flex size-[52px] items-center justify-center rounded-full bg-white/[0.09] transition active:scale-90"
        >
          <ChevronLeft className="size-7" strokeWidth={2.2} />
        </button>
        <h1 className="text-center text-[30px] font-bold tracking-tight">{t("Collection")}</h1>
        <div className="flex justify-end">
          <CinemaBell />
        </div>
      </header>

      <CollectionsSection onOpen={setOpenCollection} />

      {status === "loading" && (
        <div className="space-y-5 px-5">
          <div className="aspect-[0.98] animate-pulse rounded-[32px] bg-white/[0.07]" />
          <div className="h-60 animate-pulse rounded-[32px] bg-white/[0.07]" />
        </div>
      )}

      {status === "signed-out" && (
        <EmptyState
          title={t("Sign in to sync your watchlist")}
          text={t("Save your favorite movies and series across all your devices.")}
          action={{ to: "/account", label: t("Sign In") }}
        />
      )}

      {status === "error" && (
        <EmptyState
          title={t("Your list is unavailable")}
          text={t("Please try again in a moment.")}
        />
      )}

      {status === "ready" && items.length === 0 && (
        <EmptyState
          title={t("Your list is empty")}
          text={t(
            "Explore trending movies and series, and tap the bookmark icon to save them for later.",
          )}
          action={{ to: "/", label: t("Explore Catalog") }}
        />
      )}

      {status === "ready" && featured && (
        <div className="space-y-5 px-5">
          <FeaturedCard item={featured} onRemove={() => void handleRemove(featured)} />

          <section className="rounded-[32px] bg-[#121212] px-3.5 pb-5 pt-5">
            <div className="flex items-center justify-between px-2">
              <h2 className="text-[26px] font-bold tracking-tight">{t("Collection List")}</h2>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("light");
                  setExpanded((value) => !value);
                }}
                className="flex items-center gap-1 text-[17px] font-semibold transition active:opacity-60"
              >
                {expanded ? t("Show less") : t("See All")}
                <ChevronRight
                  className={`size-5 transition-transform ${expanded ? "-rotate-90" : ""}`}
                  strokeWidth={2.4}
                />
              </button>
            </div>

            <div
              className={
                expanded
                  ? "mt-4 grid grid-cols-3 gap-3 desk:grid-cols-6 desk:gap-5"
                  : "touch-rail no-scrollbar mt-4 flex gap-3 overflow-x-auto [scrollbar-width:none]"
              }
            >
              {items.map((item) => (
                <div
                  key={`${item.mediaType}-${item.mediaId}`}
                  className={`relative ${expanded ? "" : "w-[29vw] min-w-[112px] max-w-[150px] shrink-0"}`}
                >
                  <Link
                    to="/title/$id/$type"
                    params={{ id: item.mediaId, type: item.mediaType }}
                    aria-label={item.title}
                    onClick={() => triggerHaptic("light")}
                    className="block aspect-[0.67] overflow-hidden rounded-[22px] bg-white/[0.08] transition active:scale-95"
                  >
                    {posterUrl(item.posterPath) ? (
                      <img
                        src={posterUrl(item.posterPath) ?? ""}
                        alt=""
                        loading="lazy"
                        className="size-full object-cover"
                      />
                    ) : (
                      <span className="flex size-full items-center justify-center p-3 text-center text-xs font-semibold text-white/70">
                        {item.title}
                      </span>
                    )}
                  </Link>
                  {expanded && (
                    <button
                      type="button"
                      onClick={() => void handleRemove(item)}
                      aria-label={t("Remove {title} from your list", { title: item.title })}
                      className="absolute right-1.5 top-1.5 flex size-8 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-md transition active:scale-90"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <Link
              to="/calendar"
              onClick={() => triggerHaptic("light")}
              className="mx-2 mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-white/[0.09] px-5 text-[15px] font-semibold transition active:scale-95"
            >
              <CalendarDays className="size-4" />
              {t("Watch calendar")}
            </Link>
          </section>
        </div>
      )}
    </CinemaScreen>
  );
}

/** The newest saved title as a large card: artwork, genre and runtime, then rating, votes, share. */
function FeaturedCard({ item, onRemove }: { item: LibraryEntry; onRemove: () => void }) {
  const { t } = useTranslation();
  const { data: details } = useQuery({
    queryKey: ["cinema-featured", item.mediaType, item.mediaId],
    queryFn: () => tmdbFetch<FeaturedDetails>(`${item.mediaType}/${item.mediaId}`),
    staleTime: 1000 * 60 * 60,
  });

  const image = details?.backdrop_path
    ? `https://image.tmdb.org/t/p/w780${details.backdrop_path}`
    : (posterUrl(details?.poster_path ?? item.posterPath) ?? null);

  const genre = details?.genres?.[0]?.name;
  const minutes =
    item.mediaType === "movie" ? details?.runtime : (details?.episode_run_time?.[0] ?? null);
  const length = minutes
    ? formatRuntime(minutes)
    : item.mediaType === "tv" && details?.number_of_seasons
      ? t(details.number_of_seasons === 1 ? "{count} season" : "{count} seasons", {
          count: details.number_of_seasons,
        })
      : null;
  const meta = [genre ? t(genre) : null, length].filter(Boolean).join(" · ");

  const share = async () => {
    triggerHaptic("light");
    const url = `${window.location.origin}/title/${item.mediaId}/${item.mediaType}`;
    try {
      if (navigator.share) await navigator.share({ title: item.title, url });
      else await navigator.clipboard.writeText(url);
    } catch {
      // The viewer dismissed the share sheet, or clipboard access was refused.
    }
  };

  const open = {
    to: "/title/$id/$type",
    params: { id: item.mediaId, type: item.mediaType },
  } as const;

  return (
    <div className="relative aspect-[0.98] overflow-hidden rounded-[32px] bg-[#1a1a1a]">
      <Link {...open} aria-label={item.title} className="absolute inset-0 block">
        {image && <img src={image} alt="" className="size-full object-cover" />}
        <span className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />
      </Link>

      <button
        type="button"
        onClick={onRemove}
        aria-label={t("Remove {title} from your list", { title: item.title })}
        className="absolute right-4 top-4 flex size-10 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition active:scale-90"
      >
        <Trash2 className="size-[18px]" />
      </button>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center px-5 pb-5">
        <h3 className="line-clamp-2 text-center font-display text-[34px] font-black uppercase leading-[0.95] tracking-tight drop-shadow-lg">
          {item.title}
        </h3>

        <div className="pointer-events-auto mt-4 flex items-center gap-3">
          <Link
            {...open}
            search={{ play: true }}
            aria-label={t("Play")}
            onClick={() => triggerHaptic("medium")}
            className="flex size-9 items-center justify-center rounded-full bg-white/85 text-black transition active:scale-90"
          >
            <Play className="size-4 translate-x-px fill-current" />
          </Link>
          {meta && <span className="text-[19px] font-medium text-white/90">{meta}</span>}
        </div>

        <div className="pointer-events-auto mt-4 flex items-center gap-7 text-[19px] font-medium">
          <span className="flex items-center gap-2">
            <Star className="size-7" strokeWidth={1.8} />
            {details?.vote_average ? details.vote_average.toFixed(1) : "–"}
          </span>
          <span className="flex items-center gap-2">
            <Users className="size-7" strokeWidth={1.8} />
            {details?.vote_count ? compact.format(details.vote_count) : "–"}
          </span>
          <button
            type="button"
            onClick={() => void share()}
            aria-label={t("Share")}
            className="flex items-center gap-2 transition active:scale-90"
          >
            <Share2 className="size-7" strokeWidth={1.8} />
            {t("Share")}
          </button>
        </div>
      </div>
    </div>
  );
}

function EmptyState({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action?: { to: "/" | "/account"; label: string };
}) {
  return (
    <div className="mx-5 rounded-[32px] bg-[#121212] px-6 py-12 text-center">
      <h2 className="text-[22px] font-bold">{title}</h2>
      <p className="mx-auto mt-2 max-w-xs text-[15px] leading-relaxed text-white/55">{text}</p>
      {action && (
        <Link
          to={action.to}
          onClick={() => triggerHaptic("light")}
          className="mt-6 inline-flex h-12 items-center rounded-full bg-white px-7 text-[16px] font-bold text-black transition active:scale-95"
        >
          {action.label}
        </Link>
      )}
    </div>
  );
}
