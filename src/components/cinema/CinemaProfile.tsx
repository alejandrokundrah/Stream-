import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Download, Play, Settings, Tv } from "lucide-react";
import {
  loadHistory,
  loadLiveFavorites,
  useWatchlist,
  type LibraryEntry,
  type LiveFavoriteEntry,
} from "../../lib/library-supabase";
import { posterUrl } from "../../lib/tmdb-browse";
import { useProfiles } from "../../lib/profiles-supabase";
import { useProfileSettings } from "../../lib/settings-supabase";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import { ProfileAvatar } from "../ProfileAvatar";
import { CinemaBell, CinemaScreen } from "./CinemaChrome";
import { DownloadsPreview } from "../DownloadsPreview";
import { useDownloadRecords } from "../../lib/downloads";
import { BlobDefs, BUBBLE_WIDTHS } from "./CinemaCollection";

type Tab = "activity" | "favorites" | "watchlist" | "downloads";

const TABS: { id: Tab; label: string }[] = [
  { id: "activity", label: "My Activity" },
  { id: "favorites", label: "Favorites" },
  { id: "watchlist", label: "Watchlist" },
  { id: "downloads", label: "Downloads" },
];

export function CinemaProfile() {
  const { t } = useTranslation();
  const { activeProfile } = useProfiles();
  const { settings } = useProfileSettings(activeProfile?.id);
  const watchlist = useWatchlist();
  const [tab, setTab] = useState<Tab>("activity");
  const [history, setHistory] = useState<LibraryEntry[]>([]);
  const [favorites, setFavorites] = useState<LiveFavoriteEntry[]>([]);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void loadHistory().then((items) => {
        if (active) setHistory(items);
      });
      void loadLiveFavorites().then((result) => {
        if (active) setFavorites(result.status === "ready" ? result.items : []);
      });
    };
    refresh();
    window.addEventListener("streamplus:library-changed", refresh);
    return () => {
      active = false;
      window.removeEventListener("streamplus:library-changed", refresh);
    };
  }, []);

  const name = settings?.display_name || activeProfile?.name || t("Guest");
  const handle = `@${name.replace(/\s+/g, "").toLowerCase()}`;
  const downloadCount = useDownloadRecords().length;
  const savedCount = watchlist.status === "ready" ? watchlist.items.length : 0;

  const stats = [
    { value: history.filter((item) => item.mediaType === "movie").length, label: "Movies Watched" },
    { value: history.filter((item) => item.mediaType === "tv").length, label: "TV Series" },
    { value: savedCount, label: "Collection" },
    { value: downloadCount, label: "Downloads" },
  ];

  return (
    <CinemaScreen>
      <BlobDefs />
      <header className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center px-5 pb-4 pt-2">
        <Link
          to="/profile"
          search={{ settings: true }}
          aria-label={t("Settings")}
          onClick={() => triggerHaptic("light")}
          className="flex size-[52px] items-center justify-center rounded-full ring-1 ring-white/25 transition active:scale-90"
        >
          <Settings className="size-6" strokeWidth={1.9} />
        </Link>
        <h1 className="text-center text-[19px] font-medium tracking-tight">{t("Profile")}</h1>
        <div className="flex justify-end">
          <CinemaBell />
        </div>
      </header>

      <div className="mt-2 flex flex-col items-center px-5">
        <Link
          to="/profiles"
          aria-label={t("Switch profile")}
          onClick={() => triggerHaptic("light")}
          className="block w-[46vw] max-w-[190px] transition active:scale-95"
        >
          <span
            style={{ clipPath: "url(#cinema-blob)" }}
            className="block aspect-square w-full overflow-hidden bg-white/[0.09]"
          >
            <ProfileAvatar profile={activeProfile} className="size-full scale-110 rounded-none text-5xl" />
          </span>
        </Link>
        <h2 className="mt-3 text-[30px] leading-tight tracking-tight">
          <span className="font-extrabold">{name}</span>
        </h2>
        <p className="text-[17px] font-light text-white/60">{handle}</p>
      </div>

      <dl className="mx-5 mt-7 grid grid-cols-4 divide-x divide-white/15">
        {stats.map((stat) => (
          <div key={stat.label} className="flex flex-col items-center px-1">
            <dt className="order-2 mt-1 text-center text-[15px] font-medium leading-tight text-white/60">
              {t(stat.label)}
            </dt>
            <dd className="order-1 text-[26px] font-bold leading-none">{stat.value}</dd>
          </div>
        ))}
      </dl>

      <div role="tablist" className="no-scrollbar mt-8 flex gap-2.5 overflow-x-auto px-5 [scrollbar-width:none]">
        {TABS.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                triggerHaptic("selection");
                setTab(item.id);
              }}
              className={`shrink-0 rounded-full px-6 py-3 text-[16px] font-semibold transition active:scale-95 ${
                active ? "bg-white text-black" : "bg-white/[0.09] text-white/70"
              }`}
            >
              {t(item.label)}
            </button>
          );
        })}
      </div>

      <div className="mt-5 px-5">
        {tab === "activity" && (
          <PosterGrid
            items={history}
            play
            empty={t("Titles you watch will show up here.")}
          />
        )}
        {tab === "watchlist" && (
          <PosterGrid
            items={watchlist.status === "ready" ? watchlist.items : []}
            empty={
              watchlist.status === "signed-out"
                ? t("Sign in to sync your watchlist")
                : t("Your list is empty")
            }
          />
        )}
        {tab === "favorites" && <FavoriteChannels items={favorites} />}
        {tab === "downloads" && <DownloadsPreview />}
      </div>
    </CinemaScreen>
  );
}

