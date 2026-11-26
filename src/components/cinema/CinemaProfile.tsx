import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Clapperboard, Download, Film, Play, Settings, Tv } from "lucide-react";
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
  const savedCount = watchlist.status === "ready" ? watchlist.items.length : 0;

  const stats = [
    { value: history.filter((item) => item.mediaType === "movie").length, label: "Movies Watched" },
    { value: history.filter((item) => item.mediaType === "tv").length, label: "TV Series" },
    { value: savedCount, label: "Collection" },
    // The app has no offline downloads yet (Settings → Downloads & Storage shows 0 MB).
    { value: 0, label: "Downloads" },
  ];

  return (
    <CinemaScreen>
      <div className="relative overflow-hidden">
        {/* Soft blue glow and faint film props behind the avatar */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[360px] bg-[radial-gradient(ellipse_at_50%_38%,rgba(46,98,170,0.38),transparent_62%)]"
        />
        <Film
          aria-hidden="true"
          className="pointer-events-none absolute -left-10 top-6 size-44 -rotate-12 text-white/[0.06]"
          strokeWidth={1.2}
        />
        <Clapperboard
          aria-hidden="true"
          className="pointer-events-none absolute -right-8 top-28 size-36 rotate-12 text-white/[0.06]"
          strokeWidth={1.2}
        />

        <header className="relative grid grid-cols-[3.5rem_1fr_3.5rem] items-center px-5 pt-2">
          <Link
            to="/profile"
            search={{ settings: true }}
            aria-label={t("Settings")}
            onClick={() => triggerHaptic("light")}
            className="flex size-[52px] items-center justify-center rounded-full bg-white/[0.09] transition active:scale-90"
          >
            <Settings className="size-[26px]" strokeWidth={1.9} />
          </Link>
          <h1 className="text-center text-[28px] font-bold tracking-tight">{t("Profile")}</h1>
          <div className="flex justify-end">
            <CinemaBell />
          </div>
        </header>

        <div className="relative mt-5 flex flex-col items-center px-5">
          <Link
            to="/profiles"
            aria-label={t("Switch profile")}
            onClick={() => triggerHaptic("light")}
            className="rounded-full p-1.5 shadow-[0_0_44px_rgba(56,140,255,0.4)] ring-1 ring-sky-300/40 transition active:scale-95"
          >
            <ProfileAvatar profile={activeProfile} className="size-[116px] rounded-full text-4xl" />
          </Link>
          <h2 className="mt-4 text-[34px] font-bold leading-tight tracking-tight">{name}</h2>
          <p className="text-[22px] font-medium text-white/50">{handle}</p>
        </div>
      </div>

      <dl className="mx-5 mt-8 grid grid-cols-4 divide-x divide-white/15">
        {stats.map((stat) => (
          <div key={stat.label} className="flex flex-col items-center px-1">
            <dt className="order-2 mt-1 text-center text-[15px] font-medium leading-tight text-white/60">
              {t(stat.label)}
            </dt>
            <dd className="order-1 text-[26px] font-bold leading-none">{stat.value}</dd>
          </div>
        ))}
      </dl>

      <div role="tablist" className="no-scrollbar mt-9 flex gap-7 overflow-x-auto px-6 [scrollbar-width:none]">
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
              className={`relative shrink-0 pb-3 text-[20px] transition-colors ${
                active ? "font-semibold text-white" : "font-medium text-white/45"
              }`}
            >
              {t(item.label)}
              {active && (
                <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-white" />
              )}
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
        {tab === "downloads" && (
          <Empty icon={Download} text={t("Downloads and cache will appear here when offline playback is enabled.")} />
        )}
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
    <ul className="grid grid-cols-2 gap-3 desk:grid-cols-5 desk:gap-5">
      {items.map((item) => {
        const image = posterUrl(item.posterPath);
        return (
          <li key={`${item.mediaType}-${item.mediaId}`}>
            <Link
              to="/title/$id/$type"
              params={{ id: item.mediaId, type: item.mediaType === "tv" ? "tv" : "movie" }}
              search={play ? { play: true } : {}}
              aria-label={item.title}
              onClick={() => triggerHaptic("light")}
              className="relative block aspect-[0.96] overflow-hidden rounded-[26px] border border-white/10 bg-white/[0.07] transition active:scale-[0.97]"
            >
              {image ? (
                <img src={image} alt="" loading="lazy" className="size-full object-cover object-top" />
              ) : (
                <span className="flex size-full items-center justify-center p-4 text-center text-sm font-semibold text-white/70">
                  {item.title}
                </span>
              )}
              <span className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/60 to-transparent" />
              <span
                aria-hidden="true"
                className="absolute bottom-3.5 left-3.5 flex size-[54px] items-center justify-center rounded-full bg-black/65 backdrop-blur-sm"
              >
                <Play className="size-6 translate-x-0.5 fill-white text-white" />
              </span>
              <span className="sr-only">
                {item.mediaType === "tv" ? t("Series") : t("Movie")}
              </span>
            </Link>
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
            className="flex aspect-[0.96] flex-col items-center justify-center gap-3 rounded-[26px] border border-white/10 bg-white/[0.07] p-4 text-center transition active:scale-[0.97]"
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
