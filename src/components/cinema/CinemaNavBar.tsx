import { Link, useLocation } from "@tanstack/react-router";
import { Clapperboard, Compass, House, UserRound, type LucideIcon } from "lucide-react";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";

type Tab = {
  label: string;
  href: "/" | "/explore" | "/watchlist" | "/profile";
  icon: LucideIcon;
  /** Solid glyph when active. Icons with inner detail (compass needle, clapper lines) stay outlined. */
  solidWhenActive?: boolean;
  match: (path: string) => boolean;
};

const tabs: Tab[] = [
  { label: "Home", href: "/", icon: House, solidWhenActive: true, match: (path) => path === "/" },
  {
    label: "Discover",
    href: "/explore",
    icon: Compass,
    match: (path) =>
      path.startsWith("/explore") || path.startsWith("/search") || path.startsWith("/top-searches"),
  },
  {
    label: "Collection",
    href: "/watchlist",
    icon: Clapperboard,
    match: (path) => path.startsWith("/watchlist") || path.startsWith("/calendar"),
  },
  {
    label: "Profile",
    href: "/profile",
    icon: UserRound,
    solidWhenActive: true,
    match: (path) => path.startsWith("/profile") || path.startsWith("/account"),
  },
];

/** Cinema skin bottom bar: four labelled tabs on a rounded dark sheet, the active one in white. */
export function CinemaNavBar() {
  const pathname = useLocation().pathname;
  const { t } = useTranslation();

  return (
    <nav
      aria-label={t("Bottom Navigation")}
      className="fixed inset-x-0 bottom-0 z-40 rounded-t-[34px] border-t border-white/10 bg-[#101010]/95 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_-12px_rgba(0,0,0,0.9)] backdrop-blur-xl desk:hidden"
    >
      <ul className="mx-auto flex max-w-xl items-stretch justify-around px-3 pt-4">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = tab.match(pathname);
          return (
            <li key={tab.label} className="flex min-w-0 flex-1 justify-center">
              <Link
                to={tab.href}
                aria-current={active ? "page" : undefined}
                onClick={() => triggerHaptic("selection")}
                className={`flex w-full flex-col items-center gap-1.5 transition active:scale-90 ${
                  active ? "text-white" : "text-white/40 hover:text-white/70"
                }`}
              >
                <Icon
                  className="size-[34px]"
                  strokeWidth={active ? 2 : 1.7}
                  {...(active && tab.solidWhenActive ? { fill: "currentColor" } : {})}
                />
                <span className={`text-[15px] leading-none ${active ? "font-semibold" : "font-medium"}`}>
                  {t(tab.label)}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
