import { Globe, Heart, Radio, SatelliteDish } from "lucide-react";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import { BannerChip, DesktopBanner } from "./DesktopBanner";

type DesktopLiveHeroProps = {
  channelCount: number;
  countryCount: number;
  favoriteCount: number;
  favoritesActive: boolean;
  onToggleFavorites: () => void;
};

/** The Live TV banner for desktop and TV: channel and country counts and a favorites shortcut. */
export function DesktopLiveHero({
  channelCount,
  countryCount,
  favoriteCount,
  favoritesActive,
  onToggleFavorites,
}: DesktopLiveHeroProps) {
  const { t } = useTranslation();
  return (
    <DesktopBanner
      ariaLabel={t("Live TV")}
      icon={SatelliteDish}
      tag={
        <>
          <span className="relative flex size-2.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-500 opacity-75" />
            <span className="relative inline-flex size-2.5 rounded-full bg-red-500" />
          </span>
          {t("Live now")}
        </>
      }
      title={t("Free Channels, Live Now")}
      subtitle={t("News, sports, kids, movies and music from around the world.")}
    >
      <BannerChip>
        <Radio className="size-4" />{" "}
        {t("{count} Channels", { count: channelCount.toLocaleString() })}
      </BannerChip>
      <BannerChip>
        <Globe className="size-4" />{" "}
        {t("{count} Countries", { count: countryCount || t("Global") })}
      </BannerChip>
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
        {t("My Favorites")}
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-bold ${
            favoritesActive ? "bg-black/10" : "bg-white/20"
          }`}
        >
          {favoriteCount}
        </span>
      </button>
    </DesktopBanner>
  );
}
