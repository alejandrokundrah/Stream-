import { Link, useLocation } from "@tanstack/react-router";
import { Bookmark, Clapperboard, Compass, House, CircleUserRound } from "lucide-react";
import { triggerHaptic } from "../lib/haptics";

export function MobileNavBar() {
  const location = useLocation();
  const pathname = location.pathname;

  const tabs = [
    { label: "Home", href: "/", icon: House, isActive: pathname === "/" },
    {
      label: "Explore",
      href: "/explore",
      icon: Compass,
      isActive: pathname.startsWith("/explore"),
    },
    {
      label: "Series",
      href: "/series",
      icon: Clapperboard,
      isActive: pathname.startsWith("/series"),
    },
    {
      label: "Profile",
      href: "/profile",
      icon: CircleUserRound,
      isActive: pathname.startsWith("/profile"),
    },
    {
      label: "Watchlist",
      href: "/watchlist",
      icon: Bookmark,
      isActive: pathname.startsWith("/watchlist"),
    },
  ];

  return (
    <nav
      aria-label="Bottom Navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.1] bg-[#090a0f]/95 pb-[max(0.6rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_28px_rgba(0,0,0,0.35)] backdrop-blur-2xl transition-all md:hidden"
    >
      <div className="mx-auto flex max-w-md items-center justify-around px-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = tab.isActive;
          return (
            <Link
              key={tab.label}
              to={tab.href}
              onClick={() => triggerHaptic("selection")}
              className={`group relative flex min-w-[56px] flex-col items-center justify-center rounded-2xl px-1 py-0.5 transition-all active:scale-90 ${
                active ? "text-primary" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {/* Active glow pill */}
              {active && (
                <span className="absolute inset-x-2 top-0 h-full rounded-2xl bg-primary/[0.09]" />
              )}
              <div
                className={`relative flex size-9 items-center justify-center rounded-xl transition-all duration-200 ${
                  active
                    ? "text-primary drop-shadow-[0_0_10px_rgba(229,9,20,0.65)]"
                    : "group-hover:bg-white/5"
                }`}
              >
                <Icon
                  className={`size-[18px] transition-transform ${active ? "stroke-[2.5]" : "stroke-[1.75]"}`}
                />
              </div>
              <span
                className={`relative mt-0.5 text-[9px] tracking-tight transition-colors ${
                  active ? "font-bold text-foreground" : "font-medium text-muted-foreground"
                }`}
              >
                {tab.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
