import { Link } from "@tanstack/react-router";
import { Bell, CheckCheck, ChevronLeft } from "lucide-react";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import type { SmartNotification } from "../../lib/smart-notifications";

/**
 * Cinema skin notifications: a full-screen black sheet with the same list as the classic one
 * (thumbnail, what happened, the title, the date), each notification as a rounded dark card.
 */
export function CinemaNotificationsSheet({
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
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full flex-col bg-black text-white animate-in slide-in-from-right duration-200 desk:max-w-lg desk:rounded-l-[32px] desk:border-l desk:border-white/10"
        role="dialog"
        aria-modal="true"
        aria-label={t("Notifications")}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="mx-auto w-full max-w-xl pt-[max(0.75rem,env(safe-area-inset-top))]">
          <div className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center px-5 pb-4 pt-2">
            <button
              type="button"
              onClick={onClose}
              aria-label={t("Close notifications")}
              className="flex size-[52px] items-center justify-center rounded-full bg-white/[0.09] transition active:scale-90"
            >
              <ChevronLeft className="size-7" strokeWidth={2.2} />
            </button>
            <h2 className="text-center text-[30px] font-bold tracking-tight">
              {t("Notifications")}
            </h2>
            <span aria-hidden="true" />
          </div>

          {unreadCount > 0 && (
            <div className="flex items-center justify-between px-6 pb-3">
              <p className="flex items-center gap-2 text-[16px] font-semibold">
                <span className="size-2.5 rounded-full bg-[#e5192d]" aria-hidden="true" />
                {t("{count} new", { count: unreadCount })}
              </p>
              <button
                type="button"
                onClick={onMarkAllRead}
                className="flex items-center gap-1.5 rounded-full bg-white/[0.09] px-4 py-2 text-[14px] font-semibold transition active:scale-95"
              >
                <CheckCheck className="size-4" strokeWidth={2.2} />
                {t("Mark all as read")}
              </button>
            </div>
          )}
        </header>

        <div className="flex-1 overflow-y-auto pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-2">
          <div className="mx-auto w-full max-w-xl px-5">
            {loading && (
              <ul className="space-y-3" aria-hidden="true">
                {Array.from({ length: 5 }).map((_, index) => (
                  <li key={index} className="flex gap-4 rounded-[28px] bg-[#121212] p-3">
                    <div className="aspect-[16/10] w-[38%] shrink-0 animate-pulse rounded-[20px] bg-white/[0.07]" />
                    <div className="flex-1 space-y-2.5 py-2">
                      <div className="h-4 w-3/4 animate-pulse rounded-full bg-white/[0.07]" />
                      <div className="h-3 w-1/2 animate-pulse rounded-full bg-white/[0.07]" />
                      <div className="h-3 w-1/4 animate-pulse rounded-full bg-white/[0.07]" />
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {!loading && items.length === 0 && (
              <div className="rounded-[32px] bg-[#121212] px-6 py-12 text-center">
                <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-white/10">
                  <Bell className="size-8" strokeWidth={1.6} />
                </div>
                <h3 className="mt-4 text-[22px] font-bold">{t("You’re all caught up")}</h3>
                <p className="mx-auto mt-2 max-w-xs text-[15px] leading-relaxed text-white/55">
                  {t(
                    "New arrivals, upcoming titles and new seasons of shows you watch will show up here.",
                  )}
                </p>
              </div>
            )}

            {!loading && items.length > 0 && (
              <ul className="space-y-3">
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
                        className="flex gap-4 rounded-[28px] bg-[#121212] p-3 transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                      >
                        <div className="aspect-[16/10] w-[38%] shrink-0 overflow-hidden rounded-[20px] bg-white/[0.08]">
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
                        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 pr-1">
                          <p
                            className={`flex items-start gap-2 text-[17px] font-bold leading-snug ${
                              read ? "text-white/70" : ""
                            }`}
                          >
                            <span className="min-w-0">{item.heading}</span>
                            {!read && (
                              <span className="mt-2 size-2.5 shrink-0 rounded-full bg-[#e5192d]">
                                <span className="sr-only">{t("Unread")}</span>
                              </span>
                            )}
                          </p>
                          <p className="line-clamp-2 text-[15px] leading-snug text-white/65">
                            {item.body}
                          </p>
                          <p className="text-[13px] text-white/40">{item.dateLabel}</p>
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
    </div>
  );
}
