import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Bookmark, Compass, Play, Sparkles, Trash2 } from "lucide-react";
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
    <div className="min-h-screen bg-background pb-24 text-foreground">
      <MobileHeader />

      <main className="px-4 pt-4 sm:px-6 lg:px-10 max-w-screen-2xl mx-auto">
        {/* Page Header */}
        <div className="section-heading mb-6 mt-2 fade-up">
          <div className="flex items-center justify-between">
            <div>
              <p className="mb-1 text-[10px] font-black uppercase tracking-[0.18em] text-primary/80">
                PERSONAL LIBRARY
              </p>
              <h1 className="font-display text-2xl font-black tracking-tight text-foreground sm:text-3xl">
                My List
              </h1>
            </div>
            {state === "ready" && items.length > 0 && (
              <span className="rounded-full border border-foreground/10 bg-foreground/[0.05] px-3 py-1 text-xs font-bold text-foreground/60">
                {items.length} {items.length === 1 ? "title" : "titles"}
              </span>
            )}
          </div>
        </div>

        {state === "loading" && (
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-4 md:grid-cols-6 lg:grid-cols-7">
            {Array.from({ length: 9 }).map((_, i) => (
              <div key={i} className="flex flex-col gap-2">
                <div className="skeleton aspect-[2/3] w-full rounded-xl" />
                <div className="skeleton h-3 w-4/5 rounded" />
                <div className="skeleton h-2.5 w-1/2 rounded" />
              </div>
            ))}
          </div>
        )}

        {state === "signed-out" && (
          <div className="mt-8 rounded-2xl border border-foreground/10 bg-foreground/[0.04] p-8 text-center backdrop-blur-sm">
            <div className="mx-auto flex size-16 items-center justify-center rounded-full border border-primary/30 bg-primary/10 text-primary shadow-lg shadow-primary/20">
              <Bookmark className="size-8" />
            </div>
            <h3 className="mt-4 font-display text-lg font-bold text-foreground">
              Sign in to sync your watchlist
            </h3>
            <p className="mt-2 mx-auto max-w-xs text-sm text-muted-foreground">
              Save your favorite movies and series across all your devices.
            </p>
            <Link
              to="/account"
              className="btn-glow mt-6 inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-bold text-white shadow-lg shadow-primary/30"
            >
              <Sparkles className="size-4" /> Sign In
            </Link>
          </div>
        )}

        {state === "ready" && items.length === 0 && (
          <div className="mt-16 flex flex-col items-center justify-center text-center">
            <div className="relative">
              <div className="absolute -inset-4 rounded-full bg-primary/10 blur-xl" />
              <div className="relative flex size-20 items-center justify-center rounded-full border border-foreground/10 bg-foreground/[0.05] text-muted-foreground">
                <Bookmark className="size-9" />
              </div>
            </div>
            <h3 className="mt-6 font-display text-lg font-bold text-foreground">Your list is empty</h3>
            <p className="mt-2 max-w-xs text-sm text-muted-foreground">
              Explore trending movies and series, and tap the bookmark icon to save them for later.
            </p>
            <Link
              to="/"
              className="btn-glow mt-6 inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-bold text-white shadow-lg shadow-primary/30"
            >
              <Compass className="size-4" /> Explore Catalog
            </Link>
          </div>
        )}

        {/* Watchlist Grid */}
        <div className="mt-2 grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8">
          {items.map((item) => (
            <Link
              key={`${item.mediaType}-${item.mediaId}`}
              to="/title/$id/$type"
              params={{ id: item.mediaId, type: item.mediaType }}
              onClick={() => triggerHaptic("light")}
              className="group relative min-w-0 text-left"
            >
              <div className="poster-card aspect-[2/3] overflow-hidden bg-surface transition-transform duration-300 group-hover:scale-[1.03]">
                {item.posterPath ? (
                  <img
                    src={`https://image.tmdb.org/t/p/w500${item.posterPath}`}
                    alt={item.title}
                    loading="lazy"
                    className="size-full object-cover transition duration-300 group-hover:brightness-110"
                  />
                ) : (
                  <div className="flex size-full items-center justify-center bg-foreground/5 text-xs text-muted-foreground">
                    No image
                  </div>
                )}

                {/* Hover play overlay */}
                <div className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-all duration-300 group-hover:bg-black/30 group-hover:opacity-100">
                  <div className="flex size-10 items-center justify-center rounded-full bg-white/90 shadow-xl">
                    <Play className="size-4 fill-black text-black" />
                  </div>
                </div>

                {/* Media type badge */}
                <span className="absolute left-1.5 top-1.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-white backdrop-blur-md">
                  {item.mediaType === "tv" ? "TV" : "Movie"}
                </span>

                {/* Quick remove button — only shown on hover */}
                <button
                  type="button"
                  onClick={(e) => handleRemove(e, item)}
                  className="absolute right-1.5 top-1.5 flex size-7 items-center justify-center rounded-full bg-black/70 text-white/70 opacity-0 backdrop-blur-md transition-all duration-200 hover:bg-destructive hover:text-white group-hover:opacity-100"
                  aria-label="Remove from watchlist"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>

              <p className="mt-1.5 truncate text-xs font-bold text-foreground/90">{item.title}</p>
              <p className="text-[10px] text-muted-foreground capitalize">
                {item.mediaType === "tv" ? "Series" : "Movie"}
              </p>
            </Link>
          ))}
        </div>
      </main>
    </div>
  );
}
