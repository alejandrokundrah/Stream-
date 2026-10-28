import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Check, Flame, MoreHorizontal, Play, Plus } from "lucide-react";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";

export type DesktopHeroTitle = {
  id: number;
  name: string;
  image: string;
  backdrop: string | null;
  detail: string;
  genres: string[];
  year: string;
  mediaType: "movie" | "tv";
};

type DesktopHeroProps<T extends DesktopHeroTitle> = {
  titles: T[];
  index: number;
  onSelect: (index: number) => void;
  onWatch: (title: T) => void;
  isSaved: (title: T) => boolean;
  onToggleWatchlist: (title: T) => void;
};

/**
 * The large featured card for desktop and TV: full-bleed artwork with a "Now Trending" tag, genre
 * chips, the title, a short synopsis and the main actions. Phones keep their own banner.
 */
export function DesktopHero<T extends DesktopHeroTitle>({
  titles,
  index,
  onSelect,
  onWatch,
  isSaved,
  onToggleWatchlist,
}: DesktopHeroProps<T>) {
  const { t } = useTranslation();
  const hero = titles[index] ?? titles[0];
  if (!hero) return null;

  const go = (delta: number) => {
    if (titles.length < 2) return;
    triggerHaptic("selection");
    onSelect((index + delta + titles.length) % titles.length);
  };
  const saved = isSaved(hero);
  const params = { id: String(hero.id), type: hero.mediaType };

  return (
    <section
      aria-label={t("Featured titles")}
      className="force-dark relative isolate mx-5 hidden h-[31rem] overflow-hidden rounded-[2rem] bg-black text-foreground shadow-[0_30px_80px_-40px_rgba(0,0,0,0.9)] desk:block"
    >
      <img
        key={hero.id}
        src={hero.backdrop ?? hero.image}
        alt=""
        className="absolute inset-0 size-full animate-in fade-in object-cover object-[70%_20%] duration-700"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(90deg,rgba(0,0,0,0.88)_0%,rgba(0,0,0,0.55)_42%,rgba(0,0,0,0.05)_75%),linear-gradient(0deg,rgba(0,0,0,0.75)_0%,transparent_45%)]"
      />

      <div className="absolute left-8 top-7 flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-semibold text-white backdrop-blur-md">
        <Flame className="size-4 text-amber-400" />
        {t("Now Trending")}
      </div>

      <div className="absolute inset-y-0 left-0 z-10 flex w-[64%] flex-col xl:w-[58%] justify-end gap-4 p-10 pb-12">
        <div className="flex flex-wrap gap-2">
          {[
            hero.mediaType === "tv" ? t("Series") : t("Movie"),
            ...hero.genres.slice(0, 2).map((g) => t(g)),
          ].map((label) => (
            <span
              key={label}
              className="rounded-full bg-white/15 px-4 py-1.5 text-sm font-medium text-white backdrop-blur-md"
            >
              {label}
            </span>
          ))}
        </div>
        <h1 className="line-clamp-2 font-display text-4xl font-bold xl:text-5xl leading-[1.1] tracking-tight text-white">
          {hero.name}
        </h1>
        <p className="line-clamp-3 max-w-xl text-base leading-relaxed text-white/80">
          {hero.detail}
        </p>
        <div className="mt-2 flex items-center gap-3">
          <button
            type="button"
            onClick={() => onWatch(hero)}
            className="flex min-h-14 items-center gap-2.5 whitespace-nowrap rounded-full bg-white px-8 text-base font-bold text-black transition hover:bg-white/90 active:scale-95"
          >
            <Play className="size-5 fill-current" />
            {t("Watch")}
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("selection");
              onToggleWatchlist(hero);
            }}
            aria-pressed={saved}
            className="flex min-h-14 items-center gap-2.5 whitespace-nowrap rounded-full border-2 border-white/80 px-7 text-base font-bold text-white transition hover:bg-white/15 active:scale-95"
          >
            {saved ? <Check className="size-5" /> : <Plus className="size-5" />}
            {saved ? t("In My List") : t("My List")}
          </button>
          <Link
            to="/title/$id/$type"
            params={params}
            aria-label={t("More about {name}", { name: hero.name })}
            onClick={() => triggerHaptic("light")}
            className="flex size-14 items-center justify-center rounded-full border-2 border-white/80 text-white transition hover:bg-white/15 active:scale-95"
          >
            <MoreHorizontal className="size-6" />
          </Link>
        </div>
      </div>

      {titles.length > 1 && (
        <div className="absolute bottom-8 right-8 z-10 flex items-center gap-3">
          <div
            role="tablist"
            aria-label={t("Choose a featured title")}
            className="flex items-center"
          >
            {titles.map((item, idx) => (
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
                className="flex h-6 items-center px-1"
              >
                <span
                  className={`block h-1.5 rounded-full transition-all ${
                    idx === index ? "w-8 bg-white" : "w-2 bg-white/40"
                  }`}
                />
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => go(-1)}
            aria-label={t("Previous title")}
            className="flex size-12 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md transition hover:bg-white/25"
          >
            <ChevronLeft className="size-5" />
          </button>
          <button
            type="button"
            onClick={() => go(1)}
            aria-label={t("Next title")}
            className="flex size-12 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md transition hover:bg-white/25"
          >
            <ChevronRight className="size-5" />
          </button>
        </div>
      )}
    </section>
  );
}
