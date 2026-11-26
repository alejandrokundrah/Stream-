import { Link } from "@tanstack/react-router";
import { Check, Play, Plus, Star } from "lucide-react";
import { useMemo } from "react";
import { MobileHeader } from "../MobileHeader";
import { useAllowMature } from "../../lib/mature";
import { useProfiles } from "../../lib/profiles-supabase";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import { CinemaHomeSections } from "./CinemaHome";

export type CinemaHeroTitle = {
  id: number;
  name: string;
  image: string;
  backdrop: string | null;
  detail: string;
  genres: string[];
  year: string;
  rating: string | null;
  mediaType: "movie" | "tv";
};

/**
 * Cinema skin Home for laptops, desktops and TVs: black canvas, one big rounded featured card with
 * a poster strip to pick another title, then the same shelves as the phone Home with arrow buttons.
 */
export function CinemaDesktopHome<T extends CinemaHeroTitle>({
  titles,
  index,
  onSelect,
  onWatch,
  isSaved,
  onToggleWatchlist,
}: {
  titles: T[];
  index: number;
  onSelect: (index: number) => void;
  onWatch: (title: T) => void;
  isSaved: (title: T) => boolean;
  onToggleWatchlist: (title: T) => void;
}) {
  const { isKids } = useProfiles();
  const allowMature = useAllowMature();
  const filters = useMemo(() => ({ allowMature, kidsOnly: isKids }), [allowMature, isKids]);

  return (
    <div className="cinema-settings min-h-screen bg-black pb-16 text-white fade-up">
      <MobileHeader />
      <main id="top" className="pb-8">
        <Hero
          titles={titles}
          index={index}
          onSelect={onSelect}
          onWatch={onWatch}
          isSaved={isSaved}
          onToggleWatchlist={onToggleWatchlist}
        />
        <div className="mt-12">
          <CinemaHomeSections filters={filters} isKids={isKids} />
        </div>
      </main>
    </div>
  );
}

function Hero<T extends CinemaHeroTitle>({
  titles,
  index,
  onSelect,
  onWatch,
  isSaved,
  onToggleWatchlist,
}: {
  titles: T[];
  index: number;
  onSelect: (index: number) => void;
  onWatch: (title: T) => void;
  isSaved: (title: T) => boolean;
  onToggleWatchlist: (title: T) => void;
}) {
  const { t } = useTranslation();
  const hero = titles[index] ?? titles[0];
  if (!hero) return null;
  const saved = isSaved(hero);
  const meta = [hero.year, hero.genres.slice(0, 3).map((genre) => t(genre)).join(" · ")]
    .filter(Boolean)
    .join("  ·  ");

  return (
    <section
      aria-label={t("Featured titles")}
      className="relative isolate mx-10 h-[34rem] overflow-hidden rounded-[32px] bg-[#121212]"
    >
      <img
        key={hero.id}
        src={hero.backdrop ?? hero.image}
        alt=""
        className="absolute inset-0 size-full animate-in fade-in object-cover object-[70%_20%] duration-700"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(90deg,rgba(0,0,0,0.9)_0%,rgba(0,0,0,0.55)_40%,rgba(0,0,0,0)_72%),linear-gradient(0deg,rgba(0,0,0,0.85)_0%,transparent_50%)]"
      />

      {hero.rating && (
        <span className="absolute left-10 top-9 flex items-center gap-1.5 rounded-full bg-black/55 px-4 py-2 text-lg font-semibold backdrop-blur-md">
          <Star className="size-[18px] fill-current" />
          {hero.rating}
        </span>
      )}

      <div className="absolute inset-y-0 left-0 z-10 flex w-[60%] flex-col justify-end gap-4 p-10 pb-12">
        <p className="text-lg font-medium text-white/70">
          {hero.mediaType === "tv" ? t("Series") : t("Movie")}
          {meta && <span>{"  ·  "}{meta}</span>}
        </p>
        <h1 className="line-clamp-2 text-6xl font-black leading-[1.02] tracking-tight xl:text-7xl">
          {hero.name}
        </h1>
        <p className="line-clamp-3 max-w-xl text-lg leading-relaxed text-white/75">{hero.detail}</p>
        <div className="mt-3 flex items-center gap-3">
          <button
            type="button"
            onClick={() => onWatch(hero)}
            className="tv-lift flex h-16 items-center gap-3 whitespace-nowrap rounded-full bg-white px-9 text-xl font-bold text-black transition hover:bg-white/90 active:scale-95"
          >
            <Play className="size-6 fill-current" />
            {t("Watch")}
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("selection");
              onToggleWatchlist(hero);
            }}
            aria-pressed={saved}
            className="tv-lift flex h-16 items-center gap-3 whitespace-nowrap rounded-full bg-white/[0.14] px-8 text-xl font-semibold backdrop-blur-md transition hover:bg-white/25 active:scale-95"
          >
            {saved ? <Check className="size-6" /> : <Plus className="size-6" />}
            {saved ? t("In My List") : t("My List")}
          </button>
          <Link
            to="/title/$id/$type"
            params={{ id: String(hero.id), type: hero.mediaType }}
            onClick={() => triggerHaptic("light")}
            className="tv-lift flex h-16 items-center whitespace-nowrap rounded-full bg-white/[0.14] px-8 text-xl font-semibold backdrop-blur-md transition hover:bg-white/25 active:scale-95"
          >
            {t("Details")}
          </Link>
        </div>
      </div>

      {titles.length > 1 && (
        <div
          role="tablist"
          aria-label={t("Choose a featured title")}
          className="absolute bottom-10 right-10 z-10 flex items-end gap-3"
        >
          {titles.slice(0, 6).map((item, idx) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={idx === index}
              aria-label={t("Show {name}", { name: item.name })}
              onClick={() => {
                triggerHaptic("selection");
                onSelect(idx);
              }}
              className={`tv-lift aspect-[0.7] overflow-hidden rounded-[18px] bg-white/10 transition active:scale-95 ${
                idx === index
                  ? "w-24 ring-2 ring-white"
                  : "w-[4.5rem] opacity-60 hover:opacity-100"
              }`}
            >
              <img src={item.image} alt="" loading="lazy" className="size-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
