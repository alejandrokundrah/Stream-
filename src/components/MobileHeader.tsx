import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type ComponentProps } from "react";
import {
  Search,
  Bell,
  Sparkles,
  Baby,
  ShieldCheck,
  ArrowLeft,
  CheckCheck,
  Film,
  Flame,
  ArrowRight,
} from "lucide-react";
import { triggerHaptic } from "../lib/haptics";
import { useProfileSettings } from "../lib/settings-supabase";
import { useProfiles } from "../lib/profiles-supabase";
import { DesktopTopBar } from "./desktop/DesktopTopBar";
import { NotificationsSheet } from "./NotificationsSheet";
import { CinemaNotificationsSheet } from "./cinema/CinemaNotificationsSheet";
import { useCinemaSkinAnywhere } from "../lib/skin";
import { ProfileAvatar } from "./ProfileAvatar";
import { useNotifications } from "../lib/use-notifications";
import { Avatar, AvatarFallback } from "./ui/avatar";
import { useTranslation } from "../lib/i18n";
import { SlidersHorizontal } from "lucide-react";

type MobileHeaderProps = {
  onOpenSearch?: () => void;
  activeFilter?: string;
  onSelectFilter?: (filter: string) => void;
  /** The redesigned phone Home: welcome row, search bar and rounded section chips. */
  variant?: "home";
};

