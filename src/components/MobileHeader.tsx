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
import { ProfileAvatar } from "./ProfileAvatar";
import { Avatar, AvatarFallback } from "./ui/avatar";
import { useTranslation } from "../lib/i18n";

type MobileHeaderProps = {
  onOpenSearch?: () => void;
  activeFilter?: string;
  onSelectFilter?: (filter: string) => void;
};

type NotificationItem = {
  id: string;
  title: string;
  message: string;
  time: string;
  icon: typeof Film;
};

const NOTIFICATIONS: NotificationItem[] = [
  {
    id: "notif-1",
    title: "STREAM+ 2.0 Live",
    message: "Experience our redesigned 4K HDR cinema player & custom audio.",
    time: "Just now",
    icon: Sparkles,
  },
  {
    id: "notif-2",
    title: "Trending Movies Updated",
    message: "New blockbuster releases and award-winning series added today.",
    time: "2h ago",
    icon: Flame,
  },
  {
    id: "notif-3",
    title: "Local Sync Active",
    message: "Your watchlist and playback positions are synced locally.",
    time: "1d ago",
    icon: Film,
  },
];

// Only the ids of read notifications are stored. The icons are components and
// cannot survive JSON, so they always come from NOTIFICATIONS above.
const READ_KEY = "streamplus:notifications-read";
const DEFAULT_READ = ["notif-3"];

function loadReadIds(): string[] {
  if (typeof window === "undefined") return DEFAULT_READ;
  try {
    const saved = localStorage.getItem(READ_KEY);
    const parsed: unknown = saved ? JSON.parse(saved) : DEFAULT_READ;
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string")
      : DEFAULT_READ;
  } catch {
    return DEFAULT_READ;
  }
}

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
  const [readIds, setReadIds] = useState<string[]>(DEFAULT_READ);

  useEffect(() => {
    setMounted(true);
    setReadIds(loadReadIds());
  }, []);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const unreadCount = NOTIFICATIONS.filter((n) => !readIds.includes(n.id)).length;

  const persistRead = (ids: string[]) => {
    setReadIds(ids);
    try {
      localStorage.setItem(READ_KEY, JSON.stringify(ids));
    } catch {
      // Ignore
    }
  };

  const markAllRead = () => {
    triggerHaptic("medium");
    persistRead(NOTIFICATIONS.map((n) => n.id));
  };

  const markRead = (id: string) => {
    if (readIds.includes(id)) return;
    triggerHaptic("selection");
    persistRead([...readIds, id]);
  };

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
    { label: t("Clips"), href: "/clips" },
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

      {/* Notifications: full-screen sheet on touch devices, side panel on desktop */}
      {notifOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={closeNotifications}
        >
          <div
            className="app-canvas flex h-full w-full flex-col shadow-2xl animate-in slide-in-from-right duration-200 desk:max-w-md desk:rounded-l-3xl"
            role="dialog"
            aria-modal="true"
            aria-label="Notifications"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="border-b border-border pt-[env(safe-area-inset-top)]">
              <div className="grid h-16 grid-cols-[2.75rem_1fr_2.75rem] items-center px-4">
                <button
                  type="button"
                  onClick={closeNotifications}
                  aria-label="Close notifications"
                  className="flex size-11 items-center justify-center rounded-full transition hover:bg-foreground/[0.06] active:scale-90"
                >
                  <ArrowLeft className="size-6" strokeWidth={1.8} />
                </button>
                <h2 className="text-center font-display text-lg font-semibold">Notifications</h2>
                {unreadCount > 0 ? (
                  <button
                    type="button"
                    onClick={markAllRead}
                    aria-label="Mark all as read"
                    className="flex size-11 items-center justify-center rounded-full text-primary transition hover:bg-primary/10 active:scale-90"
                  >
                    <CheckCheck className="size-6" strokeWidth={1.8} />
                  </button>
                ) : (
                  <span aria-hidden="true" />
                )}
              </div>
            </header>

            <div className="flex-1 overflow-y-auto px-5 py-5">
              {unreadCount > 0 && (
                <p className="mb-3 text-sm font-semibold text-primary">{unreadCount} new</p>
              )}
              <ul className="space-y-3">
                {NOTIFICATIONS.map((notif) => {
                  const Icon = notif.icon;
                  const read = readIds.includes(notif.id);
                  return (
                    <li key={notif.id}>
                      <button
                        type="button"
                        onClick={() => markRead(notif.id)}
                        className="card-soft flex w-full items-start gap-4 rounded-2xl p-4 text-left transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <span
                          className={`flex size-11 shrink-0 items-center justify-center rounded-full ${
                            read
                              ? "bg-foreground/[0.06] text-foreground/45"
                              : "bg-primary/10 text-primary"
                          }`}
                        >
                          <Icon className="size-5" strokeWidth={1.8} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-3">
                            <span
                              className={`truncate text-[15px] ${
                                read
                                  ? "font-medium text-foreground/70"
                                  : "font-bold text-foreground"
                              }`}
                            >
                              {notif.title}
                            </span>
                            <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                              {notif.time}
                              {!read && (
                                <span className="size-2 rounded-full bg-primary">
                                  <span className="sr-only">Unread</span>
                                </span>
                              )}
                            </span>
                          </span>
                          <span
                            className={`mt-1 block text-sm leading-relaxed ${
                              read ? "text-muted-foreground/80" : "text-muted-foreground"
                            }`}
                          >
                            {notif.message}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="border-t border-border px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
              <Link
                to="/explore"
                onClick={() => {
                  closeNotifications();
                  triggerHaptic("light");
                }}
                className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-primary text-base font-semibold text-primary-foreground transition active:scale-[0.98]"
              >
                <span>Browse what&apos;s new</span>
                <ArrowRight className="size-5" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
