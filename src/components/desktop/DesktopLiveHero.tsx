import { Globe, Heart, Radio, SatelliteDish } from "lucide-react";
import { triggerHaptic } from "../../lib/haptics";

type DesktopLiveHeroProps = {
  channelCount: number;
  countryCount: number;
  favoriteCount: number;
  favoritesActive: boolean;
  onToggleFavorites: () => void;
};

/**
 * The Live TV banner for desktop and TV: the same dark, rounded hero as Home with a pulsing "Live
 * now" tag, the channel and country counts, and a shortcut to the favorite channels. Phones keep
 * the red banner, so this is hidden below the `desk` breakpoint.
 */
export function DesktopLiveHero({
  channelCount,
  countryCount,
  favoriteCount,
  favoritesActive,
  onToggleFavorites,
}: DesktopLiveHeroProps) {
  return (
    <section
      aria-label="Live TV"
      className="force-dark relative isolate mx-5 mt-4 hidden h-[17rem] overflow-hidden rounded-[2rem] bg-black text-foreground shadow-[0_30px_80px_-40px_rgba(0,0,0,0.9)] desk:block"
      style={{
        backgroundImage:
          "radial-gradient(70% 140% at 88% 50%, color-mix(in oklab, var(--primary) 60%, transparent), transparent 70%), linear-gradient(90deg, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.55) 55%, rgba(0,0,0,0.1) 100%)",
      }}
    >
      {/* Broadcast rings behind the dish */}
      <div aria-hidden="true" className="absolute inset-y-0 right-0 w-[40%]">
        {[34, 24, 14].map((size) => (
          <span
            key={size}
            className="absolute right-[14%] top-1/2 aspect-square -translate-y-1/2 rounded-full border border-white/15"
            style={{ width: `${size}rem` }}
          />
        ))}
        <span className="absolute right-[14%] top-1/2 flex size-28 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md">
          <SatelliteDish className="size-14" strokeWidth={1.6} />
        </span>
      </div>

      <div className="absolute inset-y-0 left-0 z-10 flex w-[64%] flex-col justify-end gap-3 p-10 xl:w-[58%]">
        <span className="flex w-fit items-center gap-2 rounded-full bg-white/15 px-4 py-1.5 text-sm font-semibold text-white backdrop-blur-md">
          <span className="relative flex size-2.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-500 opacity-75" />
            <span className="relative inline-flex size-2.5 rounded-full bg-red-500" />
          </span>
          Live now
        </span>

        <h2 className="font-display text-5xl font-bold leading-[1.08] tracking-tight text-white xl:text-6xl">
          Free Channels, Live Now
        </h2>
        <p className="max-w-xl text-base leading-relaxed text-white/80">
          News, sports, kids, movies and music from around the world.
        </p>

        <div className="mt-1 flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-semibold text-white backdrop-blur-md">
            <Radio className="size-4" /> {channelCount.toLocaleString()} Channels
          </span>
          <span className="flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-semibold text-white backdrop-blur-md">
            <Globe className="size-4" /> {countryCount || "Global"} Countries
          </span>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("selection");
              onToggleFavorites();
            }}
            aria-pressed={favoritesActive}
            className={`flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full px-5 text-sm font-bold transition active:scale-95 ${
              favoritesActive
                ? "bg-white text-black hover:bg-white/90"
                : "border-2 border-white/80 text-white hover:bg-white/15"
            }`}
          >
            <Heart
              className={`size-4 ${favoriteCount > 0 ? "fill-primary text-primary" : ""}`}
              strokeWidth={2.2}
            />
            My Favorites
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                favoritesActive ? "bg-black/10" : "bg-white/20"
              }`}
            >
              {favoriteCount}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
