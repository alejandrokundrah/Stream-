import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Bell, ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";
import { triggerHaptic } from "../../lib/haptics";
import { useProfileSettings } from "../../lib/settings-supabase";
import { useProfiles } from "../../lib/profiles-supabase";
import { useNotifications } from "../../lib/use-notifications";
import { useTranslation } from "../../lib/i18n";
import { CinemaNotificationsSheet } from "./CinemaNotificationsSheet";
import { MobileHeader } from "../MobileHeader";

/**
 * Pieces shared by the Cinema skin screens. The skin always draws on black, whatever the app theme
 * is, so it uses explicit colours instead of the theme tokens.
 */

/** Full-screen black canvas that leaves room for the bottom bar and the phone's top inset. */
export function CinemaScreen({ children }: { children: ReactNode }) {
  return (
    <div className="cinema-settings min-h-screen bg-black pb-36 pt-[max(0.75rem,env(safe-area-inset-top))] text-white fade-up desk:pb-14 desk:pt-0">
      {/* Laptops and TVs: the usual top bar, since there is no bottom bar there. */}
      <div className="hidden desk:block">
        <MobileHeader />
      </div>
      <div className="mx-auto max-w-xl desk:max-w-[96rem] desk:px-5 desk:pt-6">{children}</div>
    </div>
  );
}

