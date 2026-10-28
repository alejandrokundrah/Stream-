import { Link } from "@tanstack/react-router";
import { Bell, CheckCheck, X } from "lucide-react";
import { triggerHaptic } from "../lib/haptics";
import { useTranslation } from "../lib/i18n";
import type { SmartNotification } from "../lib/smart-notifications";

/**
 * Notifications list: a thumbnail on the left, then what happened, the title and the date.
 * Full-screen sheet on touch devices, side panel on desktop.
 */
export function NotificationsSheet({
  items,
  readIds,
  loading,
  unreadCount,
  onClose,
  onMarkRead,
  onMarkAllRead,
}: {
  items: SmartNotification[];
  readIds: string[];
  loading: boolean;
  unreadCount: number;
  onClose: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="app-canvas flex h-full w-full flex-col shadow-2xl animate-in slide-in-from-right duration-200 desk:max-w-md desk:rounded-l-3xl"
        role="dialog"
        aria-modal="true"
        aria-label={t("Notifications")}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="pt-[env(safe-area-inset-top)]">
          <div className="grid h-20 grid-cols-[3rem_1fr_3rem] items-center px-4">
            <span aria-hidden="true" />
            <h2 className="text-center font-display text-2xl font-bold tracking-tight">
              {t("Notifications")}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("Close notifications")}
              className="flex size-12 items-center justify-center rounded-full bg-foreground/10 transition hover:bg-foreground/15 active:scale-90"
            >
              <X className="size-6" strokeWidth={1.8} />
            </button>
          </div>
          {unreadCount > 0 && (
            <div className="flex items-center justify-between px-5 pb-2">
              <p className="text-sm font-semibold text-primary">
                {t("{count} new", { count: unreadCount })}
              </p>
              <button
                type="button"
                onClick={onMarkAllRead}
                className="flex items-center gap-1.5 text-sm font-semibold text-primary transition active:scale-95"
              >
                <CheckCheck className="size-4" strokeWidth={2} />
                {t("Mark all as read")}
              </button>
            </div>
          )}
        </header>

        <div className="flex-1 overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-2">
          {loading && (
            <ul className="space-y-4" aria-hidden="true">
              {Array.from({ length: 6 }).map((_, index) => (
                <li key={index} className="flex gap-4">
                  <div className="skeleton aspect-video w-[38%] shrink-0 rounded-lg" />
                  <div className="flex-1 space-y-2.5 py-2">
                    <div className="skeleton h-4 w-3/4 rounded" />
                    <div className="skeleton h-3 w-1/2 rounded" />
                    <div className="skeleton h-3 w-1/4 rounded" />
                  </div>
                </li>
              ))}
            </ul>
          )}

          {!loading && items.length === 0 && (
            <div className="flex flex-col items-center px-6 pt-20 text-center">
              <div className="flex size-20 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground/60">
                <Bell className="size-9" strokeWidth={1.5} />
              </div>
              <h3 className="mt-5 font-display text-xl font-bold">{t("You’re all caught up")}</h3>
              <p className="mt-2 max-w-xs text-sm text-muted-foreground">
                {t(
                  "New arrivals, upcoming titles and new seasons of shows you watch will show up here.",
                )}
              </p>
            </div>
          )}

          {!loading && items.length > 0 && (
            <ul className="space-y-4">
              {items.map((item) => {
                const read = readIds.includes(item.id);
                return (
                  <li key={item.id}>
                    <Link
                      to="/title/$id/$type"
                      params={{ id: String(item.mediaId), type: item.mediaType }}
                      onClick={() => {
                        triggerHaptic("selection");
                        onMarkRead(item.id);
                        onClose();
                      }}
                      className="flex gap-4 rounded-lg transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <div className="aspect-video w-[38%] shrink-0 overflow-hidden rounded-lg bg-foreground/10">
                        {item.image && (
                          <img
                            src={item.image}
                            alt=""
                            loading="lazy"
                            draggable={false}
                            className="size-full object-cover"
                          />
                        )}
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
                        <p className="flex items-start gap-2 text-[17px] font-bold leading-snug">
                          <span className="min-w-0">{item.heading}</span>
                          {!read && (
                            <span className="mt-2 size-2 shrink-0 rounded-full bg-primary">
                              <span className="sr-only">{t("Unread")}</span>
                            </span>
                          )}
                        </p>
                        <p className="line-clamp-2 text-[15px] leading-snug text-foreground/90">
                          {item.body}
                        </p>
                        <p className="text-sm text-muted-foreground">{item.dateLabel}</p>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
