import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { tmdbFetch } from "../../lib/tmdb-client";
import { loadHistory, removeFromHistory, type LibraryEntry } from "../../lib/library-supabase";
import {
  applyBrowseFilters,
  discoverTitles,
  posterUrl,
  titlesFromRows,
  type BrowseTitle,
  type TmdbRow,
} from "../../lib/tmdb-browse";
import { useProfiles } from "../../lib/profiles-supabase";
import { useProfileSettings } from "../../lib/settings-supabase";
import { useAllowMature } from "../../lib/mature";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import { BlobDefs } from "./CinemaCollection";
import { CinemaAddonRails } from "./CinemaAddonRails";
import { CinemaKidsRails } from "./CinemaKidsRails";
import {
  CinemaBell,
  CinemaRail,
  CinemaScreen,
  CinemaSectionHeading,
  CinemaSeeAll,
} from "./CinemaChrome";

const STALE = 1000 * 60 * 30;

type MenuLink = {
  label: string;
  href:
    | "/"
    | "/movies"
    | "/series"
    | "/live"
    | "/sports"
    | "/videos"
    | "/clips"
    | "/music"
    | "/kids"
    | "/mature";
  hideForKids?: boolean;
  /** Only listed when the profile has "Show 18+ content" on. */
  matureOnly?: boolean;
};

/** Everything the classic bottom bar and category rail offered, so no section becomes unreachable. */
const MENU: MenuLink[] = [
  { label: "All Movies", href: "/" },
  { label: "Movies", href: "/movies" },
  { label: "Series", href: "/series" },
  { label: "Live TV", href: "/live" },
  { label: "Sports", href: "/sports", hideForKids: true },
  { label: "Videos", href: "/videos", hideForKids: true },
  { label: "Clips", href: "/clips" },
  { label: "Music", href: "/music", hideForKids: true },
  { label: "Kids", href: "/kids" },
  { label: "18+", href: "/mature", hideForKids: true, matureOnly: true },
];

export function CinemaHome() {
  const { t } = useTranslation();
  const { isKids, activeProfile } = useProfiles();
  const { settings: profileSettings } = useProfileSettings(activeProfile?.id);
  const name = profileSettings?.display_name || activeProfile?.name || "";
  const allowMature = useAllowMature();
  const filters = useMemo(() => ({ allowMature, kidsOnly: isKids }), [allowMature, isKids]);

  return (
    <CinemaScreen>
      <header className="flex items-center gap-3 px-5 pb-5 pt-2">
        <CategoryMenu />
        <Link
          to="/search"
          onClick={() => triggerHaptic("light")}
          aria-label={t("Search")}
          className="flex h-[52px] min-w-0 flex-1 items-center gap-3 rounded-full px-4 text-white/55 ring-1 ring-white/25 transition active:scale-[0.98]"
        >
          <Search className="size-[26px] shrink-0 text-white/80" strokeWidth={1.9} />
          <span className="truncate text-[19px] font-medium">{t("Search")}</span>
        </Link>
        <CinemaBell />
      </header>

      <div className="px-5 pb-7">
        <h1 className="text-[30px] leading-[1.1] tracking-tight">
          <span className="font-extrabold">{t("Welcome")}</span>{" "}
          <span className="font-light text-white/85">{t("Back")}</span>
          {name && (
            <>
              <br />
              <span className="font-extrabold">{name}</span>
            </>
          )}
        </h1>
      </div>

      <CinemaHomeSections filters={filters} isKids={isKids} />
    </CinemaScreen>
  );
}

/** The shelves under the header (phone) or the hero (desktop and TV). */
export function CinemaHomeSections({
  filters,
  isKids,
}: {
  filters: { allowMature: boolean; kidsOnly: boolean };
  isKids: boolean;
}) {
  return (
    <div className="space-y-9 desk:space-y-12">
      <BlobDefs />
      {!isKids && <ContinueWatching />}
      <CinemaKidsRails filters={filters} />
      {!isKids && <CinemaAddonRails />}
      <Upcoming filters={filters} />
      <Animations filters={filters} />
    </div>
  );
}

