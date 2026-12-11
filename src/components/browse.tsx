import { Link } from "@tanstack/react-router";
import { ChevronRight, CirclePlay, Play, Star } from "lucide-react";
import { useRef, useState } from "react";
import { triggerHaptic } from "../lib/haptics";
import { genreLine, titleLinkProps, type BrowseTitle } from "../lib/tmdb-browse";
import { useTranslation } from "../lib/i18n";
import { useCinemaTheme } from "../lib/cinema-theme";

/** Bold section title with an optional red action link ("See All", "Clear All"). */
export function SectionBar({
  title,
  href,
  actionLabel = "See All",
  onAction,
}: {
  title: string;
  href?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaTheme();
  if (cinema) {
    const link = "flex items-center gap-1 text-[17px] font-semibold text-white transition active:opacity-60";
    return (
      <div className="mb-4 flex items-center justify-between gap-3 px-5">
        <h2 className="min-w-0 truncate text-[26px] font-semibold leading-tight tracking-tight text-white/60">
          {t(title)}
        </h2>
        {href ? (
          <Link to={href} className={link}>
            {t(actionLabel)}
            <ChevronRight className="size-5" strokeWidth={2.4} />
          </Link>
        ) : onAction ? (
          <button type="button" onClick={onAction} className={link}>
            {t(actionLabel)}
            <ChevronRight className="size-5" strokeWidth={2.4} />
          </button>
        ) : null}
      </div>
    );
  }
  const action =
    "text-sm font-medium text-muted-foreground transition hover:opacity-80 desk:rounded-full desk:bg-foreground/[0.08] desk:px-5 desk:py-2.5 desk:text-foreground desk:hover:bg-foreground/[0.14] desk:hover:opacity-100";
  return (
    <div className="mb-3 flex items-center justify-between gap-3 px-5">
      <h2 className="min-w-0 truncate font-display text-xl font-bold tracking-tight desk:text-3xl">
        {t(title)}
      </h2>
      {href ? (
        <Link to={href} className={action}>
          {t(actionLabel)}
        </Link>
      ) : onAction ? (
        <button type="button" onClick={onAction} className={action}>
          {t(actionLabel)}
        </button>
      ) : null}
    </div>
  );
}

/** Horizontal rail of poster cards with the name and genres underneath. */
export function PosterRail({ titles }: { titles: BrowseTitle[] }) {
  return (
    <div className="touch-rail no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-3 pt-1 [scrollbar-width:none]">
      {titles.map((title) => (
        <PosterCard key={`${title.type}-${title.id}`} title={title} />
      ))}
    </div>
  );
}

export function PosterCard({ title, className = "" }: { title: BrowseTitle; className?: string }) {
  const { t } = useTranslation();
  return (
    <Link
      {...titleLinkProps(title)}
      onClick={() => triggerHaptic("light")}
      className={`group block w-[44vw] min-w-[150px] max-w-[200px] shrink-0 snap-start text-left sm:w-[190px] sm:max-w-none desk:w-[15rem]! desk:max-w-none ${className}`}
    >
      <div className="poster-card relative aspect-[5/6] w-full rounded-[26px] bg-surface ring-1 ring-foreground/10 desk:aspect-[3/4] desk:rounded-[1.75rem]">
        {title.poster && (
          <img
            src={title.poster}
            alt={title.name}
            loading="lazy"
            className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        )}
        {title.rating && (
          <span className="force-dark absolute right-2.5 top-2.5 flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-xs font-bold text-white backdrop-blur-md desk:hidden">
            <Star className="size-3.5 fill-yellow-400 text-yellow-400" />
            {Number(title.rating).toFixed(2)}
          </span>
        )}
        {/* Desktop and TV: details sit on the artwork, like the Home cards */}
        <div
          aria-hidden="true"
          className="force-dark absolute inset-0 hidden bg-gradient-to-t from-black/90 via-black/20 to-black/30 desk:block"
        />
        <div className="force-dark absolute inset-x-4 bottom-4 hidden items-end justify-between gap-3 desk:flex">
          <div className="min-w-0">
            <p className="line-clamp-2 break-words font-display text-base font-bold leading-tight text-white">
              {title.name}
            </p>
            <p className="mt-1 truncate text-xs text-white/70">{genreLine(title, t)}</p>
          </div>
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-black">
            <Play className="size-4 fill-current" />
          </span>
        </div>
      </div>
      <div className="mt-3 flex items-start justify-between gap-2 desk:hidden">
        <div className="min-w-0">
          <p className="truncate text-base font-bold">{title.name}</p>
          <p className="mt-0.5 truncate text-sm text-muted-foreground">
            {title.year || genreLine(title, t)}
          </p>
        </div>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground/[0.1]">
          <Play className="size-3.5 fill-current" />
        </span>
      </div>
    </Link>
  );
}

export function PosterRailSkeleton() {
  return (
    <div className="flex gap-4 overflow-hidden px-5">
      {Array.from({ length: 4 }).map((_, index) => (
        <div
          key={index}
          className="aspect-[5/6] w-[44vw] min-w-[150px] max-w-[200px] shrink-0 animate-pulse rounded-[26px] bg-foreground/5 desk:aspect-[3/4] desk:w-[15rem] desk:max-w-none desk:rounded-[1.75rem]"
        />
      ))}
    </div>
  );
}

/** Thumbnail, title, genres and a play button: Top Searches and Recently Viewed rows. */
export function TitleRow({
  to,
  params,
  image,
  name,
  detail,
}: {
  to: "/title/$id/$type";
  params: { id: string; type: "movie" | "tv" };
  image: string | null;
  name: string;
  detail: string;
}) {
  return (
    <li>
      <Link
        to={to}
        params={params}
        onClick={() => triggerHaptic("light")}
        className="flex items-center gap-4 rounded-2xl transition active:scale-[0.99]"
      >
        <div className="aspect-[16/10] w-[38%] max-w-[190px] shrink-0 overflow-hidden rounded-2xl bg-surface shadow-[var(--shadow-card)]">
          {image && (
            <img src={image} alt="" loading="lazy" className="size-full object-cover object-top" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[17px] font-bold">{name}</p>
          <p className="mt-0.5 truncate text-sm text-muted-foreground">{detail}</p>
        </div>
        <CirclePlay className="size-9 shrink-0" strokeWidth={1.6} aria-hidden="true" />
      </Link>
    </li>
  );
}

/** Wide cards that snap to centre, with the neighbours peeking in and dots below. */
export function FeaturedCarousel({ titles }: { titles: BrowseTitle[] }) {
  const { t } = useTranslation();
  const trackRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  const onScroll = () => {
    const track = trackRef.current;
    if (!track) return;
    const middle = track.scrollLeft + track.clientWidth / 2;
    let best = 0;
    let bestDistance = Infinity;
    Array.from(track.children).forEach((child, index) => {
      const el = child as HTMLElement;
      const distance = Math.abs(el.offsetLeft + el.offsetWidth / 2 - middle);
      if (distance < bestDistance) {
        best = index;
        bestDistance = distance;
      }
    });
    setActive(best);
  };

  if (titles.length === 0) return null;

  return (
    <section aria-label={t("Featured titles")}>
      <div
        ref={trackRef}
        onScroll={onScroll}
        className="touch-rail no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto px-[9%] py-3 [scrollbar-width:none] sm:px-[calc(50%-210px)] desk:px-5"
      >
        {titles.map((title) => (
          <Link
            key={`${title.type}-${title.id}`}
            {...titleLinkProps(title)}
            onClick={() => triggerHaptic("light")}
            className="relative block aspect-[16/10] w-[82%] max-w-[420px] shrink-0 snap-center overflow-hidden rounded-[28px] bg-surface shadow-[0_18px_36px_-18px_rgba(0,0,0,0.6)] transition-transform active:scale-[0.98] sm:w-[420px] desk:w-[34rem] desk:max-w-none desk:rounded-[2rem]"
          >
            {title.backdrop && (
              <img
                src={title.backdrop}
                alt=""
                className="absolute inset-0 size-full object-cover"
              />
            )}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent"
            />
            <h3 className="absolute bottom-4 left-5 right-5 line-clamp-2 font-display text-xl font-bold leading-tight text-white">
              {title.name}
            </h3>
          </Link>
        ))}
      </div>
      <div className="flex items-center justify-center gap-1.5" aria-hidden="true">
        {titles.map((title, index) => (
          <span
            key={`${title.type}-${title.id}`}
            className={`block h-1.5 rounded-full transition-all duration-300 ${
              index === active ? "w-1.5 scale-125 bg-foreground" : "w-1.5 bg-foreground/25"
            }`}
          />
        ))}
      </div>
    </section>
  );
}
