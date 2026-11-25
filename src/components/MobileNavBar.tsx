import { Link, useLocation } from "@tanstack/react-router";
import { AudioLines, CircleUserRound, LayoutGrid, Search } from "lucide-react";
import { ClipsIcon } from "./ClipsIcon";
import { WatchlistIcon } from "./WatchlistIcon";
import { triggerHaptic } from "../lib/haptics";
import { isProfileFlowPath, useProfiles } from "../lib/profiles";
import { useTranslation } from "../lib/i18n";
import { useCinemaSkin } from "../lib/skin";
import { CinemaNavBar } from "./cinema/CinemaNavBar";

const tabs = [
  { label: "Home", href: "/", icon: LayoutGrid, match: (path: string) => path === "/" },
  {
    label: "Search",
    href: "/explore",
    icon: Search,
    match: (path: string) =>
      path.startsWith("/explore") || path.startsWith("/search") || path.startsWith("/top-searches"),
  },
  {
    label: "Clips",
    href: "/clips",
    icon: ClipsIcon,
    match: (path: string) => path.startsWith("/clips"),
  },
  {
    label: "Music",
    href: "/music",
    icon: AudioLines,
    match: (path: string) => path.startsWith("/music"),
    hideForKids: true,
  },
  {
    label: "My List",
    href: "/watchlist",
    icon: WatchlistIcon,
    match: (path: string) => path.startsWith("/watchlist"),
  },
  {
    label: "Profile",
    href: "/profile",
    icon: CircleUserRound,
    match: (path: string) => path.startsWith("/profile") || path.startsWith("/account"),
  },
];

/** Icon-only bottom tab bar: the active tab is violet with a short underline. */
export function MobileNavBar() {
  const pathname = useLocation().pathname;
  const { isKids } = useProfiles();
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  const visibleTabs = tabs.filter((tab) => !(isKids && "hideForKids" in tab && tab.hideForKids));

  // The profile screens are full-screen, with their own buttons at the bottom.
  if (isProfileFlowPath(pathname)) return null;
  // The Videos page has its own bottom bar.
  if (pathname.startsWith("/videos")) return null;
  if (cinema) return <CinemaNavBar />;

  return (
    <nav
      aria-label={t("Bottom Navigation")}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-16px_rgba(20,20,43,0.25)] backdrop-blur-xl desk:hidden"
    >
      <ul className="mx-auto flex max-w-md items-center justify-around px-1 pt-2">
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          const active = tab.match(pathname);
          return (
            <li key={tab.label} className="flex min-w-0 flex-1 justify-center">
              <Link
                to={tab.href}
                aria-label={t(tab.label)}
                aria-current={active ? "page" : undefined}
                onClick={() => triggerHaptic("selection")}
                className={`group relative flex h-12 w-full max-w-16 items-center justify-center rounded-2xl transition-colors active:scale-90 ${
                  active ? "text-primary" : "text-foreground/45 hover:text-foreground/70"
                }`}
              >
                <Icon className="size-[26px]" strokeWidth={active ? 2.1 : 1.7} />
                <span
                  aria-hidden="true"
                  className={`absolute bottom-0 h-[3px] w-7 rounded-full bg-primary transition-all duration-200 ${
                    active ? "scale-x-100 opacity-100" : "scale-x-0 opacity-0"
                  }`}
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