/** "All Movies ⌄": the section picker. */
function CategoryMenu() {
  const { t } = useTranslation();
  const { isKids } = useProfiles();
  const [open, setOpen] = useState(false);
  const { activeProfile } = useProfiles();
  const { settings } = useProfileSettings(activeProfile?.id);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // Same rule as the classic category rail: the 18+ entry follows the profile's toggle.
  const matureOn = mounted && !isKids && Boolean(settings?.mature_content);
  const links = MENU.filter(
    (link) => !(isKids && link.hideForKids) && (!link.matureOnly || matureOn),
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          triggerHaptic("light");
          setOpen((value) => !value);
        }}
        className="flex items-center gap-2 rounded-full px-4 py-3.5 text-[17px] font-semibold leading-none text-white ring-1 ring-white/25 transition active:scale-95"
      >
        {t("All Movies")}
        <ChevronDown
          className={`size-5 text-white/80 transition-transform ${open ? "rotate-180" : ""}`}
          strokeWidth={2.4}
        />
      </button>

      {open && (
        <>
          <button
            type="button"
            aria-label={t("Close")}
            className="fixed inset-0 z-40 cursor-default"
            onClick={() => setOpen(false)}
          />
          <ul
            role="menu"
            className="absolute left-0 top-full z-50 mt-3 w-52 overflow-hidden rounded-3xl border border-white/10 bg-[#161616] py-2 shadow-2xl"
          >
            {links.map((link) => (
              <li key={link.label} role="none">
                <Link
                  to={link.href}
                  role="menuitem"
                  onClick={() => {
                    triggerHaptic("selection");
                    setOpen(false);
                  }}
                  className="block px-5 py-3 text-[17px] font-semibold text-white/85 transition hover:bg-white/[0.06] active:bg-white/10"
                >
                  {t(link.label)}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/* ── Continue Watching: tall posters with a progress bar ──────────────────── */

function ContinueWatching() {
  const { t } = useTranslation();
  const { activeProfile } = useProfiles();
  const { settings } = useProfileSettings(activeProfile?.id);
  const [items, setItems] = useState<LibraryEntry[]>([]);

  // Same source and "hidden" rule as the classic Continue Watching rail.
  useEffect(() => {
    let active = true;
    const refresh = () =>
      void loadHistory().then((history) => {
        if (!active) return;
        const hidden = settings?.hidden_continue_watching ?? [];
        setItems(
          history
            .filter((item) => !hidden.includes(`${item.mediaType}:${item.mediaId}`))
            .slice(0, 12),
        );
      });
    refresh();
    window.addEventListener("streamplus:library-changed", refresh);
    return () => {
      active = false;
      window.removeEventListener("streamplus:library-changed", refresh);
    };
  }, [settings]);

  if (items.length === 0) return null;

  return (
    <section>
      <CinemaSectionHeading
        title={t("Continue Watching")}
        action={<CinemaSeeAll to="/profile" />}
      />
      <CinemaRail className="gap-3">
        {items.map((item) => (
          <ContinueCard
            key={`${item.mediaType}-${item.mediaId}`}
            item={item}
            onRemove={() => {
              triggerHaptic("light");
              void removeFromHistory(item.mediaId, item.mediaType);
              setItems((prev) =>
                prev.filter((i) => !(i.mediaId === item.mediaId && i.mediaType === item.mediaType)),
              );
            }}
          />
        ))}
      </CinemaRail>
    </section>
  );
}

/** How far through the title the viewer is: saved seconds over the title's runtime from TMDB. */
function useWatchedFraction(item: LibraryEntry): number {
  const { data: runtimeSeconds } = useQuery({
    queryKey: ["cinema-runtime", item.mediaType, item.mediaId],
    queryFn: async () => {
      const details = await tmdbFetch<{ runtime?: number | null; episode_run_time?: number[] }>(
        `${item.mediaType}/${item.mediaId}`,
      );
      const minutes =
        item.mediaType === "movie" ? details.runtime : (details.episode_run_time?.[0] ?? null);
      // TMDB has no runtime for some titles; assume a typical film or episode length.
      return (minutes && minutes > 0 ? minutes : item.mediaType === "movie" ? 110 : 45) * 60;
    },
    staleTime: 1000 * 60 * 60 * 24 * 7,
  });
  const watched = item.progress ?? 0;
  if (watched <= 0 || !runtimeSeconds) return 0;
  return Math.min(1, Math.max(0.05, watched / runtimeSeconds));
}

function ContinueCard({ item, onRemove }: { item: LibraryEntry; onRemove: () => void }) {
  const { t } = useTranslation();
  const image = posterUrl(item.posterPath);
  const fraction = useWatchedFraction(item);

  return (
    <div className="group relative w-[30vw] min-w-[108px] max-w-[150px] shrink-0 desk:w-40 desk:max-w-none">
      <Link
        to="/title/$id/$type"
        params={{ id: item.mediaId, type: item.mediaType === "tv" ? "tv" : "movie" }}
        search={{ play: true }}
        aria-label={item.title}
        onClick={() => triggerHaptic("medium")}
        className="relative block transition active:scale-95"
      >
        <span
          style={{ clipPath: "url(#cinema-blob)" }}
          className="block aspect-square w-full bg-white/[0.08]"
        >
          {image ? (
            <img
              src={image}
              alt=""
              loading="lazy"
              className="size-full scale-110 object-cover object-top"
            />
          ) : (
            <span className="flex size-full items-center justify-center p-3 text-center text-xs font-semibold text-white/70">
              {item.title}
            </span>
          )}
        </span>
        {item.mediaType === "tv" && item.season && item.episode && (
          <span className="absolute left-1 top-1 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-bold text-white backdrop-blur-sm">
            {t("S{season} E{episode}", { season: item.season, episode: item.episode })}
          </span>
        )}
        <span className="mt-2 block truncate text-center text-[14px] font-medium">{item.title}</span>
        {fraction > 0 && (
          <span className="mx-auto mt-1.5 block h-[4px] w-4/5 overflow-hidden rounded-full bg-white/25">
            <span
              className="block h-full rounded-full bg-white"
              style={{ width: `${Math.round(fraction * 100)}%` }}
            />
          </span>
        )}
      </Link>
      <button
        type="button"
        onClick={onRemove}
        aria-label={t("Remove from continue watching")}
        className="absolute right-0 top-0 flex size-7 items-center justify-center rounded-full bg-black/60 text-[15px] leading-none text-white/80 backdrop-blur-sm transition active:scale-90"
      >
        ×
      </button>
    </div>
  );
}

/* ── Upcoming: two large posters with the release month ───────────────────── */

type UpcomingTitle = BrowseTitle & { releaseDate: string | undefined };

function monthLabel(date: string | undefined): string | null {
  if (!date) return null;
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  const sameYear = parsed.getFullYear() === new Date().getFullYear();
  return parsed.toLocaleDateString(undefined, {
    month: "long",
    ...(sameYear ? {} : { year: "numeric" as const }),
  });
}

function Upcoming({ filters }: { filters: { allowMature: boolean; kidsOnly: boolean } }) {
  const { t } = useTranslation();
  const { data = [] } = useQuery({
    queryKey: ["cinema-upcoming"],
    queryFn: async (): Promise<UpcomingTitle[]> => {
      const response = await tmdbFetch<{ results: TmdbRow[] }>("movie/upcoming");
      const dates = new Map(response.results.map((row) => [row.id, row.release_date]));
      const today = new Date().toISOString().slice(0, 10);
      const titles = titlesFromRows(response.results, "movie").map((title) => ({
        ...title,
        releaseDate: dates.get(title.id),
      }));
      const notReleased = titles.filter((title) => (title.releaseDate ?? "") >= today);
      // TMDB's "upcoming" window can include just-released films; use them if nothing is ahead.
      return (notReleased.length >= 2 ? notReleased : titles).sort((a, b) =>
        (a.releaseDate ?? "").localeCompare(b.releaseDate ?? ""),
      );
    },
    staleTime: STALE,
  });
  const items = applyBrowseFilters(data, filters).slice(0, 10) as UpcomingTitle[];
  if (items.length === 0) return null;

  return (
    <section>
      <CinemaSectionHeading title={t("Upcoming")} action={<CinemaSeeAll to="/explore" />} />
      <CinemaRail className="snap-x snap-mandatory gap-3">
        {items.map((title) => {
          const label = monthLabel(title.releaseDate);
          return (
            <Link
              key={title.id}
              to="/title/$id/$type"
              params={{ id: String(title.id), type: "movie" }}
              aria-label={title.name}
              onClick={() => triggerHaptic("light")}
              className="relative block w-[46vw] max-w-[220px] shrink-0 desk:w-60 desk:max-w-none snap-start transition active:scale-[0.97]"
            >
              <span
                style={{ clipPath: "url(#cinema-blob)" }}
                className="block aspect-square w-full bg-white/[0.08]"
              >
                {title.poster && (
                  <img
                    src={title.poster}
                    alt=""
                    loading="lazy"
                    className="size-full scale-110 object-cover object-top"
                  />
                )}
              </span>
              {label && (
                <span className="absolute left-1 top-2 rounded-full bg-black/60 px-3.5 py-1.5 text-[15px] font-semibold text-white backdrop-blur-md">
                  {label}
                </span>
              )}
              <span className="mt-2 block truncate text-center text-[14px] font-medium">
                {title.name}
              </span>
            </Link>
          );
        })}
      </CinemaRail>
    </section>
  );
}

/* ── Animations: a rail of small posters ──────────────────────────────────── */

function Animations({ filters }: { filters: { allowMature: boolean; kidsOnly: boolean } }) {
  const { t } = useTranslation();
  const { data = [] } = useQuery({
    queryKey: ["cinema-animations"],
    queryFn: () => discoverTitles("movie", "with_genres=16&sort_by=popularity.desc"),
    staleTime: STALE,
  });
  const items = applyBrowseFilters(data, filters)
    .filter((title) => title.poster)
    .slice(0, 16);
  if (items.length === 0) return null;

  return (
    <section>
      <CinemaSectionHeading title={t("Animations")} action={<CinemaSeeAll to="/explore" />} />
      <CinemaRail className="gap-3">
        {items.map((title) => (
          <Link
            key={title.id}
            to="/title/$id/$type"
            params={{ id: String(title.id), type: "movie" }}
            aria-label={title.name}
            onClick={() => triggerHaptic("light")}
            className="block w-[30vw] min-w-[108px] max-w-[150px] shrink-0 transition active:scale-95 desk:w-40 desk:max-w-none"
          >
            <span
              style={{ clipPath: "url(#cinema-blob)" }}
              className="block aspect-square w-full bg-white/[0.08]"
            >
              <img
                src={title.poster ?? ""}
                alt=""
                loading="lazy"
                className="size-full scale-110 object-cover object-top"
              />
            </span>
            <span className="mt-2 block truncate text-center text-[14px] font-medium">
              {title.name}
            </span>
          </Link>
        ))}
      </CinemaRail>
    </section>
  );
}
