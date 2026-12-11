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

/** Floating pill tab bar: round icon buttons, the active one filled. */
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
  // The download page is a plain landing page.
  if (pathname === "/download") return null;
  if (cinema) return <CinemaNavBar />;

  return (
    <nav
      aria-label={t("Bottom Navigation")}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-6 pb-[max(1rem,env(safe-area-inset-bottom))] desk:hidden"
    >
      <ul className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-surface/95 p-2 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.45)] ring-1 ring-foreground/10 backdrop-blur-xl">
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          const active = tab.match(pathname);
          return (
            <li key={tab.label}>
              <Link
                to={tab.href}
                aria-label={t(tab.label)}
                aria-current={active ? "page" : undefined}
                onClick={() => triggerHaptic("selection")}
                className={`flex size-12 items-center justify-center rounded-full transition-all active:scale-90 ${
                  active
                    ? "bg-primary text-primary-foreground shadow-md shadow-primary/40"
                    : "text-foreground/55 hover:text-foreground"
                }`}
              >
                <Icon className="size-[22px]" strokeWidth={active ? 2.1 : 1.7} />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