export function MobileHeader({ onOpenSearch, variant }: MobileHeaderProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const pathname = location.pathname;
  const { isKids, setKidsMode, activeProfile } = useProfiles();
  const profileSettings = useProfileSettings(activeProfile?.id);
  const { t } = useTranslation();

  const [mounted, setMounted] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const {
    items: notifications,
    readIds,
    unreadCount,
    isLoading: notificationsLoading,
    markRead,
    markAllRead,
  } = useNotifications({
    profileId: activeProfile?.id,
    settings: profileSettings.settings,
    kidsOnly: isKids,
  });

  const closeNotifications = () => {
    triggerHaptic("light");
    setNotifOpen(false);
  };

  useEffect(() => {
    if (!notifOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNotifOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [notifOpen]);

  const handleSearchClick = () => {
    triggerHaptic("light");
    if (onOpenSearch) {
      onOpenSearch();
    } else {
      void navigate({ to: "/search" });
    }
  };

  const handleModeToggle = async () => {
    triggerHaptic("medium");
    if (isKids) {
      const ok = await setKidsMode(false);
      if (ok) {
        void navigate({ to: "/" });
      }
    } else {
      const ok = await setKidsMode(true);
      if (ok) {
        void navigate({ to: "/kids" });
      }
    }
  };

  const matureEnabled = mounted && !isKids && profileSettings.settings?.mature_content;

  const categories = [
    { label: t("Home"), href: "/" },
    { label: t("Movies"), href: "/movies" },
    { label: t("Series"), href: "/series" },
    // Videos is YouTube-powered and not shown on Kids profiles.
    ...(!isKids ? [{ label: t("Videos"), href: "/videos" }] : []),
    { label: t("Live TV"), href: "/live" },
    ...(!isKids ? [{ label: t("Sports"), href: "/sports" }] : []),
    { label: t("Kids"), href: "/kids" },
    ...(matureEnabled ? [{ label: "18+", href: "/mature" }] : []),
  ];

  const searchButton = (
    <button
      type="button"
      aria-label={t("Search")}
      onClick={handleSearchClick}
      className="flex size-11 items-center justify-center rounded-full text-foreground transition hover:bg-foreground/[0.06] active:scale-90"
    >
      <Search className="size-[26px]" strokeWidth={1.8} />
    </button>
  );

  const bellButton = (
    <button
      type="button"
      onClick={() => {
        triggerHaptic("light");
        setNotifOpen(true);
      }}
      className="relative flex size-11 items-center justify-center rounded-full text-foreground transition hover:bg-foreground/[0.06] active:scale-90"
      aria-label={t("Notifications")}
    >
      <Bell className="size-[26px]" strokeWidth={1.8} />
      {unreadCount > 0 && (
        <span className="absolute right-2.5 top-2.5 size-2.5 rounded-full bg-destructive ring-2 ring-background">
          <span className="sr-only">
            {t("{count} unread notifications", { count: unreadCount })}
          </span>
        </span>
      )}
    </button>
  );

  return (
    <>
      <header
        className={`stream-header z-30 w-full pt-[max(0.5rem,env(safe-area-inset-top))] transition-all duration-300 desk:sticky desk:top-0 ${
          scrolled ? "scrolled" : ""
        }`}
      >
        {variant === "home" ? (
          <div className="px-5 pb-3 pt-2 desk:hidden">
            <div className="flex items-center gap-3">
              <Link
                to="/profiles"
                aria-label={t("Switch profile")}
                onClick={() => triggerHaptic("light")}
                className="shrink-0 rounded-full ring-2 ring-foreground/10 transition active:scale-90"
              >
                <ProfileAvatar profile={activeProfile} className="size-[52px] rounded-full text-lg" />
              </Link>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] text-muted-foreground">
                  {isKids ? t("Let's watch something fun") : t("Welcome back")}
                </p>
                <p className="truncate font-display text-lg font-bold leading-tight text-foreground">
                  {isKids
                    ? t("Hi, superstar")
                    : profileSettings.settings?.display_name || activeProfile?.name || t("Hi there")}
                </p>
              </div>
              <div className="rounded-full bg-surface shadow-[0_0_0_1px_var(--border)]">{bellButton}</div>
            </div>
            <div className="mt-4 flex items-center gap-3">
              <button
                type="button"
                onClick={handleSearchClick}
                className="flex h-14 min-w-0 flex-1 items-center gap-3 rounded-full bg-surface px-5 text-left shadow-[0_0_0_1px_var(--border)] transition active:scale-[0.98]"
              >
                <Search className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.8} />
                <span className="truncate text-[15px] text-muted-foreground">
                  {t("Movies, series, shows...")}
                </span>
              </button>
              <Link
                to="/explore"
                aria-label={t("Filters")}
                onClick={() => triggerHaptic("light")}
                className="flex size-14 shrink-0 items-center justify-center rounded-full bg-surface text-foreground shadow-[0_0_0_1px_var(--border)] transition active:scale-90"
              >
                <SlidersHorizontal className="size-5" strokeWidth={1.8} />
              </Link>
            </div>
          </div>
        ) : (
        {/* Mobile: greeting */}
        <div className="flex items-center gap-3 px-5 pb-3 pt-2 desk:hidden">
          <Link
            to="/profiles"
            aria-label={t("Switch profile")}
            onClick={() => triggerHaptic("light")}
            className="shrink-0 rounded-full transition active:scale-90"
          >
            <ProfileAvatar profile={activeProfile} className="size-12 rounded-full text-lg" />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-lg font-bold leading-tight text-foreground">
              {isKids
                ? t("Hi, superstar")
                : profileSettings.settings?.display_name || activeProfile?.name
                  ? t("Hi, {name}", {
                      name: profileSettings.settings?.display_name || activeProfile?.name || "",
                    })
                  : t("Hi there")}
            </p>
            <p className="truncate text-sm text-muted-foreground">
              {isKids ? t("Let's watch something fun") : t("Let's watch a movie")}
            </p>
          </div>
          <div className="flex items-center">
            {searchButton}
            {bellButton}
          </div>
        </div>
        )}

        {/* Desktop and TV: section pills, search, alerts and profile (the logo lives in the sidebar) */}
        <DesktopTopBar
          pathname={pathname}
          links={categories.filter((cat) => !["/", "/kids", "/mature"].includes(cat.href))}
          moreLinks={categories.filter((cat) => ["/kids", "/mature"].includes(cat.href))}
          profile={activeProfile}
          displayName={
            isKids ? t("Kids") : profileSettings.settings?.display_name || activeProfile?.name || ""
          }
          isKids={isKids}
          bell={bellButton}
          onSearch={handleSearchClick}
          onToggleKids={() => void handleModeToggle()}
        />

        {/* Mobile horizontal category rail */}
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-5 pb-2 desk:hidden [scrollbar-width:none]">
          {categories.map((cat) => {
            const isSelected = cat.href === "/" ? pathname === "/" : pathname.startsWith(cat.href);
            return (
              <Link
                key={cat.label}
                to={cat.href}
                onClick={() => triggerHaptic("selection")}
                className={`shrink-0 rounded-full font-semibold transition-all active:scale-95 ${
                  variant === "home" ? "px-6 py-3 text-[15px]" : "px-4 py-1.5 text-sm"
                } ${
                  isSelected
                    ? "bg-primary text-primary-foreground shadow-sm shadow-primary/30"
                    : "bg-surface text-foreground/70 shadow-[0_0_0_1px_var(--border)] hover:text-foreground"
                }`}
              >
                {cat.label}
              </Link>
            );
          })}
        </div>
      </header>

      {notifOpen && (
        <NotificationsSheetView
          items={notifications}
          readIds={readIds}
          loading={notificationsLoading}
          unreadCount={unreadCount}
          onClose={closeNotifications}
          onMarkRead={markRead}
          onMarkAllRead={() => {
            triggerHaptic("medium");
            markAllRead();
          }}
        />
      )}
    </>
  );
}

/** Classic or Cinema notifications panel, depending on the selected skin. */
function NotificationsSheetView(props: ComponentProps<typeof NotificationsSheet>) {
  const cinema = useCinemaSkinAnywhere();
  return cinema ? <CinemaNotificationsSheet {...props} /> : <NotificationsSheet {...props} />;
}
