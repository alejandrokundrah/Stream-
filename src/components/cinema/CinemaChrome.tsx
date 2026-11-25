import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Bell, ChevronRight } from "lucide-react";
import { triggerHaptic } from "../../lib/haptics";
import { useProfileSettings } from "../../lib/settings-supabase";
import { useProfiles } from "../../lib/profiles-supabase";
import { useNotifications } from "../../lib/use-notifications";
import { useTranslation } from "../../lib/i18n";
import { NotificationsSheet } from "../NotificationsSheet";

/**
 * Pieces shared by the Cinema skin screens. The skin always draws on black, whatever the app theme
 * is, so it uses explicit colours instead of the theme tokens.
 */

/** Full-screen black canvas that leaves room for the bottom bar and the phone's top inset. */
export function CinemaScreen({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-black pb-36 pt-[max(0.75rem,env(safe-area-inset-top))] text-white fade-up">
      <div className="mx-auto max-w-xl">{children}</div>
    </div>
  );
}

/** Bell with the red unread count, opening the same notifications sheet as the classic header. */
export function CinemaBell() {
  const { t } = useTranslation();
  const { activeProfile, isKids } = useProfiles();
  const profileSettings = useProfileSettings(activeProfile?.id);
  const [open, setOpen] = useState(false);

  const {
    items,
    readIds,
    unreadCount,
    isLoading,
    markRead,
    markAllRead,
  } = useNotifications({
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
        className="relative flex size-11 shrink-0 items-center justify-center rounded-full text-white transition active:scale-90"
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
          <span className="sr-only">{t("{count} unread notifications", { count: unreadCount })}</span>
        )}
      </button>

      {open && (
        <NotificationsSheet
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
export function CinemaSectionHeading({
  title,
  action,
}: {
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between px-5">
      <h2 className="text-[26px] font-semibold leading-tight tracking-tight text-white/60">
        {title}
      </h2>
      {action}
    </div>
  );
}

/** "See All >" link that sits at the right of a section heading. */
export function CinemaSeeAll({ to }: { to: "/profile" | "/explore" | "/movies" | "/series" }) {
  const { t } = useTranslation();
  return (
    <Link
      to={to}
      onClick={() => triggerHaptic("light")}
      className="flex items-center gap-1 text-[17px] font-semibold text-white transition active:opacity-60"
    >
      {t("See All")}
      <ChevronRight className="size-5" strokeWidth={2.4} />
    </Link>
  );
}
