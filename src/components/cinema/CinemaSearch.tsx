import { Link } from "@tanstack/react-router";
import { Play, Search, SlidersHorizontal, Star, X } from "lucide-react";
import { CinemaAddonSearch } from "./CinemaAddonRails";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import type { LibraryEntry } from "../../lib/library-supabase";
import { genreLine, posterUrl, titleLinkProps, type BrowseTitle } from "../../lib/tmdb-browse";
import {
  CinemaBackButton,
  CinemaChip,
  CinemaMessage,
  CinemaRail,
  CinemaScreen,
  CinemaSectionHeading,
  CinemaSeeAll,
} from "./CinemaChrome";

export type CinemaSearchType = "all" | "movie" | "tv";

const FILTERS: { value: CinemaSearchType; label: string }[] = [
  { value: "all", label: "All" },
  { value: "movie", label: "Movies" },
  { value: "tv", label: "Series" },
];

type CinemaSearchProps = {
  query: string;
  onQuery: (query: string) => void;
  /** Called when the search is submitted from the keyboard. */
  onSubmit: () => void;
  filterOpen: boolean;
  onToggleFilter: () => void;
  typeFilter: CinemaSearchType;
  onTypeFilter: (type: CinemaSearchType) => void;
  /** True while the typed text is still being looked up. */
  searching: boolean;
  error: boolean;
  results: BrowseTitle[];
  /** Remember the search term when a result is opened. */
  onOpenResult: () => void;
  recent: {
    items: string[];
    remove: (term: string) => void;
    clear: () => void;
  };
  recommendedLoading: boolean;
  recommended: BrowseTitle[];
  viewed: LibraryEntry[];
};

/**
 * Cinema skin Search: the same field, Movies/Series filter, results, last searches, recommended and
 * recently viewed as the classic page, drawn like the rest of the skin. The route keeps the logic.
 */
