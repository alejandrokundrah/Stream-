import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { CalendarDays, ChevronLeft, Play, Trash2 } from "lucide-react";
import { removeFromWatchlist, useWatchlist, type LibraryEntry } from "../../lib/library-supabase";
import { posterUrl } from "../../lib/tmdb-browse";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import { CinemaBell, CinemaScreen } from "./CinemaChrome";
import { CollectionDetail, CollectionsSection } from "./CinemaCollections";

/** Scalloped "blob" outline (a circle with soft lobes), used to clip the poster bubbles. */
const BLOB_PATH = (() => {
  const points: string[] = [];
  const steps = 96;
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    const radius = 0.455 + 0.03 * Math.cos(angle * 10);
    const x = 0.5 + radius * Math.cos(angle);
    const y = 0.5 + radius * Math.sin(angle);
    points.push(`${i === 0 ? "M" : "L"}${x.toFixed(4)} ${y.toFixed(4)}`);
  }
  return `${points.join(" ")} Z`;
})();

/** Width of each bubble, repeating, so the cloud has big and small ones like a mood board. */
/** Hidden SVG that defines the `url(#cinema-blob)` clip path. Render once on a page that uses it. */
export function BlobDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="cinema-blob" clipPathUnits="objectBoundingBox">
          <path d={BLOB_PATH} />
        </clipPath>
      </defs>
    </svg>
  );
}

export const BUBBLE_WIDTHS = [
  "w-[31vw] max-w-[150px]",
  "w-[31vw] max-w-[150px]",
  "w-[31vw] max-w-[150px]",
  "w-[24vw] max-w-[118px]",
  "w-[24vw] max-w-[118px]",
  "w-[27vw] max-w-[130px]",
  "w-[27vw] max-w-[130px]",
  "w-[27vw] max-w-[130px]",
];

