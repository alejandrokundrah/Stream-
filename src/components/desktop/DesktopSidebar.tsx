import { Link, useLocation } from "@tanstack/react-router";
import { AudioLines, Settings, Trophy } from "lucide-react";
import { ClipsIcon } from "../ClipsIcon";
import { DiscoveryIcon } from "../DiscoveryIcon";
import { HomeGridIcon } from "../HomeGridIcon";
import { LiveTvIcon } from "../LiveTvIcon";
import { ProfileAvatar } from "../ProfileAvatar";
import { WatchlistIcon } from "../WatchlistIcon";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import { useProfiles } from "../../lib/profiles-supabase";
import { useCinemaDesktop } from "../../lib/skin";

type NavItem = {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  match: (path: string) => boolean;
  hideForKids?: boolean;
};

const ITEMS: NavItem[] = [
  { label: "Home", href: "/", icon: HomeGridIcon, match: (path) => path === "/" },
  {
    label: "Discovery",
    href: "/explore",
    icon: DiscoveryIcon,
    match: (path) =>
      path.startsWith("/explore") || path.startsWith("/search") || path.startsWith("/top-searches"),
  },
  { label: "Live TV", href: "/live", icon: LiveTvIcon, match: (path) => path.startsWith("/live") },
  {
    label: "Sports",
    href: "/sports",
    icon: Trophy,
    match: (path) => path.startsWith("/sports"),
    hideForKids: true,
  },
  { label: "Clips", href: "/clips", icon: ClipsIcon, match: (path) => path.startsWith("/clips") },
  {
    label: "Music",
    href: "/music",
    icon: AudioLines,
    match: (path) => path.startsWith("/music"),
    hideForKids: true,
  },
  {
    label: "My List",
    href: "/watchlist",
    icon: WatchlistIcon,
    match: (path) => path.startsWith("/watchlist"),
  },
];

function linkClass(active: boolean) {
  return `group flex min-h-12 items-center gap-4 rounded-2xl px-4 text-[0.9375rem] font-semibold transition-colors ${
    active
      ? "bg-foreground/[0.1] text-foreground"
      : "text-foreground/60 hover:bg-foreground/[0.06] hover:text-foreground"
  }`;
}

/**
 * Desktop and TV navigation: logo, the main sections, who is watching, and settings. Phones use the
 * bottom tab bar instead, so this is hidden below the `desk` breakpoint.
 */
export function DesktopSidebar() {
  const pathname = useLocation().pathname;
  const { t } = useTranslation();
  const { profiles, activeProfile, isKids } = useProfiles();
  const items = ITEMS.filter((item) => !(isKids && item.hideForKids));
  const cinema = useCinemaDesktop();

  return (
    <aside
      aria-label={t("Sidebar")}
      className={`desk-sidebar fixed inset-y-0 left-0 z-50 hidden w-[var(--desk-sidebar-w)] flex-col overflow-y-auto overflow-x-hidden px-4 pb-6 pt-7 backdrop-blur-xl desk:flex ${
        cinema ? "cinema-settings" : ""
      }`}
    >
      <Link
        to="/"
        onClick={() => triggerHaptic("light")}
        aria-label={t("STREAM+ Home")}
        className="mb-8 flex h-10 items-center px-3"
      >
        <img
          src="/stream-logo.svg"
          alt="STREAM+"
          className="desk-sidebar-label h-8 w-auto max-w-[9.5rem]"
        />
        {/* The collapsed rail (TV, narrow windows) shows the app icon instead of the wordmark. */}
        <img
          src="/icons/icon-192.png"
          alt=""
          aria-hidden="true"
          draggable={false}
          className="desk-sidebar-mark size-11 rounded-xl object-contain"
        />
      </Link>

      <nav aria-label={t("Primary")} className="space-y-1.5">
        {items.map((item) => {
          const Icon = item.icon;
          const active = item.match(pathname);
          return (
            <Link
              key={item.href}
              to={item.href}
              aria-current={active ? "page" : undefined}
              onClick={() => triggerHaptic("selection")}
              className={linkClass(active)}
            >
              <Icon className="size-6 shrink-0" strokeWidth={active ? 2.2 : 1.8} />
              <span className="desk-sidebar-label truncate">{t(item.label)}</span>
            </Link>
          );
        })}
      </nav>

      <section aria-label={t("Who's watching")} className="mt-9">
        <h2 className="desk-sidebar-label mb-3 px-4 font-display text-lg font-extrabold">
          {t("Who's Watching")}
        </h2>
        <ul className="space-y-1.5">
          {profiles.slice(0, 5).map((profile) => {
            const active = profile.id === activeProfile?.id;
            return (
              <li key={profile.id}>
                <Link
                  to="/profiles"
                  search={{ selected: profile.id }}
                  onClick={() => triggerHaptic("selection")}
                  aria-label={t("Switch to {name}", { name: profile.name })}
                  aria-current={active ? "true" : undefined}
                  className={linkClass(active)}
                >
                  <ProfileAvatar profile={profile} className="size-8 shrink-0 rounded-xl" />
                  <span className="desk-sidebar-label truncate">{profile.name}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <Link
        to="/profile"
        onClick={() => triggerHaptic("selection")}
        className={`${linkClass(pathname.startsWith("/profile") || pathname.startsWith("/account") || pathname.startsWith("/devices"))} mt-auto`}
      >
        <Settings className="size-6 shrink-0" strokeWidth={1.8} />
        <span className="desk-sidebar-label truncate">{t("Settings")}</span>
      </Link>
    </aside>
  );
}
