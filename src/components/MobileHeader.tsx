import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Search,
  Bell,
  Sparkles,
  Baby,
  ShieldCheck,
  X,
  Check,
  Film,
  Flame,
  ArrowRight,
} from "lucide-react";
import { triggerHaptic } from "../lib/haptics";
import { useAdultPinGate } from "../lib/library";
import { useProfileSettings } from "../lib/settings";
import { useProfiles } from "../lib/profiles";
import { ProfileAvatar } from "./ProfileAvatar";
import { Avatar, AvatarFallback } from "./ui/avatar";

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
  const gate = useAdultPinGate();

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

  const markAllRead = () => {
    triggerHaptic("medium");
    const all = NOTIFICATIONS.map((n) => n.id);
    setReadIds(all);
    try {
      localStorage.setItem(READ_KEY, JSON.stringify(all));
    } catch {
      // Ignore
    }
  };

  const handleSearchClick = () => {
    triggerHaptic("light");
    if (onOpenSearch) {
      onOpenSearch();
    } else {
      void navigate({ to: "/explore" });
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

  const matureEnabled =
    mounted && !isKids && profileSettings.settings?.matureContent && gate.hasPin;

  const categories = [
    { label: "Home", href: "/" },
    { label: "Movies", href: "/movies" },
    { label: "Series", href: "/series" },
    ...(!isKids ? [{ label: "Sports", href: "/sports" }] : []),
    { label: "Kids", href: "/kids" },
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
        className={`stream-header z-30 w-full pt-[max(0.5rem,env(safe-area-inset-top))] transition-all duration-300 md:sticky md:top-0 ${
          scrolled ? "scrolled" : ""
        }`}
      >
        {/* Mobile: greeting */}
        <div className="flex items-center gap-3 px-5 pb-3 pt-2 md:hidden">
          {activeProfile && (
            <ProfileAvatar profile={activeProfile} className="size-12 rounded-full text-lg" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-lg font-bold leading-tight text-foreground">
              {isKids
                ? "Hi, superstar"
                : profileSettings.settings?.displayName
                  ? `Hi, ${profileSettings.settings.displayName}`
                  : "Hi there"}
            </p>
            <p className="truncate text-sm text-muted-foreground">
              {isKids ? "Let's watch something fun" : "Let's watch a movie"}
            </p>
          </div>
          <div className="flex items-center">
            {searchButton}
            {bellButton}
          </div>
        </div>

        {/* Desktop: logo, primary navigation, search */}
        <div className="hidden items-center justify-between gap-6 px-6 pb-2 md:flex lg:px-8">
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
              <span>Search titles, actors, genres…</span>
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
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-5 pb-2 md:hidden [scrollbar-width:none]">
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

      {/* Interactive Notifications Sheet */}
      {notifOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-end bg-black/50 backdrop-blur-sm animate-in fade-in">
          <div
            className="flex h-full w-full max-w-sm flex-col justify-between overflow-y-auto border-l border-border bg-surface p-5 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-label="Notifications"
          >
            <div>
              <div className="flex items-center justify-between border-b border-border pb-4">
                <div className="flex items-center gap-2">
                  <Bell className="size-4 text-primary" />
                  <h2 className="font-display text-base font-bold text-foreground">
                    Notifications
                  </h2>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">
                      {unreadCount} new
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  className="rounded-full p-1.5 text-foreground/40 hover:bg-foreground/10 hover:text-foreground"
                  aria-label="Close"
                >
                  <X className="size-4" />
                </button>
              </div>

              {unreadCount > 0 && (
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
                  >
                    <Check className="size-3" /> Mark all as read
                  </button>
                </div>
              )}

              <div className="mt-4 space-y-3">
                {NOTIFICATIONS.map((notif) => {
                  const Icon = notif.icon;
                  const read = readIds.includes(notif.id);
                  return (
                    <div
                      key={notif.id}
                      className={`rounded-2xl p-3.5 transition-all ${
                        read
                          ? "bg-foreground/[0.03] text-foreground/50"
                          : "bg-primary/[0.07] text-foreground"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl ${
                            read
                              ? "bg-foreground/5 text-foreground/40"
                              : "bg-primary/15 text-primary"
                          }`}
                        >
                          <Icon className="size-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-xs font-bold text-foreground">{notif.title}</h3>
                            <span className="text-[10px] text-foreground/40">{notif.time}</span>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-foreground/60">
                            {notif.message}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-6 border-t border-border pt-4">
              <Link
                to="/explore"
                onClick={() => {
                  setNotifOpen(false);
                  triggerHaptic("light");
                }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-primary py-3 text-xs font-bold text-primary-foreground transition hover:opacity-90 active:scale-95"
              >
                <span>Browse What&apos;s New</span>
                <ArrowRight className="size-3.5" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
