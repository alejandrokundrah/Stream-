import { createFileRoute, Link } from "@tanstack/react-router";
import { CalendarDays, Compass, Trash2 } from "lucide-react";
import { UserRoundArrowLeftIcon } from "@/components/UserRoundArrowLeftIcon";
import { WatchlistIcon } from "@/components/WatchlistIcon";
import { removeFromWatchlist, type LibraryEntry, useWatchlist } from "../lib/library-supabase";
import { triggerHaptic } from "../lib/haptics";
import {
  GridSkeleton,
  PageShell,
  PosterGrid,
  PosterTile,
  PrimaryLink,
  StateMessage,
} from "../components/page";
import { posterUrl } from "../lib/tmdb-browse";
import { useTranslation } from "../lib/i18n";
import { CinemaCollection } from "../components/cinema/CinemaCollection";
import { useCinemaSkinAnywhere as useCinemaSkin } from "../lib/skin";

export const Route = createFileRoute("/watchlist")({ component: WatchlistRoute });

function WatchlistRoute() {
  return useCinemaSkin() ? <CinemaCollection /> : <WatchlistPage />;
}

function WatchlistPage() {
  const { t } = useTranslation();
  const { items, status: state, refresh } = useWatchlist();

  const handleRemove = async (e: React.MouseEvent, item: LibraryEntry) => {
    e.preventDefault();
    e.stopPropagation();
    triggerHaptic("light");
    try {
      const removed = await removeFromWatchlist(item);
      if (!removed) await refresh();
    } catch (error) {
      console.error("Could not remove item from watchlist:", error);
      await refresh();
    }
  };

  return (
    <PageShell title={t("My List")}>
      <div className="px-5 pt-2">
        <Link
          to="/calendar"
          className="inline-flex h-12 items-center gap-2 rounded-full bg-surface px-6 shadow-[0_0_0_1px_var(--border)] text-sm font-semibold transition active:scale-95"
        >
          <CalendarDays className="size-4" />
          {t("Watch calendar")}
        </Link>
      </div>
      {state === "ready" && items.length > 0 && (
        <p className="px-5 pt-2 text-sm text-muted-foreground">
          {items.length === 1
            ? t("{count} title saved", { count: items.length })
            : t("{count} titles saved", { count: items.length })}
        </p>
      )}

      {state === "loading" && <GridSkeleton count={9} />}

      {state === "signed-out" && (
        <StateMessage
          icon={WatchlistIcon}
          title={t("Sign in to sync your watchlist")}
          text={t("Save your favorite movies and series across all your devices.")}
        >
          <PrimaryLink to="/account" icon={UserRoundArrowLeftIcon}>
            {t("Sign In")}
          </PrimaryLink>
        </StateMessage>
      )}

      {state === "error" && (
        <StateMessage
          title={t("Your list is unavailable")}
          text={t("Please try again in a moment.")}
        />
      )}

      {state === "ready" && items.length === 0 && (
        <StateMessage
          icon={WatchlistIcon}
          title={t("Your list is empty")}
          text={t(
            "Explore trending movies and series, and tap the bookmark icon to save them for later.",
          )}
        >
          <PrimaryLink to="/" icon={Compass}>
            {t("Explore Catalog")}
          </PrimaryLink>
        </StateMessage>
      )}

      {items.length > 0 && (
        <PosterGrid>
          {items.map((item) => (
            <PosterTile
              key={`${item.mediaType}-${item.mediaId}`}
              to="/title/$id/$type"
              params={{ id: item.mediaId, type: item.mediaType }}
              image={posterUrl(item.posterPath)}
              name={item.title}
              detail={item.mediaType === "tv" ? t("Series") : t("Movie")}
              action={
                <button
                  type="button"
                  onClick={(e) => handleRemove(e, item)}
                  aria-label={t("Remove {title} from your list", { title: item.title })}
                  className="absolute right-1.5 top-1.5 flex size-8 items-center justify-center rounded-full bg-black/70 text-white backdrop-blur-md transition active:scale-90 desk:opacity-0 desk:group-hover:opacity-100"
                >
                  <Trash2 className="size-4" />
                </button>
              }
            />
          ))}
        </PosterGrid>
      )}
    </PageShell>
  );
}
