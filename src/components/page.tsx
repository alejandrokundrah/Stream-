import { Link } from "@tanstack/react-router";
import { Play, Search, X, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { triggerHaptic } from "../lib/haptics";
import { MobileHeader } from "./MobileHeader";
import { ScreenHeader } from "./ScreenHeader";
import { useTranslation } from "../lib/i18n";
import { useCinemaSkinAnywhere as useCinemaSkin } from "../lib/skin";
import { CinemaAppBar } from "./cinema/CinemaChrome";
import { CinemaThemeProvider, useCinemaTheme } from "../lib/cinema-theme";

/** Shared frame for list screens: soft canvas, app bar on phones, main header on desktop. */
export function PageShell({
  title,
  width = "max-w-7xl",
  hideDesktopTitle = false,
  cinemaSettings = false,
  children,
}: {
  title: string;
  width?: string;
  /** Account and settings pages: use the black Cinema look when that skin is on (phones). */
  cinemaSettings?: boolean;
  /** The page opens with its own desktop banner, so the plain title stays for screen readers only. */
  hideDesktopTitle?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const translatedTitle = t(title);
  const cinema = useCinemaSkin() && cinemaSettings;
  return (
    <CinemaThemeProvider value={cinema}>
    <div
      className={`app-canvas min-h-screen text-foreground desk:pb-12 ${
        cinema ? "cinema-settings pb-36" : "pb-28"
      }`}
    >
      <div className="hidden desk:block">
        <MobileHeader />
      </div>
      {cinema ? <CinemaAppBar title={translatedTitle} /> : <ScreenHeader title={translatedTitle} />}
      <main className={`mx-auto ${width} desk:max-w-none desk:px-3`}>
        <h1
          className={
            hideDesktopTitle
              ? "sr-only"
              : "hidden px-5 pb-1 pt-6 font-display text-3xl font-extrabold tracking-tight desk:block desk:pb-2 desk:text-4xl"
          }
        >
          {translatedTitle}
        </h1>
        {children}
      </main>
    </div>
    </CinemaThemeProvider>
  );
}

/** Pill search field that filters the page in place. */
export function SearchField({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** Replaces the default page-gutter wrapper, e.g. to sit inside a toolbar row. */
  className?: string;
}) {
  const { t } = useTranslation();
  const translatedPlaceholder = t(placeholder);
  const cinema = useCinemaTheme();
  return (
    <div className={className ?? "px-5 pt-1 desk:pt-4"}>
      <label
        className={
          cinema
            ? "flex h-[52px] items-center gap-3 rounded-full bg-white/[0.09] px-4"
            : "flex h-14 items-center gap-3 rounded-full border border-foreground/15 bg-surface px-5 focus-within:border-primary"
        }
      >
        <Search
          className={cinema ? "size-[26px] shrink-0 text-white/80" : "size-6 shrink-0 text-foreground/70"}
          strokeWidth={cinema ? 1.9 : 1.7}
        />
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={translatedPlaceholder}
          aria-label={translatedPlaceholder}
          className={`min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground ${
            cinema ? "text-[19px] font-medium" : "text-base"
          }`}
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label={t("Clear search")}
            className="rounded-full p-1 text-foreground/50 hover:text-foreground"
          >
            <X className="size-5" />
          </button>
        )}
      </label>
    </div>
  );
}

/** Scrolling row of category chips: the chosen one is filled red. */
export function ChipRow({
  options,
  value,
  onChange,
}: {
  options: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaTheme();
  return (
    <div
      className={`no-scrollbar flex overflow-x-auto px-5 [scrollbar-width:none] ${
        cinema ? "mt-5 gap-2.5" : "mt-4 gap-2"
      }`}
    >
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => {
            triggerHaptic("selection");
            onChange(option);
          }}
          className={`shrink-0 px-5 py-2.5 font-semibold transition active:scale-95 ${
            cinema
              ? `rounded-full text-[17px] ${
                  value === option ? "bg-white text-black" : "bg-white/[0.09] text-white/75"
                }`
              : `rounded-xl text-[15px] desk:rounded-full desk:px-6 desk:text-base ${
                  value === option
                    ? "bg-primary text-primary-foreground"
                    : "text-foreground/80 desk:bg-foreground/[0.08] desk:hover:bg-foreground/[0.14]"
                }`
          }`}
        >
          {t(option)}
        </button>
      ))}
    </div>
  );
}

const GRID =
  "grid grid-cols-2 gap-x-3.5 gap-y-5 px-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-7 desk:grid-cols-[repeat(auto-fill,minmax(13.5rem,1fr))] desk:gap-5";

const CINEMA_GRID =
  "grid grid-cols-2 gap-3.5 px-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 desk:grid-cols-[repeat(auto-fill,minmax(13.5rem,1fr))] desk:gap-5";

export function PosterGrid({ children }: { children: ReactNode }) {
  const cinema = useCinemaTheme();
  return <div className={`${cinema ? "mt-6" : "mt-5"} ${cinema ? CINEMA_GRID : GRID}`}>{children}</div>;
}