function Empty({ icon: Icon, text }: { icon?: typeof Download; text: string }) {
  return (
    <div className="flex flex-col items-center rounded-[28px] bg-[#121212] px-6 py-14 text-center">
      {Icon && <Icon className="mb-3 size-9 text-white/35" strokeWidth={1.5} />}
      <p className="max-w-xs text-[16px] leading-relaxed text-white/55">{text}</p>
    </div>
  );
}

/** Two-column grid of rounded poster tiles with a play button in the corner. */
function PosterGrid({
  items,
  empty,
  play = false,
}: {
  items: LibraryEntry[];
  empty: string;
  play?: boolean;
}) {
  const { t } = useTranslation();
  if (items.length === 0) return <Empty text={empty} />;

  return (
    <ul className="flex flex-wrap items-start justify-center gap-x-3 gap-y-6">
      {items.map((item, index) => {
        const image = posterUrl(item.posterPath);
        return (
          <li
            key={`${item.mediaType}-${item.mediaId}`}
            className={`flex flex-col items-center ${BUBBLE_WIDTHS[index % BUBBLE_WIDTHS.length]}`}
          >
            <Link
              to="/title/$id/$type"
              params={{ id: item.mediaId, type: item.mediaType === "tv" ? "tv" : "movie" }}
              search={play ? { play: true } : {}}
              aria-label={item.title}
              onClick={() => triggerHaptic("light")}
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
              {play && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-[8%] left-1/2 flex size-9 -translate-x-1/2 items-center justify-center rounded-full bg-white text-black shadow-lg"
                >
                  <Play className="size-4 translate-x-px fill-current" />
                </span>
              )}
              <span className="sr-only">
                {item.mediaType === "tv" ? t("Series") : t("Movie")}
              </span>
            </Link>
            <p className="mt-2 w-full truncate text-center text-[14px] font-medium">{item.title}</p>
          </li>
        );
      })}
    </ul>
  );
}

/** Favourites in this app are Live TV channels; each tile opens the Live TV screen. */
function FavoriteChannels({ items }: { items: LiveFavoriteEntry[] }) {
  const { t } = useTranslation();
  if (items.length === 0) {
    return <Empty icon={Tv} text={t("Channels you favourite in Live TV will show up here.")} />;
  }
  return (
    <ul className="grid grid-cols-2 gap-3 desk:grid-cols-5 desk:gap-5">
      {items.map((channel) => (
        <li key={channel.channelId}>
          <Link
            to="/live"
            onClick={() => triggerHaptic("light")}
            className="flex aspect-[0.96] flex-col items-center justify-center gap-3 rounded-[32px] bg-white/[0.07] p-4 text-center transition active:scale-[0.97]"
          >
            {channel.channelLogo ? (
              <img
                src={channel.channelLogo}
                alt=""
                loading="lazy"
                className="h-16 w-full object-contain"
              />
            ) : (
              <Tv className="size-12 text-white/40" strokeWidth={1.5} />
            )}
            <span className="line-clamp-2 text-[15px] font-semibold">{channel.channelName}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