export function CinemaCollection() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { items, status, refresh } = useWatchlist();
  const [editing, setEditing] = useState(false);
  const [openCollection, setOpenCollection] = useState<string | null>(null);

  const handleRemove = async (item: LibraryEntry) => {
    triggerHaptic("light");
    try {
      const removed = await removeFromWatchlist(item);
      if (!removed) await refresh();
    } catch (error) {
      console.error("Could not remove item from watchlist:", error);
      await refresh();
    }
  };

  if (openCollection) {
    return (
      <CinemaScreen>
        <CollectionDetail id={openCollection} onBack={() => setOpenCollection(null)} />
      </CinemaScreen>
    );
  }

  return (
    <CinemaScreen>
      <BlobDefs />

      <header className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center px-5 pb-4 pt-2">
        <button
          type="button"
          aria-label={t("Go back")}
          onClick={() => {
            triggerHaptic("light");
            if (window.history.length > 1) window.history.back();
            else void navigate({ to: "/" });
          }}
          className="flex size-[52px] items-center justify-center rounded-full ring-1 ring-white/25 transition active:scale-90"
        >
          <ChevronLeft className="size-6" strokeWidth={2} />
        </button>
        <h1 className="text-center text-[19px] font-medium tracking-tight">{t("Collection")}</h1>
        <div className="flex justify-end">
          <CinemaBell />
        </div>
      </header>

      <CollectionsSection onOpen={setOpenCollection} />

      {status === "loading" && (
        <div className="flex flex-wrap justify-center gap-4 px-5">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              style={{ clipPath: "url(#cinema-blob)" }}
              className="aspect-square w-[28vw] max-w-[140px] animate-pulse bg-white/[0.07]"
            />
          ))}
        </div>
      )}

      {status === "signed-out" && (
        <EmptyState
          title={t("Sign in to sync your watchlist")}
          text={t("Save your favorite movies and series across all your devices.")}
          action={{ to: "/account", label: t("Sign In") }}
        />
      )}

      {status === "error" && (
        <EmptyState
          title={t("Your list is unavailable")}
          text={t("Please try again in a moment.")}
        />
      )}

      {status === "ready" && items.length === 0 && (
        <EmptyState
          title={t("Your list is empty")}
          text={t(
            "Explore trending movies and series, and tap the bookmark icon to save them for later.",
          )}
          action={{ to: "/", label: t("Explore Catalog") }}
        />
      )}

      {status === "ready" && items.length > 0 && (
        <section className="px-3">
          <div className="flex items-end justify-between gap-3 px-3 pb-6">
            <h2 className="text-[30px] leading-[1.1] tracking-tight">
              <span className="font-extrabold">{t("Your")}</span>{" "}
              <span className="font-light text-white/85">{t("Saved")}</span>
              <br />
              <span className="font-extrabold">{t("Titles")}</span>
            </h2>
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                setEditing((value) => !value);
              }}
              className={`mb-1 rounded-full px-5 py-2.5 text-[15px] font-semibold transition active:scale-95 ${
                editing ? "bg-white text-black" : "ring-1 ring-white/25"
              }`}
            >
              {editing ? t("Done") : t("Edit")}
            </button>
          </div>

          <div className="flex flex-wrap items-start justify-center gap-x-3 gap-y-6">
            {items.map((item, index) => {
              const image = posterUrl(item.posterPath);
              return (
                <div
                  key={`${item.mediaType}-${item.mediaId}`}
                  className={`relative flex flex-col items-center ${BUBBLE_WIDTHS[index % BUBBLE_WIDTHS.length]}`}
                >
                  <Link
                    to="/title/$id/$type"
                    params={{ id: item.mediaId, type: item.mediaType }}
                    aria-label={item.title}
                    onClick={(event) => {
                      if (editing) {
                        event.preventDefault();
                        void handleRemove(item);
                      } else triggerHaptic("light");
                    }}
                    className="relative block w-full transition active:scale-95"
                  >
                    <span
                      style={{ clipPath: "url(#cinema-blob)" }}
                      className="block aspect-square w-full bg-white/[0.09]"
                    >
                      {image ? (
                        <img
                          src={image}
                          alt=""
                          loading="lazy"
                          className="size-full scale-110 object-cover object-top"
                        />
                      ) : (
                        <span className="flex size-full items-center justify-center p-4 text-center text-xs font-semibold text-white/70">
                          {item.title}
                        </span>
                      )}
                    </span>
                    {editing ? (
                      <span className="absolute left-1/2 top-1/2 flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/70 text-white backdrop-blur-md">
                        <Trash2 className="size-5" />
                      </span>
                    ) : (
                      index === 0 && (
                        <span className="absolute bottom-[8%] left-1/2 flex size-9 -translate-x-1/2 items-center justify-center rounded-full bg-white text-black shadow-lg">
                          <Play className="size-4 translate-x-px fill-current" />
                        </span>
                      )
                    )}
                  </Link>
                  <p className="mt-2 w-full truncate text-center text-[14px] font-medium">
                    {item.title}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="flex justify-center pt-8">
            <Link
              to="/calendar"
              onClick={() => triggerHaptic("light")}
              className="inline-flex h-12 items-center gap-2 rounded-full ring-1 ring-white/25 px-6 text-[15px] font-semibold transition active:scale-95"
            >
              <CalendarDays className="size-4" />
              {t("Watch calendar")}
            </Link>
          </div>
        </section>
      )}
    </CinemaScreen>
  );
}

function EmptyState({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action?: { to: "/" | "/account"; label: string };
}) {
  return (
    <div className="mx-5 rounded-[32px] bg-[#121212] px-6 py-12 text-center">
      <h2 className="text-[22px] font-bold">{title}</h2>
      <p className="mx-auto mt-2 max-w-xs text-[15px] leading-relaxed text-white/55">{text}</p>
      {action && (
        <Link
          to={action.to}
          onClick={() => triggerHaptic("light")}
          className="mt-6 inline-flex h-12 items-center rounded-full bg-white px-7 text-[16px] font-bold text-black transition active:scale-95"
        >
          {action.label}
        </Link>
      )}
    </div>
  );
}
