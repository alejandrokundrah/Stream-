import { ArrowDown, CalendarDays, Radio, Trophy, Tv } from "lucide-react";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import { BannerChip, DesktopBanner } from "./DesktopBanner";

type DesktopSportsHeroProps = {
  /** e.g. "12 live matches", shown while the list is loaded. */
  matchLabel: string | null;
  onJumpToMatches: () => void;
};

/** The Sports banner for desktop and TV: what the page offers and a jump to the match list. */
export function DesktopSportsHero({ matchLabel, onJumpToMatches }: DesktopSportsHeroProps) {
  const { t } = useTranslation();
  return (
    <DesktopBanner
      ariaLabel={t("Sports desk")}
      icon={Trophy}
      tag={
        <>
          <Trophy className="size-4 text-amber-400" />
          {t("Sports Desk")}
        </>
      }
      title={t("Live Sports & Scores")}
      subtitle={t("Official live streaming hubs, scoreboards, and league platforms.")}
    >
      <BannerChip>
        <CalendarDays className="size-4" /> {t("Match Schedules")}
      </BannerChip>
      <BannerChip>
        <Tv className="size-4" /> {t("Official Partners")}
      </BannerChip>
      {matchLabel && (
        <button
          type="button"
          onClick={() => {
            triggerHaptic("selection");
            onJumpToMatches();
          }}
          className="flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full bg-white px-5 text-sm font-bold text-black transition hover:bg-white/90 active:scale-95"
        >
          <Radio className="size-4" />
          {matchLabel}
          <ArrowDown className="size-4" />
        </button>
      )}
    </DesktopBanner>
  );
}
