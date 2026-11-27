import {
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  EllipsisVertical,
  Play,
  Share2,
  User,
} from "lucide-react";
import type { ReactNode } from "react";
import {
  compactNumber,
  formatDuration,
  formatViews,
  timeAgo,
  type YtChannel,
  type YtVideo,
} from "../../lib/youtube";
import { openOnYoutube } from "../../lib/youtube-share";

import { useTranslation } from "../../lib/i18n";
import { useCinemaSkin } from "../../lib/skin";
export function ChannelAvatar({
  channel,
  name,
  className = "size-9",
}: {
  channel: YtChannel | undefined;
  name: string;
  className?: string;
}) {
  return (
    <span
      className={`${className} flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-foreground/10 text-xs font-bold text-foreground/70`}
    >
      {channel?.avatar ? (
        <img
          src={channel.avatar}
          alt=""
          loading="lazy"
          draggable={false}
          className="size-full object-cover"
        />
      ) : (
        name.slice(0, 1).toUpperCase() || <User className="size-4" />
      )}
    </span>
  );
}

function Thumbnail({
  video,
  rounded,
  className = "",
}: {
  video: YtVideo;
  rounded: string;
  className?: string;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  return (
    <div
      className={`relative aspect-video overflow-hidden bg-foreground/10 ${
        cinema
          ? rounded
              .replace("rounded-[1.75rem]", "rounded-[28px]")
              .replace("rounded-2xl", "rounded-[22px]")
          : rounded
      } ${className}`}
    >
      {video.thumbnail && (
        <img
          src={video.thumbnail}
          alt=""
          loading="lazy"
          draggable={false}
          className="size-full object-cover"
        />
      )}
      {video.live ? (
        <span
          className={`absolute left-3 top-3 rounded-full px-3.5 py-1 text-sm font-semibold shadow ${
            cinema ? "bg-white text-black" : "bg-primary text-primary-foreground"
          }`}
        >
          {t("Live")}
        </span>
      ) : (
        video.durationSeconds > 0 && (
          <span className="absolute bottom-2 left-2 rounded-md bg-black/75 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white">
            {formatDuration(video.durationSeconds)}
          </span>
        )
      )}
    </div>
  );
}

/** The red play tab that sits in the thumbnail's bottom-right corner. */
function PlayNotch({ size = "size-9" }: { size?: string }) {
  const cinema = useCinemaSkin();
  if (cinema)
    return (
      <span
        aria-hidden="true"
        className={`absolute bottom-2.5 right-2.5 flex ${size} items-center justify-center rounded-full bg-white text-black shadow-lg shadow-black/50`}
      >
        <Play className="size-3.5 fill-current" />
      </span>
    );
  return (
    <span
      aria-hidden="true"
      className={`absolute bottom-0 right-0 flex ${size} items-center justify-center rounded-full border-[5px] border-background bg-background text-primary`}
    >
      <Play className="size-3.5 fill-current" />
    </span>
  );
}

function MenuButton({ video, onMenu }: { video: YtVideo; onMenu: (video: YtVideo) => void }) {
  return (
    <button
      type="button"
      onClick={() => onMenu(video)}
      aria-label={`More options for ${video.title}`}
      className="-mr-2 flex size-9 shrink-0 items-center justify-center rounded-full text-foreground/70 transition hover:bg-foreground/[0.06] active:scale-90"
    >
      <EllipsisVertical className="size-5" />
    </button>
  );
}

const meta = (video: YtVideo) =>
  [video.channelTitle, formatViews(video.views), timeAgo(video.publishedAt)]
    .filter(Boolean)
    .join(" · ");

/** Big feed card for the Home tab. */
export function VideoCard({
  video,
  channel,
  onOpen,
  onMenu,
}: {
  video: YtVideo;
  channel: YtChannel | undefined;
  onOpen: (video: YtVideo) => void;
  onMenu: (video: YtVideo) => void;
}) {
  return (
    <article>
      <button
        type="button"
        onClick={() => onOpen(video)}
        aria-label={`Play ${video.title}`}
        className="relative block w-full text-left transition active:scale-[0.99]"
      >
        <Thumbnail video={video} rounded="rounded-[1.75rem]" />
        <PlayNotch size="size-11" />
      </button>
      <div className="mt-3 flex items-start gap-3 px-1">
        <ChannelAvatar channel={channel} name={video.channelTitle} />
        <button type="button" onClick={() => onOpen(video)} className="min-w-0 flex-1 text-left">
          <h3 className="line-clamp-2 text-[17px] font-semibold leading-snug">{video.title}</h3>
          <p className="mt-1 line-clamp-2 text-[13px] text-muted-foreground">{meta(video)}</p>
        </button>
        <MenuButton video={video} onMenu={onMenu} />
      </div>
    </article>
  );
}

/** Compact row used by Explore, Library and the related list. */
export function VideoRow({
  video,
  onOpen,
  onMenu,
  detail,
}: {
  video: YtVideo;
  onOpen: (video: YtVideo) => void;
  onMenu?: ((video: YtVideo) => void) | undefined;
  /** Replaces the "8 M views · 26 Sep" line, e.g. with the channel name. */
  detail?: ReactNode;
}) {
  return (
    <article className="flex items-start gap-3 desk:flex-col desk:gap-0">
      <button
        type="button"
        onClick={() => onOpen(video)}
        aria-label={`Play ${video.title}`}
        className="relative block w-[42%] shrink-0 text-left transition active:scale-[0.98] desk:w-full"
      >
        <Thumbnail video={video} rounded="rounded-2xl" />
        <PlayNotch size="size-7" />
      </button>
      <button
        type="button"
        onClick={() => onOpen(video)}
        className="min-w-0 flex-1 pt-0.5 text-left desk:mt-3 desk:w-full desk:px-1"
      >
        <h3 className="line-clamp-3 text-[15px] font-semibold leading-snug">{video.title}</h3>
        <p className="mt-1.5 line-clamp-2 text-[13px] text-muted-foreground">
          {detail ??
            [
              video.views === undefined ? "" : `${compactNumber(video.views)} views`,
              new Date(video.publishedAt).toLocaleDateString(undefined, {
                day: "numeric",
                month: "short",
              }),
            ]
              .filter(Boolean)
              .join(" · ")}
        </p>
      </button>
      {onMenu && <MenuButton video={video} onMenu={onMenu} />}
    </article>
  );
}

export function VideoSkeleton({ rows = false, count = 4 }: { rows?: boolean; count?: number }) {
  return (
    <div
      className={`${rows ? "space-y-5" : "space-y-8"} desk:grid desk:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] desk:gap-x-5 desk:gap-y-9 desk:space-y-0`}
      aria-hidden="true"
    >
      {Array.from({ length: count }).map((_, index) =>
        rows ? (
          <div key={index} className="flex gap-3 desk:flex-col">
            <div className="skeleton aspect-video w-[42%] shrink-0 rounded-2xl desk:w-full" />
            <div className="flex-1 space-y-2 pt-1">
              <div className="skeleton h-4 w-full rounded" />
              <div className="skeleton h-4 w-3/4 rounded" />
              <div className="skeleton h-3 w-1/2 rounded" />
            </div>
          </div>
        ) : (
          <div key={index}>
            <div className="skeleton aspect-video w-full rounded-[1.75rem]" />
            <div className="mt-3 flex gap-3 px-1">
              <div className="skeleton size-9 rounded-full" />
              <div className="flex-1 space-y-2">
                <div className="skeleton h-4 w-5/6 rounded" />
                <div className="skeleton h-3 w-1/2 rounded" />
              </div>
            </div>
          </div>
        ),
      )}
    </div>
  );
}

/** Bottom sheet opened from a video's three-dot button. */
export function VideoActionSheet({
  video,
  saved,
  onClose,
  onToggleSaved,
  onShare,
  onOpenChannel,
}: {
  video: YtVideo | null;
  saved: boolean;
  onClose: () => void;
  onToggleSaved: (video: YtVideo) => void;
  onShare: (video: YtVideo) => void;
  onOpenChannel: (video: YtVideo) => void;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  if (!video) return null;
  const rowClass = `flex h-14 w-full items-center gap-4 px-4 text-left text-[16px] font-medium transition active:scale-[0.99] ${
    cinema
      ? "rounded-full bg-white/[0.07] text-white active:bg-white/[0.12]"
      : "rounded-2xl hover:bg-foreground/[0.06]"
  }`;
  return (
    <div
      className="fixed inset-0 z-[80] flex items-end bg-black/60 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("Video options")}
        onClick={(event) => event.stopPropagation()}
        className={`mx-auto w-full max-w-xl px-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 animate-in slide-in-from-bottom duration-200 ${
          cinema
            ? "force-dark space-y-2 rounded-t-[34px] bg-[#121212] text-white"
            : "app-canvas rounded-t-[2rem] border-t border-border"
        }`}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-foreground/20" />
        <p
          className={`line-clamp-2 px-4 pb-2 text-muted-foreground ${cinema ? "text-[15px] font-semibold text-white/60" : "text-sm"}`}
        >
          {video.title}
        </p>
        <button
          type="button"
          className={rowClass}
          onClick={() => {
            onToggleSaved(video);
            onClose();
          }}
        >
          {saved ? (
            <BookmarkCheck className={`size-6 ${cinema ? "text-white" : "text-primary"}`} />
          ) : (
            <Bookmark className="size-6" />
          )}
          {saved ? "Remove from Saved" : "Save for later"}
        </button>
        <button
          type="button"
          className={rowClass}
          onClick={() => {
            onShare(video);
            onClose();
          }}
        >
          <Share2 className="size-6" />
          {t("Share")}
        </button>
        <button
          type="button"
          className={rowClass}
          onClick={() => {
            onOpenChannel(video);
            onClose();
          }}
        >
          <User className="size-6" />
          More from {video.channelTitle}
        </button>
        <button
          type="button"
          className={rowClass}
          onClick={() => {
            openOnYoutube(video);
            onClose();
          }}
        >
          <ExternalLink className="size-6" />
          {t("Open on YouTube")}
        </button>
      </div>
    </div>
  );
}