/** Bell with the red unread count, opening the same notifications sheet as the classic header. */
export function CinemaBell() {
  const { t } = useTranslation();
  const { activeProfile, isKids } = useProfiles();
  const profileSettings = useProfileSettings(activeProfile?.id);
  const [open, setOpen] = useState(false);

  const { items, readIds, unreadCount, isLoading, markRead, markAllRead } = useNotifications({
    profileId: activeProfile?.id,
    settings: profileSettings.settings,
    kidsOnly: isKids,
  });

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-label={t("Notifications")}
        onClick={() => {
          triggerHaptic("light");
          setOpen(true);
        }}
        className="relative flex size-11 shrink-0 items-center justify-center rounded-full text-white transition active:scale-90 desk:hidden"
      >
        <Bell className="size-[30px]" strokeWidth={1.9} />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute right-0 top-0 flex size-[22px] items-center justify-center rounded-full bg-[#e5192d] text-[12px] font-bold leading-none text-white"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
        {unreadCount > 0 && (
          <span className="sr-only">
            {t("{count} unread notifications", { count: unreadCount })}
          </span>
        )}
      </button>

      {open && (
        <CinemaNotificationsSheet
          items={items}
          readIds={readIds}
          loading={isLoading}
          unreadCount={unreadCount}
          onClose={() => {
            triggerHaptic("light");
            setOpen(false);
          }}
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

/** Section title row: "Continue Watching ........ See All >". */
export function CinemaSectionHeading({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-5">
      <h2
        title={title}
        className="min-w-0 truncate text-[26px] leading-tight tracking-tight text-white desk:text-[28px]"
      >
        <span className="font-extrabold">{title.split(" ")[0]}</span>
        {title.includes(" ") && (
          <span className="font-light text-white/85"> {title.split(" ").slice(1).join(" ")}</span>
        )}
      </h2>
      {action && <div className="shrink-0 whitespace-nowrap">{action}</div>}
    </div>
  );
}

/**
 * Horizontal shelf of posters. Swipes on touch screens; on laptops and TVs it shows round
 * previous/next buttons while the pointer or focus is on the shelf, since a mouse has no swipe.
 */
export function CinemaRail({
  className = "",
  children,
}: {
  /** Layout of the items (gap, snapping). */
  className?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const scroll = (direction: number) => {
    const node = ref.current;
    if (!node) return;
    triggerHaptic("selection");
    node.scrollBy({ left: node.clientWidth * 0.8 * direction, behavior: "smooth" });
  };
  const arrow =
    "absolute top-1/2 z-20 hidden size-14 -translate-y-1/2 items-center justify-center rounded-full bg-black/75 text-white opacity-0 backdrop-blur-md transition hover:bg-black focus-visible:opacity-100 group-hover/rail:opacity-100 group-focus-within/rail:opacity-100 desk:flex";
  return (
    <div className="group/rail relative mt-4">
      <div
        ref={ref}
        className={`touch-rail no-scrollbar flex overflow-x-auto px-5 [scrollbar-width:none] ${className}`}
      >
        {children}
      </div>
      <button
        type="button"
        onClick={() => scroll(-1)}
        aria-label={t("Scroll left")}
        className={`${arrow} left-3`}
      >
        <ChevronLeft className="size-7" strokeWidth={2.2} />
      </button>
      <button
        type="button"
        onClick={() => scroll(1)}
        aria-label={t("Scroll right")}
        className={`${arrow} right-3`}
      >
        <ChevronRight className="size-7" strokeWidth={2.2} />
      </button>
    </div>
  );
}

/** "See All >" link that sits at the right of a section heading. */
export function CinemaSeeAll({
  to,
  rail,
}: {
  to: "/profile" | "/explore" | "/movies" | "/series" | "/kids" | "/top-searches";
  /** Opens that Home rail's own list (Netflix, Disney…) on the Explore route. */
  rail?: string;
}) {
  const { t } = useTranslation();
  return (
    <Link
      to={rail ? "/explore" : to}
      {...(rail ? { search: { rail } } : {})}
      onClick={() => triggerHaptic("light")}
      className="flex items-center gap-1 whitespace-nowrap rounded-full px-5 py-2.5 text-[15px] font-semibold text-white ring-1 ring-white/25 transition active:scale-95"
    >
      {t("See All")}
    </Link>
  );
}

/** Round back button for screens that are opened from another one (not a bottom-bar tab). */
export function CinemaBackButton() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <button
      type="button"
      aria-label={t("Go back")}
      onClick={() => {
        triggerHaptic("light");
        if (window.history.length > 1) window.history.back();
        else void navigate({ to: "/" });
      }}
      className="flex size-[52px] items-center justify-center rounded-full bg-white/[0.09] transition active:scale-90"
    >
      <ChevronLeft className="size-7" strokeWidth={2.2} />
    </button>
  );
}

/** Sticky phone app bar for inner screens: round back button and a large centred title. */
export function CinemaAppBar({
  title,
  onBack,
  backLabel,
}: {
  title: string;
  /** Overrides "go back in history" (used when the screen has its own way back). */
  onBack?: () => void;
  backLabel?: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-20 bg-black/90 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-xl desk:hidden">
      <div className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center px-5 pb-4 pt-2">
        <button
          type="button"
          aria-label={backLabel ?? t("Go back")}
          onClick={() => {
            if (onBack) return onBack();
            triggerHaptic("light");
            if (window.history.length > 1) window.history.back();
            else void navigate({ to: "/" });
          }}
          className="flex size-[52px] items-center justify-center rounded-full ring-1 ring-white/25 transition active:scale-90"
        >
          <ChevronLeft className="size-6" strokeWidth={2} />
        </button>
        <h1 className="truncate text-center text-[19px] font-medium tracking-tight">{title}</h1>
        <span aria-hidden="true" />
      </div>
    </header>
  );
}

/** Genre / category pill: white when chosen, soft grey otherwise. */
export function CinemaChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => {
        triggerHaptic("selection");
        onClick();
      }}
      className={`shrink-0 rounded-full px-5 py-2.5 text-[17px] font-semibold transition active:scale-95 ${
        active ? "bg-white text-black" : "bg-white/[0.09] text-white/75"
      }`}
    >
      {children}
    </button>
  );
}

/** Rounded dark card for empty, error and "nothing here yet" states. */
export function CinemaMessage({
  title,
  text,
  icon: Icon,
}: {
  title: string;
  text?: string | undefined;
  icon?: LucideIcon | undefined;
}) {
  return (
    <div className="mx-5 rounded-[32px] bg-[#121212] px-6 py-12 text-center">
      {Icon && (
        <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-full bg-white/10">
          <Icon className="size-8" strokeWidth={1.6} />
        </div>
      )}
      <h2 className="text-[22px] font-bold">{title}</h2>
      {text && (
        <p className="mx-auto mt-2 max-w-xs text-[15px] leading-relaxed text-white/55">{text}</p>
      )}
    </div>
  );
}
