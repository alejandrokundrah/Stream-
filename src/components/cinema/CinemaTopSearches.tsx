import { Link } from "@tanstack/react-router";
import { Play, Search } from "lucide-react";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import { genreLine, titleLinkProps, type BrowseTitle } from "../../lib/tmdb-browse";
import { CinemaBackButton, CinemaBell, CinemaMessage, CinemaScreen } from "./CinemaChrome";

/**
 * Cinema skin Top Searches: the same trending titles as the classic page, as rounded dark rows
 * with a wide thumbnail, the title, its genres and a white play button.
 */
export function CinemaTopSearches({
  titles,
  loading,
  error,
}: {
  titles: BrowseTitle[];
  loading: boolean;
  error: boolean;
}) {
  const { t } = useTranslation();

  return (
    <CinemaScreen>
      <header className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center px-5 pb-5 pt-2">
        <CinemaBackButton />
        <h1 className="text-center text-[30px] font-bold tracking-tight">{t("Top Searches")}</h1>
        <div className="flex justify-end">
          <CinemaBell />
        </div>
      </header>

      <div className="px-5 pb-6">
        <Link
          to="/search"
          onClick={() => triggerHaptic("light")}
          aria-label={t("Search titles")}
          className="flex h-[52px] items-center gap-3 rounded-full bg-white/[0.09] px-4 text-white/55 transition active:scale-[0.98]"
        >
          <Search className="size-[26px] shrink-0 text-white/80" strokeWidth={1.9} />
          <span className="truncate text-[19px] font-medium">{t("Search....")}</span>
        </Link>
      </div>

      {loading ? (
        <ul className="space-y-3 px-5" aria-hidden="true">
          {Array.from({ length: 6 }).map((_, index) => (
            <li key={index} className="flex items-center gap-4 rounded-[28px] bg-[#121212] p-3">
              <div className="aspect-[16/10] w-[38%] max-w-[190px] shrink-0 animate-pulse rounded-[20px] bg-white/[0.07]" />
              <div className="h-10 flex-1 animate-pulse rounded-full bg-white/[0.07]" />
            </li>
          ))}
        </ul>
      ) : error ? (
        <CinemaMessage title={t("Top searches are unavailable right now.")} />
      ) : (
        <ul className="space-y-3 px-5">
          {titles.map((title) => (
            <li key={`${title.type}-${title.id}`}>
              <Link
                {...titleLinkProps(title)}
                onClick={() => triggerHaptic("light")}
                className="flex items-center gap-4 rounded-[28px] bg-[#121212] p-3 transition active:scale-[0.98]"
              >
                <div className="aspect-[16/10] w-[38%] max-w-[190px] shrink-0 overflow-hidden rounded-[20px] bg-white/[0.08]">
                  {(title.backdrop ?? title.poster) && (
                    <img
                      src={title.backdrop ?? title.poster ?? ""}
                      alt=""
                      loading="lazy"
                      className="size-full object-cover object-top"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-[17px] font-bold leading-snug">{title.name}</p>
                  <p className="mt-0.5 truncate text-[14px] text-white/50">{genreLine(title, t)}</p>
                </div>
                <span className="mr-1 flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-black">
                  <Play className="size-[17px] translate-x-px fill-current" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </CinemaScreen>
  );
}