export function CinemaSearch({
  query,
  onQuery,
  onSubmit,
  filterOpen,
  onToggleFilter,
  typeFilter,
  onTypeFilter,
  searching,
  error,
  results,
  onOpenResult,
  recent,
  recommendedLoading,
  recommended,
  viewed,
}: CinemaSearchProps) {
  const { t } = useTranslation();
  const trimmed = query.trim();

  return (
    <CinemaScreen>
      <header className="flex items-center gap-3 px-5 pb-5 pt-2">
        <CinemaBackButton />
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
          className="flex h-[52px] min-w-0 flex-1 items-center gap-3 rounded-full bg-white/[0.09] px-4 text-white/55 transition focus-within:bg-white/[0.14] focus-within:text-white"
        >
          <Search className="size-[26px] shrink-0 text-white/80" strokeWidth={1.9} />
          <input
            autoFocus
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            placeholder={t("Search....")}
            aria-label={t("Search titles")}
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
        </form>
        <button
          type="button"
          onClick={() => {
            triggerHaptic("selection");
            onToggleFilter();
          }}
          aria-label={t("Filter results")}
          aria-pressed={filterOpen}
          className={`flex size-[52px] shrink-0 items-center justify-center rounded-full transition active:scale-90 ${
            filterOpen ? "bg-white text-black" : "bg-white/[0.09] text-white"
          }`}
        >
          <SlidersHorizontal className="size-6" strokeWidth={1.9} />
        </button>
      </header>

      {filterOpen && (
        <div role="group" aria-label={t("Show")} className="flex gap-2.5 px-5 pb-6">
          {FILTERS.map((option) => (
            <CinemaChip
              key={option.value}
              active={typeFilter === option.value}
              onClick={() => onTypeFilter(option.value)}
            >
              {t(option.label)}
            </CinemaChip>
          ))}
        </div>
      )}

      {trimmed.length >= 2 ? (
        <section aria-live="polite">
          <CinemaSectionHeading
            title={t("Results")}
            action={
              <span className="text-[15px] font-medium text-white/50">
                {searching ? "Searching…" : `${results.length} titles`}
              </span>
            }
          />
          <div className="mt-4">
            {error ? (
              <CinemaMessage title={t("Search is temporarily unavailable.")} />
            ) : results.length > 0 ? (
              <div className="grid grid-cols-3 gap-x-3 gap-y-6 px-5 desk:grid-cols-6 desk:gap-x-5 desk:gap-y-8">
                {results.map((title) => (
                  <Link
                    key={`${title.type}-${title.id}`}
                    {...titleLinkProps(title)}
                    aria-label={title.name}
                    onClick={() => {
                      triggerHaptic("light");
                      onOpenResult();
                    }}
                    className="block min-w-0 transition active:scale-95"
                  >
                    <div className="relative aspect-[0.67] overflow-hidden rounded-[22px] bg-white/[0.08]">
                      {title.poster && (
                        <img
                          src={title.poster}
                          alt=""
                          loading="lazy"
                          className="size-full object-cover"
                        />
                      )}
                      {title.rating && (
                        <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-black/55 px-2 py-1 text-[12px] font-semibold backdrop-blur-md">
                          <Star className="size-3 fill-current" />
                          {title.rating}
                        </span>
                      )}
                    </div>
                    <p className="mt-2.5 line-clamp-2 text-[15px] font-semibold leading-tight">
                      {title.name}
                    </p>
                    <p className="mt-1 truncate text-[13px] text-white/50">{genreLine(title)}</p>
                  </Link>
                ))}
              </div>
            ) : (
              !searching && <CinemaMessage title={`No titles matched “${trimmed}”.`} />
            )}
          </div>
          <CinemaAddonSearch query={query} type={typeFilter} />
        </section>
      ) : (
        <div className="space-y-9">
          {recent.items.length > 0 && (
            <section aria-label={t("Last searches")}>
              <CinemaSectionHeading
                title={t("Last Search")}
                action={
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic("light");
                      recent.clear();
                    }}
                    className="text-[17px] font-semibold text-white transition active:opacity-60"
                  >
                    {t("Clear All")}
                  </button>
                }
              />
              <ul className="mt-4 flex flex-wrap gap-2.5 px-5">
                {recent.items.map((term) => (
                  <li
                    key={term}
                    className="flex items-center gap-1 rounded-full bg-white/[0.09] py-1 pl-5 pr-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic("selection");
                        onQuery(term);
                      }}
                      className="py-1.5 text-[16px] font-medium text-white/85"
                    >
                      {term}
                    </button>
                    <button
                      type="button"
                      onClick={() => recent.remove(term)}
                      aria-label={`Remove ${term}`}
                      className="flex size-8 items-center justify-center rounded-full text-white/60 transition active:scale-90"
                    >
                      <X className="size-4" strokeWidth={2.2} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-label={t("Recommended for you")}>
            <CinemaSectionHeading
              title={t("Recommended for you")}
              action={<CinemaSeeAll to="/explore" />}
            />
            {recommendedLoading ? (
              <div className="mt-4 flex gap-3 overflow-hidden px-5" aria-hidden="true">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div
                    key={index}
                    className="aspect-[0.83] w-[44vw] max-w-[220px] shrink-0 animate-pulse rounded-[28px] bg-white/[0.07]"
                  />
                ))}
              </div>
            ) : (
              recommended.length > 0 && (
                <CinemaRail className="snap-x snap-mandatory gap-3">
                  {recommended.map((title) => (
                    <Link
                      key={`${title.type}-${title.id}`}
                      {...titleLinkProps(title)}
                      aria-label={title.name}
                      onClick={() => triggerHaptic("light")}
                      className="relative block aspect-[0.83] w-[44vw] max-w-[220px] shrink-0 snap-start overflow-hidden rounded-[28px] bg-white/[0.08] transition active:scale-[0.97]"
                    >
                      <img
                        src={title.poster ?? ""}
                        alt=""
                        loading="lazy"
                        className="size-full object-cover"
                      />
                      {title.rating && (
                        <span className="absolute left-3 top-3 flex items-center gap-1 rounded-full bg-black/55 px-3 py-1.5 text-[15px] font-semibold backdrop-blur-md">
                          <Star className="size-3.5 fill-current" />
                          {title.rating}
                        </span>
                      )}
                    </Link>
                  ))}
                </CinemaRail>
              )
            )}
          </section>

          {viewed.length > 0 && (
            <section aria-label={t("Recently viewed")}>
              <CinemaSectionHeading title={t("Recently Viewed")} />
              <ul className="mt-4 space-y-3 px-5">
                {viewed.map((item) => {
                  const image = posterUrl(item.posterPath);
                  return (
                    <li key={`${item.mediaType}-${item.mediaId}`}>
                      <Link
                        to="/title/$id/$type"
                        params={{
                          id: item.mediaId,
                          type: item.mediaType === "tv" ? "tv" : "movie",
                        }}
                        onClick={() => triggerHaptic("light")}
                        className="flex items-center gap-4 rounded-[28px] bg-[#121212] p-3 transition active:scale-[0.98]"
                      >
                        <div className="aspect-[16/10] w-[38%] max-w-[170px] shrink-0 overflow-hidden rounded-[20px] bg-white/[0.08]">
                          {image && (
                            <img
                              src={image}
                              alt=""
                              loading="lazy"
                              className="size-full object-cover object-top"
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[17px] font-bold">{item.title}</p>
                          <p className="mt-0.5 truncate text-[14px] text-white/50">
                            {item.mediaType === "tv" ? "Series" : "Movie"}
                          </p>
                        </div>
                        <span className="mr-1 flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-black">
                          <Play className="size-[17px] translate-x-px fill-current" />
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      )}
    </CinemaScreen>
  );
}