export function GridSkeleton({ count = 12 }: { count?: number }) {
  const cinema = useCinemaTheme();
  return (
    <div className={`${cinema ? "mt-6" : "mt-5"} ${cinema ? CINEMA_GRID : GRID}`} aria-hidden="true">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="space-y-2">
          <div
            className={`animate-pulse bg-foreground/5 desk:aspect-[3/4] desk:rounded-[1.75rem] ${
              cinema ? "aspect-[0.8] rounded-[26px]" : "aspect-[5/6] rounded-[26px]"
            }`}
          />
          <div className="h-3 w-4/5 animate-pulse rounded bg-foreground/5" />
        </div>
      ))}
    </div>
  );
}

/** Poster with the title and a detail line underneath, in a grid or a rail. */
export function PosterTile({
  to,
  params,
  image,
  name,
  detail,
  badge,
  action,
}: {
  to: "/title/$id/$type";
  params: { id: string; type: "movie" | "tv" };
  image: string | null | undefined;
  name: string;
  detail?: string;
  /** Small pill in the top-right corner, e.g. a rating. */
  badge?: ReactNode;
  /** Extra control layered over the poster, e.g. a remove button. */
  action?: ReactNode;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaTheme();
  return (
    <div className="group relative min-w-0">
      <Link
        to={to}
        params={params}
        onClick={() => triggerHaptic("light")}
        className="block text-left transition-transform active:scale-95"
      >
        <div
          className={`poster-card bg-surface desk:aspect-[3/4] desk:rounded-[1.75rem] ${
            cinema ? "aspect-[0.8] rounded-[26px]!" : "aspect-[5/6] rounded-[26px] ring-1 ring-foreground/10"
          }`}
        >
          {image ? (
            <img
              src={image}
              alt={name}
              loading="lazy"
              className="size-full object-cover transition duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="flex size-full items-center justify-center text-xs text-muted-foreground">
              {t("No image")}
            </div>
          )}
          {/* Desktop and TV: details sit on the artwork, like the Home cards */}
          <div
            aria-hidden="true"
            className="force-dark absolute inset-0 hidden bg-gradient-to-t from-black/90 via-black/20 to-black/30 desk:block"
          />
          <div className="force-dark absolute inset-x-4 bottom-4 hidden items-end justify-between gap-3 desk:flex">
            <div className="min-w-0">
              <p className="line-clamp-2 break-words font-display text-base font-bold leading-tight text-white">
                {name}
              </p>
              <p className="mt-1 truncate text-xs text-white/70">{detail}</p>
            </div>
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-black">
              <Play className="size-4 fill-current" />
            </span>
          </div>
          {badge && (
            <span
              className={`absolute flex items-center rounded-full bg-black/60 font-bold text-white backdrop-blur-md desk:right-3.5 desk:top-3.5 ${
                cinema
                  ? "right-3 top-3 gap-1 px-3 py-1.5 text-[14px]"
                  : "right-2.5 top-2.5 gap-1 px-2.5 py-1 text-xs"
              }`}
            >
              {badge}
            </span>
          )}
        </div>
        <p
          className={`truncate desk:hidden ${
            cinema ? "mt-3 text-[17px] font-semibold" : "mt-3 text-base font-bold"
          }`}
        >
          {name}
        </p>
        {detail && (
          <p
            className={`truncate desk:hidden ${
              cinema ? "text-[15px] text-white/55" : "text-xs text-muted-foreground"
            }`}
          >
            {detail}
          </p>
        )}
      </Link>
      {action}
    </div>
  );
}

/** Centred message for empty, error and loading-failed states. */
export function StateMessage({
  icon: Icon,
  title,
  text,
  children,
}: {
  icon?: LucideIcon;
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaTheme();
  if (cinema) {
    return (
      <div className="mx-5 mt-8 flex flex-col items-center rounded-[32px] bg-[#121212] px-6 py-12 text-center">
        {Icon && (
          <div className="mb-4 flex size-16 items-center justify-center rounded-full bg-white/10">
            <Icon className="size-8" strokeWidth={1.6} />
          </div>
        )}
        <h2 className="text-[22px] font-bold">{t(title)}</h2>
        {text && (
          <p className="mx-auto mt-2 max-w-xs text-[15px] leading-relaxed text-white/55">{t(text)}</p>
        )}
        {children && <div className="mt-6">{children}</div>}
      </div>
    );
  }
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center px-5 py-16 text-center">
      {Icon && (
        <div className="mb-4 flex size-16 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Icon className="size-8" strokeWidth={1.6} />
        </div>
      )}
      <h2 className="font-display text-lg font-bold">{t(title)}</h2>
      {text && <p className="mt-2 text-sm text-muted-foreground">{t(text)}</p>}
      {children && <div className="mt-6">{children}</div>}
    </div>
  );
}

/** Red call-to-action link used in empty states. */
export function PrimaryLink({
  to,
  icon: Icon,
  children,
}: {
  to: "/" | "/account";
  icon?: LucideIcon;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      onClick={() => triggerHaptic("light")}
      className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition active:scale-95"
    >
      {Icon && <Icon className="size-4" />}
      {children}
    </Link>
  );
}

/** Spinner row shown at the bottom of infinite lists. */
export function LoadMore({
  sentinelRef,
  loading,
  label,
}: {
  sentinelRef: React.RefObject<HTMLDivElement | null>;
  loading: boolean;
  label: string;
}) {
  const { t } = useTranslation();
  return (
    <div ref={sentinelRef} className="flex min-h-16 items-center justify-center py-8">
      {loading && (
        <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <div className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          {t(label)}
        </div>
      )}
    </div>
  );
}
