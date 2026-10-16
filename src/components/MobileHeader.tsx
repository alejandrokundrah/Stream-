import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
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
import { NotificationsSheet } from "./NotificationsSheet";
import { ProfileAvatar } from "./ProfileAvatar";
import { useNotifications } from "../lib/use-notifications";
import { Avatar, AvatarFallback } from "./ui/avatar";
import { useTranslation } from "../lib/i18n";

type MobileHeaderProps = {
  onOpenSearch?: () => void;
  activeFilter?: string;
  onSelectFilter?: (filter: string) => void;
};

export function MobileHeader({ onOpenSearch }: MobileHeaderProps) {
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
      aria-label="Search"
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
      aria-label="Notifications"
    >
      <Bell className="size-[26px]" strokeWidth={1.8} />
      {unreadCount > 0 && (
        <span className="absolute right-2.5 top-2.5 size-2.5 rounded-full bg-destructive ring-2 ring-background">
          <span className="sr-only">{unreadCount} unread notifications</span>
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
        {/* Mobile: greeting */}
        <div className="flex items-center gap-3 px-5 pb-3 pt-2 desk:hidden">
          <Link
            to="/profiles"
            aria-label="Switch profile"
            onClick={() => triggerHaptic("light")}
            className="shrink-0 rounded-full transition active:scale-90"
          >
            <ProfileAvatar profile={activeProfile} className="size-12 rounded-full text-lg" />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-lg font-bold leading-tight text-foreground">
              {isKids
                ? "Hi, superstar"
                : profileSettings.settings?.display_name || activeProfile?.name
                  ? `Hi, ${profileSettings.settings?.display_name || activeProfile?.name}`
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

        {/* Desktop: logo, primary navigation, search */}
        <div className="hidden items-center justify-between gap-6 px-6 pb-2 desk:flex lg:px-8">
          <Link
            to="/"
            onClick={() => triggerHaptic("light")}
            className="flex items-center transition-transform active:scale-95"
            aria-label="STREAM+ Home"
          >
            <img
              src="/stream-logo.svg"
              alt="STREAM+"
              className="h-7 w-auto max-w-[150px] object-contain"
            />
          </Link>

          <nav className="flex items-center gap-6" aria-label="Primary navigation">
            {categories.map((cat) => {
              const isSelected =
                cat.href === "/" ? pathname === "/" : pathname.startsWith(cat.href);
              return (
                <Link
                  key={`desktop-${cat.label}`}
                  to={cat.href}
                  onClick={() => triggerHaptic("selection")}
                  className={`relative py-2 text-sm font-semibold transition-colors ${
                    isSelected ? "text-foreground" : "text-foreground/50 hover:text-foreground"
                  }`}
                >
                  {cat.label}
                  {isSelected && (
                    <span className="absolute -bottom-0.5 left-0 right-0 h-0.5 rounded-full bg-primary" />
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={handleSearchClick}
              aria-label="Search"
              className="flex items-center gap-2.5 rounded-full bg-foreground/[0.06] py-2 pl-3.5 pr-2.5 text-xs text-foreground/50 transition-all hover:bg-foreground/[0.1] hover:text-foreground/80"
            >
              <Search className="size-3.5" />
              <span>{t("Search titles, actors, genres…")}</span>
              <kbd className="rounded bg-foreground/10 px-1.5 py-0.5 text-[10px] font-semibold text-foreground/50">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={handleModeToggle}
              className={`group flex items-center gap-2 rounded-full p-1 pr-3 text-xs font-bold transition-all active:scale-95 ${
                isKids
                  ? "bg-amber-400/15 text-amber-600 hover:bg-amber-400/25 dark:text-amber-300"
                  : "bg-foreground/[0.06] text-foreground hover:bg-foreground/[0.1]"
              }`}
              title={isKids ? "Exit Kids Mode" : "Switch to Kids Mode"}
              aria-label={isKids ? "Exit Kids Mode" : "Switch to Kids Mode"}
            >
              <div className="relative">
                <Avatar className="size-7">
                  <AvatarFallback
                    className={`text-[10px] font-black ${
                      isKids
                        ? "bg-gradient-to-br from-amber-400 to-pink-500 text-white"
                        : "bg-primary/15 text-primary"
                    }`}
                  >
                    {isKids ? <Baby className="size-3.5" /> : <ShieldCheck className="size-3.5" />}
                  </AvatarFallback>
                </Avatar>
                <span
                  className={`absolute bottom-0 right-0 size-2 rounded-full ring-2 ring-background ${
                    isKids ? "bg-amber-400" : "bg-emerald-500"
                  }`}
                />
              </div>
              <span className="max-w-20 truncate text-[11px] font-bold tracking-tight">
                {isKids ? "Kids" : "Normal"}
              </span>
            </button>

            {bellButton}
          </div>
        </div>

        {/* Mobile horizontal category rail */}
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-5 pb-2 desk:hidden [scrollbar-width:none]">
          {categories.map((cat) => {
            const isSelected = cat.href === "/" ? pathname === "/" : pathname.startsWith(cat.href);
            return (
              <Link
                key={cat.label}
                to={cat.href}
                onClick={() => triggerHaptic("selection")}
                className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-semibold transition-all active:scale-95 ${
                  isSelected
                    ? "bg-primary text-primary-foreground shadow-sm shadow-primary/30"
                    : "bg-surface text-foreground/60 shadow-[0_0_0_1px_var(--border)] hover:text-foreground"
                }`}
              >
                {cat.label}
              </Link>
            );
          })}
        </div>
      </header>

      {notifOpen && (
        <NotificationsSheet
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
