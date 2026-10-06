import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Bookmark, Compass, Trash2 } from "lucide-react";
import {
  loadWatchlist,
  removeFromWatchlist,
  usesDeviceLibrary,
  type LibraryEntry,
} from "../lib/library";
import { triggerHaptic } from "../lib/haptics";
import { MobileHeader } from "../components/MobileHeader";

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
    <div className="min-h-screen bg-[#090a0f] pb-24 text-foreground">
      <MobileHeader />

      <main className="px-4 pt-4 sm:px-6">
        <div className="flex items-center justify-between pb-3">
          <div>
            <h1 className="font-display text-xl font-extrabold tracking-tight text-white sm:text-3xl">
              My List
            </h1>
            <p className="text-xs text-muted-foreground">
              {items.length} {items.length === 1 ? "saved title" : "saved titles"}
            </p>
          </div>
        </div>

        {state === "loading" && (
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-4 md:grid-cols-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex flex-col gap-2">
                <div className="skeleton aspect-[2/3] w-full rounded-xl" />
                <div className="skeleton h-3 w-4/5 rounded" />
                <div className="skeleton h-2.5 w-1/2 rounded" />
              </div>
            ))}
          </div>
        )}

        {state === "signed-out" && (
          <div className="mt-8 rounded-2xl border border-white/10 bg-white/[0.04] p-6 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary/20 text-primary">
              <Bookmark className="size-6" />
            </div>
            <h3 className="mt-3 font-display text-base font-bold text-white">
              Sign in to sync watchlist
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Save your favorite movies and series across your devices.
            </p>
            <Link
              to="/account"
              className="mt-4 inline-flex rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-primary/30"
            >
              Sign In
            </Link>
          </div>
        )}

        {state === "ready" && items.length === 0 && (
          <div className="mt-12 flex flex-col items-center justify-center text-center">
            <div className="flex size-16 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-muted-foreground">
              <Bookmark className="size-8" />
            </div>
            <h3 className="mt-4 font-display text-base font-bold text-white">Your list is empty</h3>
            <p className="mt-1.5 max-w-xs text-xs text-muted-foreground">
              Explore trending movies and series, and tap the bookmark icon to save them for later.
            </p>
            <Link
              to="/"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-primary/30 active:scale-95 transition-transform"
            >
              <Compass className="size-4" /> Explore Catalog
            </Link>
          </div>
        )}

        {/* Watchlist Grid */}
        <div className="mt-2 grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
          {items.map((item) => (
            <Link
              key={`${item.mediaType}-${item.mediaId}`}
              to="/title/$id/$type"
              params={{ id: item.mediaId, type: item.mediaType }}
              onClick={() => triggerHaptic("light")}
              className="group relative min-w-0 text-left active:scale-95 transition-transform"
            >
              <div className="poster-card aspect-[2/3] overflow-hidden bg-surface">
                {item.posterPath ? (
                  <img
                    src={`https://image.tmdb.org/t/p/w500${item.posterPath}`}
                    alt={item.title}
                    loading="lazy"
                    className="size-full object-cover transition group-hover:scale-105"
                  />
                ) : (
                  <div className="flex size-full items-center justify-center bg-white/5 text-xs text-muted-foreground">
                    No image
                  </div>
                )}

                {/* Media type badge */}
                <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-white backdrop-blur-md">
                  {item.mediaType === "tv" ? "TV" : "Movie"}
                </span>

                {/* Quick remove button */}
                <button
                  type="button"
                  onClick={(e) => handleRemove(e, item)}
                  className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full bg-black/75 text-white/80 transition hover:bg-destructive hover:text-white"
                  aria-label="Remove from watchlist"
                >
                  <Trash2 className="size-3" />
                </button>
              </div>

              <p className="mt-1 truncate text-xs font-bold text-white/90">{item.title}</p>
            </Link>
          ))}
        </div>
      </main>
    </div>
  );
}
