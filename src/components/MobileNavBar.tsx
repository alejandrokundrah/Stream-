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
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.06] bg-[#06070a]/95 p-1.5 backdrop-blur-xl transition-all md:hidden"
    >
      <div className="mx-auto max-w-screen-xl flex items-center justify-around px-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = tab.isActive;
          return (
            <Link
              key={tab.label}
              to={tab.href}
              onClick={() => triggerHaptic("selection")}
              className={`group relative flex min-w-[58px] flex-col items-center justify-center rounded-lg py-1 px-1.5 transition-all duration-200 active:scale-90 ${
                active ? "text-white" : "text-white/40 hover:text-white/70"
              }`}
            >
              <div
                className={`relative flex size-7 items-center justify-center transition-all duration-200 ${
                  active ? "text-primary" : ""
                }`}
              >
                <Icon
                  className={`size-[20px] transition-transform ${active ? "scale-110" : ""}`}
                  strokeWidth={active ? 2.5 : 1.8}
                />
              </div>
              <span
                className={`relative mt-0.5 text-[10px] tracking-tight transition-colors ${
                  active ? "font-bold text-white" : "font-medium text-white/45"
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
