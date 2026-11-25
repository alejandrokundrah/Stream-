import { Link } from "@tanstack/react-router";
import { Search, Star, X } from "lucide-react";
import type { RefObject } from "react";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import { CinemaBackButton, CinemaBell, CinemaChip, CinemaScreen } from "./CinemaChrome";

export type CinemaCatalogItem = {
  id: number;
  title: string;
  poster: string;
  year: string;
  genre?: string | undefined;
  rating?: string | undefined;
};

/**
 * Cinema skin version of the Movies and TV Series list pages. Both routes keep their own data
 * logic (search, genre filter, infinite loading) and hand the result to this view, so switching
 * skins never resets what the viewer typed or picked.
 */
export function CinemaCatalog({
  title,
  type,
  searchPlaceholder,
  genres,
  genre,
  onGenre,
  query,
  onQuery,
  items,
  loading,
  error,
  errorTitle,
  emptyTitle,
  loadMoreRef,
  loadingMore,
  loadMoreLabel,
}: {
  title: string;
  type: "movie" | "tv";
  searchPlaceholder: string;
  genres: string[];
  genre: string;
  onGenre: (genre: string) => void;
  query: string;
  onQuery: (query: string) => void;
  items: CinemaCatalogItem[];
  loading: boolean;
  error: boolean;
  errorTitle: string;
  emptyTitle: string;
  loadMoreRef: RefObject<HTMLDivElement | null>;
  loadingMore: boolean;
  loadMoreLabel: string;
}) {
  const { t } = useTranslation();

  return (
    <CinemaScreen>
      <header className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center px-5 pb-5 pt-2">
        <CinemaBackButton />
        <h1 className="text-center text-[30px] font-bold tracking-tight">{title}</h1>
        <div className="flex justify-end">
          <CinemaBell />
        </div>
      </header>

      <div className="px-5 pb-5">
        <label className="flex h-[52px] items-center gap-3 rounded-full bg-white/[0.09] px-4 text-white/55 transition focus-within:bg-white/[0.14] focus-within:text-white">
          <Search className="size-[26px] shrink-0 text-white/80" strokeWidth={1.9} />
          <input
            type="text"
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            enterKeyHint="search"
            className="min-w-0 flex-1 bg-transparent text-[19px] font-medium text-white outline-none placeholder:text-white/55"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                onQuery("");
              }}
              aria-label={t("Clear search")}
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition active:scale-90"
            >
              <X className="size-4" strokeWidth={2.4} />
            </button>
          )}
        </label>
      </div>

      {genres.length > 1 && (
        <div
          role="group"
          aria-label={t("Categories")}
          className="no-scrollbar flex gap-2.5 overflow-x-auto px-5 pb-6 [scrollbar-width:none]"
        >
          {genres.map((option) => (
            <CinemaChip key={option} active={genre === option} onClick={() => onGenre(option)}>
              {t(option)}
            </CinemaChip>
          ))}
        </div>
      )}

      {loading && (
        <div className="grid grid-cols-3 gap-3 px-5" aria-hidden="true">
          {Array.from({ length: 12 }).map((_, index) => (
            <div key={index}>
              <div className="aspect-[0.67] animate-pulse rounded-[22px] bg-white/[0.07]" />
              <div className="mt-2.5 h-3.5 w-4/5 animate-pulse rounded-full bg-white/[0.07]" />
            </div>
          ))}
        </div>
      )}

      {error && <Message title={errorTitle} text={t("Please try again in a moment.")} />}

      {!loading && !error && items.length === 0 && <Message title={emptyTitle} />}

      {items.length > 0 && (
        <div className="grid grid-cols-3 gap-x-3 gap-y-6 px-5">
          {items.map((item) => (
            <Link
              key={item.id}
              to="/title/$id/$type"
              params={{ id: String(item.id), type }}
              aria-label={item.title}
              onClick={() => triggerHaptic("light")}
              className="group block min-w-0 transition active:scale-95"
            >
              <div className="relative aspect-[0.67] overflow-hidden rounded-[22px] bg-white/[0.08]">
                <img src={item.poster} alt="" loading="lazy" className="size-full object-cover" />
                {item.rating && (
                  <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-black/55 px-2 py-1 text-[12px] font-semibold backdrop-blur-md">
                    <Star className="size-3 fill-current" />
                    {item.rating}
                  </span>
                )}
              </div>
              <p className="mt-2.5 line-clamp-2 text-[15px] font-semibold leading-tight">
                {item.title}
              </p>
              <p className="mt-1 truncate text-[13px] text-white/50">
                {[item.year, item.genre ? t(item.genre) : null].filter(Boolean).join(" · ")}
              </p>
            </Link>
          ))}
        </div>
      )}

      <div ref={loadMoreRef} className="flex min-h-16 items-center justify-center py-8">
        {loadingMore && (
          <div className="flex items-center gap-2 text-[15px] font-medium text-white/50">
            <div className="size-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
            {t(loadMoreLabel)}
          </div>
        )}
      </div>
    </CinemaScreen>
  );
}

function Message({ title, text }: { title: string; text?: string }) {
  return (
    <div className="mx-5 rounded-[32px] bg-[#121212] px-6 py-12 text-center">
      <h2 className="text-[22px] font-bold">{title}</h2>
      {text && (
        <p className="mx-auto mt-2 max-w-xs text-[15px] leading-relaxed text-white/55">{text}</p>
      )}
    </div>
  );
}
