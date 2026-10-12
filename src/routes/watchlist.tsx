import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Compass, Sparkles, Trash2 } from "lucide-react";
import { WatchlistIcon } from "@/components/WatchlistIcon";
import {
  loadWatchlist,
  removeFromWatchlist,
  usesDeviceLibrary,
  type LibraryEntry,
} from "../lib/library";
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

export const Route = createFileRoute("/watchlist")({ component: WatchlistPage });

type State = "loading" | "signed-out" | "ready" | "error";

function WatchlistPage() {
  const [items, setItems] = useState<LibraryEntry[]>([]);
  const [state, setState] = useState<State>("loading");
  const onDevice = usesDeviceLibrary();

  useEffect(() => {
    let active = true;
    void loadWatchlist().then((result) => {
      if (!active) return;
      if (result.status === "ready") {
        setItems(result.items);
        setState("ready");
        return;
      }
      setState(result.status);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleRemove = async (e: React.MouseEvent, item: LibraryEntry) => {
    e.preventDefault();
    e.stopPropagation();
    triggerHaptic("light");
    setItems((prev) =>
      prev.filter((i) => !(i.mediaId === item.mediaId && i.mediaType === item.mediaType)),
    );
    await removeFromWatchlist(item);
  };

  return (
    <PageShell title="My List">
      {state === "ready" && items.length > 0 && (
        <p className="px-5 pt-2 text-sm text-muted-foreground">
          {items.length} {items.length === 1 ? "title" : "titles"} saved
        </p>
      )}

      {state === "loading" && <GridSkeleton count={9} />}

      {state === "signed-out" && (
        <StateMessage
          icon={WatchlistIcon}
          title="Sign in to sync your watchlist"
          text="Save your favorite movies and series across all your devices."
        >
          <PrimaryLink to="/account" icon={Sparkles}>
            Sign In
          </PrimaryLink>
        </StateMessage>
      )}

      {state === "error" && (
        <StateMessage title="Your list is unavailable" text="Please try again in a moment." />
      )}

      {state === "ready" && items.length === 0 && (
        <StateMessage
          icon={WatchlistIcon}
          title="Your list is empty"
          text="Explore trending movies and series, and tap the bookmark icon to save them for later."
        >
          <PrimaryLink to="/" icon={Compass}>
            Explore Catalog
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
              detail={item.mediaType === "tv" ? "Series" : "Movie"}
              action={
                <button
                  type="button"
                  onClick={(e) => handleRemove(e, item)}
                  aria-label={`Remove ${item.title} from your list`}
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
