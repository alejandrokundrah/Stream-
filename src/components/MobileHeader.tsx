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
import { useAdultPinGate, useSettings } from "../lib/library";
import { useProfileSettings } from "../lib/settings";
import { useProfiles } from "../lib/profiles";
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
  read: boolean;
};

const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: "notif-1",
    title: "STREAM+ 2.0 Live",
    message: "Experience our redesigned 4K HDR cinema player & custom audio.",
    time: "Just now",
    icon: Sparkles,
    read: false,
  },
  {
    id: "notif-2",
    title: "Trending Movies Updated",
    message: "New blockbuster releases and award-winning series added today.",
    time: "2h ago",
    icon: Flame,
    read: false,
  },
  {
    id: "notif-3",
    title: "Local Sync Active",
    message: "Your watchlist and playback positions are synced locally.",
    time: "1d ago",
    icon: Film,
    read: true,
  },
];

export function MobileHeader({ onOpenSearch }: MobileHeaderProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const pathname = location.pathname;
  const settings = useSettings();
  const { isKids, setKidsMode, activeProfile } = useProfiles();
  const profileSettings = useProfileSettings(activeProfile?.id);
  const gate = useAdultPinGate();

  const [mounted, setMounted] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>(() => {
    if (typeof window === "undefined") return INITIAL_NOTIFICATIONS;
    try {
      const saved = localStorage.getItem("streamplus:notifications");
      return saved ? JSON.parse(saved) : INITIAL_NOTIFICATIONS;
    } catch {
      return INITIAL_NOTIFICATIONS;
    }
  });

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const markAllRead = () => {
    triggerHaptic("medium");
    const updated = notifications.map((n) => ({ ...n, read: true }));
    setNotifications(updated);
    try {
      localStorage.setItem("streamplus:notifications", JSON.stringify(updated));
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

  const matureEnabled = mounted && !isKids && profileSettings.settings?.matureContent && gate.hasPin;

  const categories = [
    { label: "Home", href: "/" },
    { label: "Movies", href: "/movies" },
    { label: "Series", href: "/series" },
    ...(!isKids ? [{ label: "Sports", href: "/sports" }] : []),
    { label: "Kids", href: "/kids" },
    ...(matureEnabled ? [{ label: "18+", href: "/mature" }] : []),
  ];

  return (
    <>
      <header
        className={`stream-header z-30 w-full pt-[max(0.5rem,env(safe-area-inset-top))] transition-all duration-300 ${
          scrolled ? "scrolled" : ""
        }`}
      >
        <div className="flex items-center justify-between gap-6 px-4 pb-2 sm:px-6 lg:px-8">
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

          <nav className="hidden items-center gap-6 md:flex" aria-label="Primary navigation">
            {categories.map((cat) => {
              const isSelected =
                cat.href === "/" ? pathname === "/" : pathname.startsWith(cat.href);
              return (
                <Link
                  key={`desktop-${cat.label}`}
                  to={cat.href}
                  onClick={() => triggerHaptic("selection")}
                  className={`relative py-2 text-sm font-semibold transition-colors ${
                    isSelected ? "text-white" : "text-white/50 hover:text-white"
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
              className="hidden items-center gap-2.5 rounded-full bg-white/[0.06] py-1.5 pl-3.5 pr-2.5 text-xs text-white/40 transition-all hover:bg-white/[0.12] hover:text-white/80 sm:flex"
            >
              <Search className="size-3.5" />
              <span>Search titles, actors, genres…</span>
              <kbd className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-white/40">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              aria-label="Search"
              onClick={handleSearchClick}
              className="flex size-9 items-center justify-center rounded-full bg-white/[0.06] text-white/70 transition hover:bg-white/[0.12] hover:text-white active:scale-90 sm:hidden"
            >
              <Search className="size-4" />
            </button>

            <button
              type="button"
              onClick={handleModeToggle}
              className={`group flex items-center gap-2 rounded-full p-1 pr-3 text-xs font-bold transition-all active:scale-95 ${
                isKids
                  ? "bg-amber-400/15 text-amber-300 hover:bg-amber-400/25"
                  : "bg-white/[0.06] text-white hover:bg-white/[0.12]"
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
                        : "bg-primary/20 text-primary"
                    }`}
                  >
                    {isKids ? <Baby className="size-3.5" /> : <ShieldCheck className="size-3.5" />}
                  </AvatarFallback>
                </Avatar>
                <span
                  className={`absolute bottom-0 right-0 size-2 rounded-full ring-2 ring-[#06070a] ${
                    isKids ? "bg-amber-400" : "bg-emerald-500"
                  }`}
                />
              </div>
              <span className="max-w-20 truncate text-[11px] font-bold tracking-tight sm:max-w-none">
                {isKids ? "Kids" : "Normal"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                setNotifOpen(true);
              }}
              className="relative flex size-9 items-center justify-center rounded-full bg-white/[0.06] text-white/70 transition hover:bg-white/[0.12] hover:text-white active:scale-90"
              aria-label="Notifications"
            >
              <Bell className="size-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 flex size-2.5 items-center justify-center rounded-full bg-primary ring-2 ring-[#06070a]">
                  <span className="sr-only">{unreadCount} unread notifications</span>
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Mobile Horizontal Category Rail */}
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-4 pb-2 md:hidden [scrollbar-width:none]">
          {categories.map((cat) => {
            const isSelected = cat.href === "/" ? pathname === "/" : pathname.startsWith(cat.href);
            return (
              <Link
                key={cat.label}
                to={cat.href}
                onClick={() => triggerHaptic("selection")}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all active:scale-95 ${
                  isSelected
                    ? "bg-white text-black"
                    : "bg-white/[0.06] text-white/60 hover:bg-white/[0.12] hover:text-white"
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
        <div className="fixed inset-0 z-50 flex items-start justify-end bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div
            className="h-full w-full max-w-sm border-l border-white/[0.06] bg-[#0a0b10] p-5 shadow-2xl flex flex-col justify-between overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-label="Notifications"
          >
            <div>
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-4">
                <div className="flex items-center gap-2">
                  <Bell className="size-4 text-primary" />
                  <h2 className="font-display text-base font-bold text-white">
                    Notifications
                  </h2>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-primary/20 px-2 py-0.5 text-[10px] font-bold text-primary">
                      {unreadCount} new
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  className="rounded-full p-1.5 text-white/40 hover:bg-white/10 hover:text-white"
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
                {notifications.map((notif) => {
                  const Icon = notif.icon;
                  return (
                    <div
                      key={notif.id}
                      className={`rounded-xl p-3.5 transition-all ${
                        notif.read
                          ? "bg-white/[0.02] text-white/50"
                          : "bg-primary/[0.06] text-white"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg ${
                            notif.read ? "bg-white/5 text-white/40" : "bg-primary/15 text-primary"
                          }`}
                        >
                          <Icon className="size-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-xs font-bold text-white">{notif.title}</h3>
                            <span className="text-[10px] text-white/30">{notif.time}</span>
                          </div>
                          <p className="mt-1 text-xs text-white/60 leading-relaxed">
                            {notif.message}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-white/[0.06] pt-4 mt-6">
              <Link
                to="/explore"
                onClick={() => {
                  setNotifOpen(false);
                  triggerHaptic("light");
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-white/10 py-3 text-xs font-bold text-white hover:bg-white/15 active:scale-95 transition"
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
