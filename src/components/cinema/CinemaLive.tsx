import { useRef, useState, type RefObject } from "react";
import {
  Airplay,
  ChevronDown,
  ExternalLink,
  Globe,
  Heart,
  Link2,
  ListPlus,
  LoaderCircle,
  Play,
  Search,
  Tv,
  Upload,
  X,
} from "lucide-react";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import { countryName, type Channel } from "../../lib/live-tv";
import {
  CinemaBackButton,
  CinemaBell,
  CinemaChip,
  CinemaMessage,
  CinemaScreen,
  CinemaSectionHeading,
} from "./CinemaChrome";

type CinemaLiveProps = {
  query: string;
  onQuery: (query: string) => void;
  /** Category names for the pills, "All" first. Favorites has its own card. */
  categories: string[];
  category: string;
  onCategory: (category: string) => void;
  /** The "All" category name, so the heading can say "All Channels". */
  allLabel: string;
  favoritesActive: boolean;
  onToggleFavorites: () => void;
  favoriteCount: number;
  /** Kids profiles have no "More Live Channels". */
  showExtra: boolean;
  extraCount: number;
  onOpenExtra: () => void;
  countries: { code: string; name: string }[];
  country: string;
  onCountry: (country: string) => void;
  channels: Channel[];
  favoriteIds: Set<string>;
  onSelect: (channel: Channel) => void;
  onToggleFavorite: (channel: Channel) => void;
  loading: boolean;
  unavailable: boolean;
  noFavorites: boolean;
  empty: boolean;
  remoteLoading: boolean;
  remoteFailed: boolean;
  favoriteError: string | null;
  hasMore: boolean;
  loadMoreRef: RefObject<HTMLDivElement | null>;
  onImportFile: (file: File) => void;
  onImportUrl: (url: string) => void;
  isImporting: boolean;
  importMessage: string | null;
};

/**
 * Cinema skin Live TV: the same channels, filters, favorites and playlist import as the classic
 * page, drawn like the rest of the skin. The route keeps all the logic and the player.
 */
