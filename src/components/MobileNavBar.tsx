import { Link, useLocation } from "@tanstack/react-router";
import { Bookmark, Compass, House, CircleUserRound, Tv } from "lucide-react";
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
      icon: Tv,
      isActive: pathname.startsWith("/series"),
    },
    {
      label: "My List",
      href: "/watchlist",
      icon: Bookmark,
      isActive: pathname.startsWith("/watchlist"),
    },
    {
      label: "Profile",
      href: "/profile",
      icon: CircleUserRound,
      isActive: pathname.startsWith("/profile") || pathname.startsWith("/profiles"),
    },
  ];

  return (
    <nav
      aria-label="Bottom Navigation"
      className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-md rounded-3xl border border-white/[0.12] bg-[#07090e]/85 p-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.8),0_0_20px_rgba(229,9,20,0.06)] backdrop-blur-2xl transition-all md:hidden"
    >
      <div className="flex items-center justify-around px-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = tab.isActive;
          return (
            <Link
              key={tab.label}
              to={tab.href}
              onClick={() => triggerHaptic("selection")}
              className={`group relative flex min-w-[58px] flex-col items-center justify-center rounded-2xl py-1 px-1.5 transition-all duration-200 active:scale-90 ${
                active ? "text-white" : "text-white/45 hover:text-white/80"
              }`}
            >
              {/* Active glow pill */}
              {active && (
                <span className="absolute inset-0 rounded-2xl bg-white/[0.08] shadow-[inset_0_1px_1px_rgba(255,255,255,0.15),0_0_15px_rgba(229,9,20,0.25)]" />
              )}
              <div
                className={`relative flex size-7 items-center justify-center transition-all duration-200 ${
                  active ? "text-primary scale-110 drop-shadow-[0_0_8px_rgba(229,9,20,0.8)]" : ""
                }`}
              >
                <Icon
                  className={`size-[19px] transition-transform ${active ? "stroke-[2.4]" : "stroke-[1.8]"}`}
                />
              </div>
              <span
                className={`relative mt-0.5 text-[10px] tracking-tight transition-colors ${
                  active ? "font-bold text-white" : "font-medium text-white/50"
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
