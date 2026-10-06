import { Link, useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Search, Bell } from "lucide-react";
import { triggerHaptic } from "../lib/haptics";
import { useAdultPinGate, useSettings } from "../lib/library";
import { useProfiles } from "../lib/profiles";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";

type MobileHeaderProps = {
  onOpenSearch?: () => void;
  activeFilter?: string;
  onSelectFilter?: (filter: string) => void;
};

export function MobileHeader({ onOpenSearch }: MobileHeaderProps) {
  const location = useLocation();
  const pathname = location.pathname;
  const settings = useSettings();
  const gate = useAdultPinGate();
  const { activeProfile } = useProfiles();
  const showNotifBadge =
    settings.notifications?.newReleases || settings.notifications?.watchlistUpdates;

  // Both hooks read storage, so they hold their defaults through SSR and the
  // first client paint. Gating on `mounted` keeps the server HTML and the first
  // paint identical, so the 18+ chip never flashes in before it is opted into.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // 18+ stays out of the rail until it is switched on in Profile. Enabling it
  // there forces an access PIN first, so requiring both also covers the case
  // where the setting is on but the PIN was later removed.
  const kidsProfile = activeProfile?.isKids === true;
  const matureEnabled = mounted && !kidsProfile && settings.app.matureContent && gate.hasPin;

  const categories = [
    { label: "Home", href: "/" },
    { label: "Movies", href: "/movies" },
    { label: "Series", href: "/series" },
    ...(!kidsProfile ? [{ label: "Sports", href: "/sports" }] : []),
    { label: "Kids", href: "/kids" },
    ...(matureEnabled ? [{ label: "18+", href: "/mature" }] : []),
  ];

  return (
    <header className="stream-header sticky top-0 z-30 w-full border-b border-white/[0.06] bg-[#090a0f]/80 pt-[max(0.65rem,env(safe-area-inset-top))] backdrop-blur-xl transition-all">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-4 pb-2.5 sm:px-6 lg:px-8">
        <Link
          to="/"
          onClick={() => triggerHaptic("light")}
          className="flex items-center transition-transform active:scale-95"
          aria-label="STREAM+ Home"
        >
          <img
            src="/stream-logo.svg"
            alt="STREAM+"
            className="h-6 w-auto max-w-[125px] sm:h-7 sm:max-w-[150px] object-contain"
          />
        </Link>

        <nav className="hidden items-center gap-5 md:flex" aria-label="Primary navigation">
          {categories.map((cat) => {
            const isSelected = cat.href === "/" ? pathname === "/" : pathname.startsWith(cat.href);
            return (
              <Link
                key={`desktop-${cat.label}`}
                to={cat.href}
                onClick={() => triggerHaptic("selection")}
                className={`relative py-2 text-sm font-semibold transition-colors ${
                  isSelected ? "text-white" : "text-white/55 hover:text-white"
                }`}
              >
                {cat.label}
                {isSelected && (
                  <span className="absolute -bottom-3 left-0 right-0 h-0.5 rounded-full bg-primary" />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-1.5">
          {onOpenSearch && (
            <button
              type="button"
              aria-label="Search"
              onClick={() => {
                triggerHaptic("light");
                onOpenSearch();
              }}
              className="flex size-9 items-center justify-center rounded-full bg-white/[0.06] text-muted-foreground transition hover:bg-white/10 hover:text-white active:scale-90"
            >
              <Search className="size-4" />
            </button>
          )}

          <Link
            to="/profiles"
            onClick={() => triggerHaptic("light")}
            className="flex items-center gap-1.5 rounded-full bg-white/[0.06] py-1 pl-1 pr-2 text-xs font-bold text-white transition hover:bg-white/10"
            aria-label="Switch profile"
          >
            <Avatar className="size-7">
              {activeProfile?.image?.startsWith("data:") && (
                <AvatarImage src={activeProfile.image} alt="" />
              )}
              <AvatarFallback className="bg-primary/20 text-[10px] text-primary">
                {activeProfile?.name?.[0]?.toUpperCase() ?? "P"}
              </AvatarFallback>
            </Avatar>
            <span className="hidden max-w-20 truncate sm:block">
              {activeProfile?.name ?? "Profile"}
            </span>
          </Link>

          <Link
            to="/profile"
            onClick={() => triggerHaptic("light")}
            className="relative flex size-9 items-center justify-center rounded-full bg-white/[0.06] text-muted-foreground transition hover:bg-white/10 hover:text-white active:scale-90"
            aria-label="Notifications"
          >
            <Bell className="size-4" />
            {showNotifBadge && (
              <span className="absolute -top-0.5 -right-0.5 flex size-3 items-center justify-center rounded-full bg-primary ring-2 ring-[#090a0f]">
                <span className="sr-only">New notifications</span>
              </span>
            )}
          </Link>
        </div>
      </div>

      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-4 pb-2.5 md:hidden [scrollbar-width:none]">
        {categories.map((cat) => {
          const isSelected = cat.href === "/" ? pathname === "/" : pathname.startsWith(cat.href);
          return (
            <Link
              key={cat.label}
              to={cat.href}
              onClick={() => triggerHaptic("selection")}
              className={`shrink-0 rounded-full px-3.5 py-1 text-xs font-semibold transition-all active:scale-95 ${
                isSelected
                  ? "bg-white text-black shadow-md shadow-white/10"
                  : "bg-white/[0.06] text-white/70 hover:bg-white/10 hover:text-white"
              }`}
            >
              {cat.label}
            </Link>
          );
        })}
      </div>
    </header>
  );
}