export function CinemaLive({
  query,
  onQuery,
  categories,
  category,
  onCategory,
  allLabel,
  favoritesActive,
  onToggleFavorites,
  favoriteCount,
  showExtra,
  extraCount,
  onOpenExtra,
  countries,
  country,
  onCountry,
  channels,
  favoriteIds,
  onSelect,
  onToggleFavorite,
  loading,
  unavailable,
  noFavorites,
  empty,
  remoteLoading,
  remoteFailed,
  favoriteError,
  hasMore,
  loadMoreRef,
  onImportFile,
  onImportUrl,
  isImporting,
  importMessage,
}: CinemaLiveProps) {
  const { t } = useTranslation();
  const [importOpen, setImportOpen] = useState(false);
  const [url, setUrl] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const heading = favoritesActive
    ? t("My Favorite Channels")
    : category === allLabel
      ? t("All Channels")
      : t(category);

  return (
    <CinemaScreen>
      <header className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center px-5 pb-5 pt-2">
        <CinemaBackButton />
        <h1 className="text-center text-[30px] font-bold tracking-tight">{t("Live TV")}</h1>
        <div className="flex justify-end">
          <CinemaBell />
        </div>
      </header>

      {/* Search and playlist import */}
      <div className="flex items-center gap-3 px-5">
        <label className="flex h-[52px] min-w-0 flex-1 items-center gap-3 rounded-full bg-white/[0.09] px-4 text-white/55 transition focus-within:bg-white/[0.14] focus-within:text-white">
          <Search className="size-[26px] shrink-0 text-white/80" strokeWidth={1.9} />
          <input
            type="text"
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            placeholder={t("Search live channels…")}
            aria-label={t("Search live channels…")}
            enterKeyHint="search"
            className="min-w-0 flex-1 bg-transparent text-[19px] font-medium text-white outline-none placeholder:text-white/55"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                onQuery("");
              }}
              aria-label={t("Clear search")}
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition active:scale-90"
            >
              <X className="size-4" strokeWidth={2.4} />
            </button>
          )}
        </label>
        <button
          type="button"
          aria-expanded={importOpen}
          aria-label={t("Import an M3U playlist file")}
          onClick={() => {
            triggerHaptic("selection");
            setImportOpen((open) => !open);
          }}
          className={`flex size-[52px] shrink-0 items-center justify-center rounded-full transition active:scale-90 ${
            importOpen ? "bg-white text-black" : "bg-white/[0.09] text-white"
          }`}
        >
          <ListPlus className="size-6" strokeWidth={1.9} />
        </button>
      </div>

      {importOpen && (
        <div className="mx-5 mt-3 space-y-3 rounded-[32px] bg-[#121212] p-4">
          <input
            ref={fileInput}
            type="file"
            accept=".m3u,.m3u8"
            className="sr-only"
            disabled={isImporting}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) {
                onImportFile(file);
                event.target.value = "";
              }
            }}
          />
          <button
            type="button"
            disabled={isImporting}
            onClick={() => {
              triggerHaptic("selection");
              fileInput.current?.click();
            }}
            className="flex h-12 w-full items-center justify-center gap-2.5 rounded-full bg-white/[0.09] text-[16px] font-semibold transition active:scale-[0.98] disabled:opacity-50"
          >
            <Upload className="size-5" strokeWidth={2} />
            {t("Import an M3U playlist file")}
          </button>
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (url.trim()) onImportUrl(url.trim());
            }}
          >
            <div className="relative min-w-0 flex-1">
              <Link2 className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-white/45" />
              <input
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder={t("Paste an M3U playlist URL")}
                aria-label={t("M3U playlist URL")}
                type="url"
                inputMode="url"
                className="h-12 w-full rounded-full bg-white/[0.09] pl-10 pr-4 text-[15px] text-white outline-none placeholder:text-white/45 focus:bg-white/[0.14]"
              />
            </div>
            <button
              type="submit"
              disabled={isImporting || !url.trim()}
              className="flex h-12 shrink-0 items-center gap-2 rounded-full bg-white px-5 text-[15px] font-bold text-black transition active:scale-95 disabled:opacity-40"
            >
              {isImporting && <LoaderCircle className="size-4 animate-spin" />}
              {t("Add")}
            </button>
          </form>
        </div>
      )}
      {importMessage && <p className="px-6 pt-3 text-[14px] text-white/55">{importMessage}</p>}

      {/* Favorites and More Live Channels */}
      <div
        className={`grid gap-3 px-5 pt-5 desk:max-w-3xl ${showExtra ? "grid-cols-2" : "grid-cols-1"}`}
      >
        <button
          type="button"
          aria-pressed={favoritesActive}
          onClick={() => {
            triggerHaptic("selection");
            onToggleFavorites();
          }}
          className={`flex min-w-0 items-center gap-3 rounded-[26px] p-4 text-left transition active:scale-[0.97] ${
            favoritesActive ? "bg-white text-black" : "bg-[#121212] text-white"
          }`}
        >
          <Heart
            className={`size-6 shrink-0 ${favoriteCount > 0 ? "fill-[#e5192d] text-[#e5192d]" : ""}`}
            strokeWidth={2}
          />
          <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">
            {t("My Favorite Channels")}
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[13px] font-bold ${
              favoritesActive ? "bg-black/10" : "bg-white/10"
            }`}
          >
            {favoriteCount}
          </span>
        </button>
        {showExtra && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic("selection");
              onOpenExtra();
            }}
            className="flex min-w-0 items-center gap-3 rounded-[26px] bg-[#121212] p-4 text-left transition active:scale-[0.97]"
          >
            <Airplay className="size-6 shrink-0" strokeWidth={2} />
            <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">
              {t("More Live Channels")}
            </span>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[13px] font-bold">
              {extraCount}
            </span>
          </button>
        )}
      </div>

      {/* Categories and country */}
      <div
        role="group"
        aria-label={t("Categories")}
        className="no-scrollbar flex gap-2.5 overflow-x-auto px-5 pb-4 pt-5 [scrollbar-width:none] desk:flex-wrap desk:overflow-visible"
      >
        {categories.map((option) => (
          <CinemaChip
            key={option}
            active={!favoritesActive && category === option}
            onClick={() => onCategory(option)}
          >
            {t(option)}
          </CinemaChip>
        ))}
      </div>

      {countries.length > 1 && (
        <div className="px-5 pb-6">
          <label
            className={`relative flex h-12 items-center rounded-full ${
              country ? "bg-white text-black" : "bg-white/[0.09] text-white"
            }`}
          >
            <Globe className="pointer-events-none absolute left-4 size-5" />
            <select
              value={country}
              onChange={(event) => {
                triggerHaptic("selection");
                onCountry(event.target.value);
              }}
              aria-label={t("Filter by country")}
              className="h-full w-full appearance-none rounded-full bg-transparent pl-12 pr-11 text-[16px] font-semibold outline-none"
            >
              <option value="" className="bg-[#121212] text-white">
                {t("All countries")}
              </option>
              {countries.map(({ code, name }) => (
                <option key={code} value={code} className="bg-[#121212] text-white">
                  {name}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-4 size-5" />
          </label>
        </div>
      )}

      {favoriteError && (
        <p role="alert" className="px-6 pb-3 text-[14px] text-[#ff6b6b]">
          {t(favoriteError)}
        </p>
      )}

      {/* Channels */}
      <section aria-label={t("Channels")}>
        <CinemaSectionHeading title={heading} />

        {remoteLoading && (
          <p className="mx-5 mt-4 rounded-[22px] bg-[#121212] p-4 text-[14px] text-white/55">
            {t("Loading more channels from online lists…")}
          </p>
        )}
        {remoteFailed && (
          <p className="mx-5 mt-4 rounded-[22px] bg-[#121212] p-4 text-[14px] text-white/55">
            {t(
              "Some online channel lists couldn't be loaded. Showing the channels that are available.",
            )}
          </p>
        )}

        <div className="mt-4">
          {loading && (
            <div className="grid grid-cols-2 gap-3 px-5 desk:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] desk:gap-5" aria-hidden="true">
              {Array.from({ length: 8 }).map((_, index) => (
                <div key={index}>
                  <div className="aspect-video animate-pulse rounded-[24px] bg-white/[0.07]" />
                  <div className="mt-2.5 h-3.5 w-4/5 animate-pulse rounded-full bg-white/[0.07]" />
                </div>
              ))}
            </div>
          )}

          {unavailable && (
            <CinemaMessage
              icon={Tv}
              title={t("Live TV is unavailable")}
              text={t("The channel lists couldn't be loaded. Check your connection and try again.")}
            />
          )}
          {noFavorites && (
            <CinemaMessage
              icon={Heart}
              title={t("No favorite channels yet")}
              text={t(
                "Tap the heart on a channel to save it here. Your favorites are saved to your profile.",
              )}
            />
          )}
          {empty && (
            <CinemaMessage
              icon={Tv}
              title={t("No channels found")}
              text={t("Try a different search, category or country.")}
            />
          )}

          {channels.length > 0 && (
            <div className="grid grid-cols-2 gap-x-3 gap-y-6 px-5 desk:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] desk:gap-5 desk:gap-y-8">
              {channels.map((channel) => (
                <ChannelCard
                  key={channel.id}
                  channel={channel}
                  isFavorite={favoriteIds.has(channel.id)}
                  onSelect={() => onSelect(channel)}
                  onToggleFavorite={() => onToggleFavorite(channel)}
                />
              ))}
            </div>
          )}
        </div>

        {channels.length > 0 && (
          <div ref={loadMoreRef} className="flex min-h-16 items-center justify-center py-8">
            {hasMore && (
              <div className="flex items-center gap-2 text-[15px] font-medium text-white/50">
                <div className="size-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                {t("Loading channels…")}
              </div>
            )}
          </div>
        )}
      </section>
    </CinemaScreen>
  );
}

function ChannelCard({
  channel,
  isFavorite,
  onSelect,
  onToggleFavorite,
}: {
  channel: Channel;
  isFavorite: boolean;
  onSelect: () => void;
  onToggleFavorite: () => void;
}) {
  const { t } = useTranslation();
  const detail = [
    channel.categories[0] ? t(channel.categories[0]) : null,
    channel.country ? countryName(channel.country) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={channel.name}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
      className="min-w-0 cursor-pointer text-left transition active:scale-95"
    >
      <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-[24px] bg-white p-5">
        {channel.logo ? (
          <img
            src={channel.logo}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            className="size-full object-contain"
            onError={(event) => {
              event.currentTarget.style.visibility = "hidden";
            }}
          />
        ) : (
          <Tv className="size-9 text-black/25" strokeWidth={1.5} />
        )}

        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggleFavorite();
          }}
          onKeyDown={(event) => event.stopPropagation()}
          aria-label={isFavorite ? t("Remove from favorites") : t("Add to favorites")}
          aria-pressed={isFavorite}
          className="absolute left-1 top-1 flex size-11 items-center justify-center transition active:scale-90"
        >
          <span className="flex size-8 items-center justify-center rounded-full bg-black/60 backdrop-blur-sm">
            <Heart
              className={`size-[17px] ${isFavorite ? "fill-[#e5192d] text-[#e5192d]" : "text-white"}`}
              strokeWidth={2.2}
            />
          </span>
        </button>

        {channel.quality && (
          <span className="absolute right-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-bold text-white backdrop-blur-md">
            {channel.quality}
          </span>
        )}

        <span className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-full bg-black/75 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-md">
          {channel.kind === "external" ? (
            <>
              <ExternalLink className="size-3" /> {t("Web")}
            </>
          ) : (
            <>
              <span className="size-2 rounded-full bg-[#e5192d]" /> {t("LIVE")}
            </>
          )}
        </span>

        <span className="absolute bottom-2 right-2 flex size-8 items-center justify-center rounded-full bg-black text-white">
          {channel.kind === "external" ? (
            <ExternalLink className="size-3.5" />
          ) : (
            <Play className="size-3.5 translate-x-px fill-current" />
          )}
        </span>
      </div>
      <p className="mt-2.5 truncate text-[15px] font-semibold">{channel.name}</p>
      {detail && <p className="mt-0.5 truncate text-[13px] text-white/50">{detail}</p>}
    </div>
  );
}
