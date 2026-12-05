import { AddonContentButton } from "../components/AddonContentButton";
import { createFileRoute } from "@tanstack/react-router";
import { useQueries } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Airplay,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Heart,
  Play,
  Tv,
  Globe,
  Plus,
  Upload,
  FileText,
  Link2,
  LoaderCircle,
} from "lucide-react";
import { triggerHaptic } from "../lib/haptics";
import { SectionBar } from "../components/browse";
import { ChipRow, LoadMore, PageShell, SearchField, StateMessage } from "../components/page";
import { LivePlayerModal } from "../components/LivePlayerModal";
import { DesktopLiveHero } from "../components/desktop/DesktopLiveHero";
import { CinemaLive } from "../components/cinema/CinemaLive";
import { useCinemaSkinAnywhere as useCinemaSkin } from "../lib/skin";
import { DADDY_CHANNELS } from "../lib/daddy-channels";
import { ExtraChannelsSheet } from "../components/ExtraChannelsSheet";
import { useAllowMature } from "../lib/mature";
import { useProfiles } from "../lib/profiles-supabase";
import { useTranslation } from "../lib/i18n";
import {
  addToLiveFavorites,
  loadLiveFavorites,
  removeFromLiveFavorites,
  type LiveFavoriteEntry,
} from "../lib/library-supabase";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "../components/ui/dropdown-menu";
import {
  LIVE_SOURCES,
  countryName,
  fetchPlaylist,
  foldText,
  isKidsChannel,
  mergeChannels,
  parsePlaylist,
  type Channel,
} from "../lib/live-tv";

export const Route = createFileRoute("/live")({
  head: () => ({
    meta: [
      { title: "Live TV — STREAM+" },
      {
        name: "description",
        content:
          "Watch free live TV channels: news, sports, kids, movies and more from around the world.",
      },
    ],
  }),
  component: LiveTvPage,
});

const PAGE_SIZE = 48;
const ALL = "All";
const FAVORITES = "Favorites";
const ALL_COUNTRIES = "";
const MIN_CATEGORY_CHANNELS = 3;
const CHANNEL_GRID =
  "grid grid-cols-2 gap-3 px-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 desk:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] desk:gap-5";

function ChannelTile({
  channel,
  onSelect,
  isFavorite,
  onToggleFavorite,
}: {
  channel: Channel;
  onSelect: () => void;
  isFavorite: boolean;
  onToggleFavorite: () => void;
}) {
  const { t } = useTranslation();
  const detail = [channel.categories[0], channel.country ? countryName(channel.country) : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className="channel-tile group relative min-w-0 text-left transition-transform active:scale-95 cursor-pointer"
    >
      <div className="poster-card relative flex aspect-video items-center justify-center bg-white p-4 desk:rounded-[1.75rem] desk:p-8">
        {channel.logo ? (
          <img
            src={channel.logo}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            className="size-full object-contain transition duration-500 group-hover:scale-105"
            onError={(event) => {
              event.currentTarget.style.visibility = "hidden";
            }}
          />
        ) : (
          <Tv className="size-8 text-black/25" strokeWidth={1.5} />
        )}
        {channel.quality && (
          <span className="absolute right-1.5 top-1.5 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-md desk:right-4 desk:top-4 desk:px-3 desk:py-1 desk:text-xs">
            {channel.quality}
          </span>
        )}
        <div className="absolute left-1 top-1 desk:left-2.5 desk:top-2.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite();
            }}
            onKeyDown={(e) => e.stopPropagation()}
            aria-label={isFavorite ? t("Remove from favorites") : t("Add to favorites")}
            aria-pressed={isFavorite}
            className="flex size-10 items-center justify-center rounded-full text-white transition active:scale-90 desk:size-12"
          >
            <span className="flex size-8 items-center justify-center rounded-full bg-black/55 backdrop-blur-sm transition hover:bg-black/75 desk:size-10">
              <Heart
                className={`size-[18px] desk:size-5 ${isFavorite ? "fill-primary text-primary" : "text-white"}`}
                strokeWidth={2.2}
              />
            </span>
          </button>
        </div>
        {/* Desktop and TV: say what the card does before it is hovered or focused */}
        <span className="absolute bottom-4 left-4 hidden items-center gap-1.5 rounded-full bg-black/75 px-3 py-1 text-xs font-bold text-white backdrop-blur-md desk:flex">
          {channel.kind === "external" ? (
            <>
              <ExternalLink className="size-3" /> {t("Web")}
            </>
          ) : (
            <>
              <span className="size-2 rounded-full bg-red-500" /> {t("LIVE")}
            </>
          )}
        </span>
        <span className="absolute bottom-1.5 right-1.5 flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground opacity-0 shadow-lg transition group-hover:opacity-100 group-focus-visible:opacity-100 desk:bottom-3.5 desk:right-3.5 desk:size-11">
          {channel.kind === "external" ? (
            <ExternalLink className="size-3.5 desk:size-4" />
          ) : (
            <Play className="size-3.5 fill-current desk:size-4" />
          )}
        </span>
      </div>
      <p className="mt-2 truncate text-sm font-bold desk:mt-3 desk:text-base">{channel.name}</p>
      {detail && <p className="truncate text-xs text-muted-foreground desk:text-sm">{detail}</p>}
    </div>
  );
}

function TileSkeleton({ count = 12 }: { count?: number }) {
  return (
    <div className={`${CHANNEL_GRID} desk:mt-1`} aria-hidden="true">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="space-y-2">
          <div className="aspect-video animate-pulse rounded-2xl bg-foreground/5 desk:rounded-[1.75rem]" />
          <div className="h-3 w-4/5 animate-pulse rounded bg-foreground/5" />
        </div>
      ))}
    </div>
  );
}

function ImportPlaylistButton({
  onImport,
  isImporting,
}: {
  onImport: (file: File) => void;
  isImporting: boolean;
}) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);

  const handleClick = () => {
    triggerHaptic("selection");
    inputRef.current?.click();
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onImport(file);
      event.target.value = "";
    }
  };

  return (
    <label
      title={t("Import an M3U playlist file")}
      className="flex size-10 shrink-0 items-center justify-center rounded-full border border-foreground/15 bg-surface transition hover:border-primary/50 hover:bg-surface/80 cursor-pointer active:scale-95 desk:size-14 focus-within:border-primary"
    >
      <input
        ref={inputRef}
        type="file"
        accept=".m3u,.m3u8"
        onChange={handleChange}
        className="sr-only"
        disabled={isImporting}
      />
      <Upload className="size-5 stroke-foreground/70" strokeWidth={2} aria-hidden="true" />
    </label>
  );
}

function ImportPlaylistUrl({
  onImport,
  isImporting,
  className = "mt-2 flex gap-2 px-5",
}: {
  onImport: (url: string) => void;
  isImporting: boolean;
  /** Replaces the default phone wrapper, e.g. to sit inside the desktop toolbar. */
  className?: string;
}) {
  const { t } = useTranslation();
  const [url, setUrl] = useState("");
  return (
    <form
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        if (url.trim()) onImport(url.trim());
      }}
    >
      <div className="relative min-w-0 flex-1">
        <Link2 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground/45" />
        <input
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder={t("Paste an M3U playlist URL")}
          type="url"
          inputMode="url"
          className="h-10 w-full rounded-full border border-foreground/15 bg-surface pl-9 pr-4 text-sm outline-none focus:border-primary desk:h-14 desk:pl-11 desk:text-base"
          aria-label={t("M3U playlist URL")}
        />
      </div>
      <button
        type="submit"
        disabled={isImporting || !url.trim()}
        className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50 desk:h-14 desk:px-6 desk:text-base"
      >
        {isImporting ? (
          <LoaderCircle className="size-4 animate-spin" />
        ) : (
          <Plus className="size-4" />
        )}
        {t("Add")}
      </button>
    </form>
  );
}

function CountryFilter({
  country,
  options,
  onChange,
}: {
  country: string;
  options: { code: string; name: string }[];
  onChange: (country: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={`relative inline-flex h-11 items-center gap-2 rounded-full border bg-surface pl-4 pr-10 text-sm font-semibold desk:h-14 desk:pl-5 desk:pr-12 desk:text-base ${
            country !== ALL_COUNTRIES ? "border-primary text-primary" : "border-foreground/15"
          }`}
          aria-label={t("Filter by country")}
        >
          <Globe className="size-4 shrink-0" />
          <span className="max-w-[60vw] truncate desk:max-w-[14rem]">
            {country === ALL_COUNTRIES
              ? t("All countries")
              : (options.find((c) => c.code === country)?.name ?? t("All countries"))}
          </span>
          <ChevronDown className="pointer-events-none absolute right-3.5 hidden size-4 desk:block" />
          <ChevronRight className="pointer-events-none absolute right-3.5 size-4 desk:hidden" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[220px] max-h-80">
        <DropdownMenuItem
          onSelect={() => {
            triggerHaptic("selection");
            onChange(ALL_COUNTRIES);
          }}
          className={country === ALL_COUNTRIES ? "bg-accent" : ""}
        >
          {t("All countries")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {options.map(({ code, name }) => (
          <DropdownMenuItem
            key={code}
            onSelect={() => {
              triggerHaptic("selection");
              onChange(code);
            }}
            className={country === code ? "bg-accent" : ""}
          >
            {name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function LiveTvPage() {
  const { t } = useTranslation();
  const { activeProfile } = useProfiles();
  const isKids = activeProfile?.isKids ?? false;
  const allowMature = useAllowMature();
  const [extraOpen, setExtraOpen] = useState(false);
  const cinema = useCinemaSkin();

  const results = useQueries({
    queries: LIVE_SOURCES.map((source) => ({
      queryKey: ["live-tv", source.id],
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchPlaylist(source, signal),
      staleTime: 1000 * 60 * 30,
      retry: source.remote ? 1 : 2,
      refetchOnWindowFocus: false,
    })),
  });

  const localResults = results.filter((_, index) => !LIVE_SOURCES[index]!.remote);
  const remoteResults = results.filter((_, index) => LIVE_SOURCES[index]!.remote);
  const localLoading = localResults.every((result) => result.isPending);
  const localFailed = localResults.every((result) => result.isError);
  const remoteLoading = remoteResults.some((result) => result.isPending);
  const remoteFailed = remoteResults.some((result) => result.isError);

  const loadedKey = results.map((result) => (result.data ? result.data.length : "-")).join(",");
  const channels = useMemo(() => {
    const merged = mergeChannels(results.map((result) => result.data ?? []));
    return isKids ? merged.filter(isKidsChannel) : merged;
    // `loadedKey` changes exactly when a source finishes loading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedKey, isKids]);

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(ALL);
  const [country, setCountry] = useState(ALL_COUNTRIES);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [importedChannels, setImportedChannels] = useState<Channel[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [favoriteEntries, setFavoriteEntries] = useState<LiveFavoriteEntry[]>([]);
  const [favoriteError, setFavoriteError] = useState<string | null>(null);
  const [favoriteNotice, setFavoriteNotice] = useState<string | null>(null);
  const noticeTimer = useRef<number | undefined>(undefined);
  const showNotice = useCallback((message: string) => {
    setFavoriteNotice(message);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setFavoriteNotice(null), 2600);
  }, []);
  useEffect(() => () => window.clearTimeout(noticeTimer.current), []);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  const refreshFavorites = useCallback(async () => {
    try {
      const result = await loadLiveFavorites();
      if (result.status === "ready") {
        // "daddy:" favorites belong to the More Live Channels list, not the main channels.
        setFavoriteEntries(result.items.filter((item) => !item.channelId.startsWith("daddy:")));
        setFavoriteError(null);
      }
    } catch (error) {
      console.error("Could not load live channel favorites:", error);
      setFavoriteError(t("Your favorite channels could not be loaded. Please try again."));
    }
  }, [t]);

  useEffect(() => {
    void refreshFavorites();
    window.addEventListener("streamplus:library-changed", refreshFavorites);
    window.addEventListener("streamplus:profiles-changed", refreshFavorites);
    return () => {
      window.removeEventListener("streamplus:library-changed", refreshFavorites);
      window.removeEventListener("streamplus:profiles-changed", refreshFavorites);
    };
  }, [refreshFavorites]);

  const favoriteChannelIds = useMemo(
    () => new Set(favoriteEntries.map((entry) => entry.channelId)),
    [favoriteEntries],
  );
  const allChannels = useMemo(() => {
    const loaded = [...channels, ...importedChannels];
    const loadedIds = new Set(loaded.map((channel) => channel.id));
    const savedChannels: Channel[] = favoriteEntries
      .filter((entry) => !loadedIds.has(entry.channelId))
      .map((entry) => ({
        id: entry.channelId,
        name: entry.channelName,
        url: entry.channelUrl,
        ...(entry.channelLogo ? { logo: entry.channelLogo } : {}),
        categories: entry.channelCategories.length ? entry.channelCategories : ["General"],
        ...(entry.channelCountry ? { country: entry.channelCountry } : {}),
        kind: /(?:youtube\.com|youtu\.be|twitch\.tv)/i.test(entry.channelUrl) ? "external" : "hls",
        source: "imported",
      }));
    const merged = [...loaded, ...savedChannels];
    return isKids ? merged.filter(isKidsChannel) : merged;
  }, [channels, favoriteEntries, importedChannels, isKids]);

  const toggleFavorite = useCallback(
    async (channel: Channel) => {
      triggerHaptic("selection");
      setFavoriteError(null);
      const wasFavorite = favoriteChannelIds.has(channel.id);
      const entry: LiveFavoriteEntry = {
        channelId: channel.id,
        channelName: channel.name,
        channelLogo: channel.logo,
        channelUrl: channel.url,
        channelCategories: channel.categories,
        channelCountry: channel.country,
      };
      // Show the change straight away; it is undone below if saving fails.
      setFavoriteEntries((current) =>
        wasFavorite
          ? current.filter((item) => item.channelId !== channel.id)
          : [...current.filter((item) => item.channelId !== channel.id), entry],
      );
      const undo = () =>
        setFavoriteEntries((current) =>
          wasFavorite
            ? [...current.filter((item) => item.channelId !== channel.id), entry]
            : current.filter((item) => item.channelId !== channel.id),
        );
      try {
        const success = wasFavorite
          ? await removeFromLiveFavorites(channel.id)
          : await addToLiveFavorites(entry);
        if (!success) {
          undo();
          showNotice(t("Sign in to save favorite channels."));
          return;
        }
        showNotice(wasFavorite ? t("Removed from favorites") : t("Added to favorites"));
      } catch (error) {
        console.error("Could not update live channel favorite:", error);
        undo();
        const message = t("This channel favorite could not be saved. Please try again.");
        setFavoriteError(message);
        showNotice(message);
      }
    },
    [favoriteChannelIds, showNotice, t],
  );

  const categoryOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const channel of allChannels) {
      for (const name of channel.categories) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const ranked = [...counts.entries()]
      .filter(([, count]) => count >= MIN_CATEGORY_CHANNELS)
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);
    return [ALL, FAVORITES, ...ranked];
  }, [allChannels]);

  const countryOptions = useMemo(() => {
    const codes = new Set<string>();
    for (const channel of allChannels) if (channel.country) codes.add(channel.country);
    return [...codes]
      .map((code) => ({ code, name: countryName(code) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [allChannels]);

  const filtered = useMemo(() => {
    const needle = foldText(query.trim());
    return allChannels.filter((channel) => {
      if (category === FAVORITES && !favoriteChannelIds.has(channel.id)) return false;
      if (category !== ALL && category !== FAVORITES && !channel.categories.includes(category))
        return false;
      if (country !== ALL_COUNTRIES && channel.country !== country) return false;
      return !needle || foldText(channel.name).includes(needle);
    });
  }, [allChannels, query, category, country, favoriteChannelIds]);

  useEffect(() => {
    setVisible(PAGE_SIZE);
  }, [query, category, country]);

  const hasMore = visible < filtered.length;
  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) setVisible((count) => count + PAGE_SIZE);
      },
      { rootMargin: "600px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, visible]);

  const selectedIndex = selectedId ? filtered.findIndex((item) => item.id === selectedId) : -1;
  // Keep playing a channel even if the filters change underneath it.
  const selected =
    selectedIndex >= 0
      ? filtered[selectedIndex]
      : (allChannels.find((item) => item.id === selectedId) ?? null);

  const zap = useCallback(
    (step: number) => {
      if (selectedIndex < 0) return;
      const next = filtered[selectedIndex + step];
      if (next) setSelectedId(next.id);
    },
    [filtered, selectedIndex],
  );

  const select = (channel: Channel) => {
    triggerHaptic("medium");
    setSelectedId(channel.id);
  };

  const handleImport = useCallback(
    async (file: File) => {
      setIsImporting(true);
      setImportMessage(null);
      try {
        const text = await file.text();
        const parsed = parsePlaylist(text, "imported");
        if (parsed.length > 0) {
          // Generate unique IDs for imported channels
          const withIds = parsed.map((channel, index) => ({
            ...channel,
            id: `imported-${Date.now()}-${index}`,
            source: "imported" as const,
          }));
          setImportedChannels((prev) => [...prev, ...withIds]);
          setImportMessage(
            t("Added {count} channels from {name}.", { count: parsed.length, name: file.name }),
          );
        } else {
          setImportMessage(t("No playable channels were found in that playlist."));
        }
      } catch {
        // Error handled silently
      } finally {
        setIsImporting(false);
      }
    },
    [t],
  );

  const handleImportUrl = useCallback(
    async (url: string) => {
      setIsImporting(true);
      setImportMessage(null);
      try {
        const parsedUrl = new URL(url);
        if (!/^https?:$/.test(parsedUrl.protocol))
          throw new Error(t("Only HTTP(S) playlist URLs are supported."));
        const response = await fetch(parsedUrl.href);
        if (!response.ok) throw new Error(t("The playlist could not be downloaded."));
        const parsed = parsePlaylist(await response.text(), "imported");
        if (parsed.length === 0)
          throw new Error(t("No playable channels were found in that playlist."));
        const stamp = Date.now();
        setImportedChannels((prev) => [
          ...prev,
          ...parsed.map((channel, index) => ({
            ...channel,
            id: `imported-${stamp}-${index}`,
            source: "imported" as const,
          })),
        ]);
        setImportMessage(t("Added {count} channels from the URL.", { count: parsed.length }));
      } catch (error) {
        setImportMessage(
          error instanceof Error ? error.message : t("The playlist could not be imported."),
        );
      } finally {
        setIsImporting(false);
      }
    },
    [t],
  );

  const extraCount = DADDY_CHANNELS.filter((channel) => allowMature || !channel.adult).length;
  const note = "card-soft mx-5 mb-3 p-4 text-sm text-muted-foreground";

  // The favorites toast, the extra-channels sheet and the player are the same for both skins.
  const overlays = (
    <>
      {favoriteNotice && (
        <div
          role="status"
          className={`pointer-events-none fixed inset-x-0 z-[60] flex justify-center px-5 desk:bottom-8 desk:pl-[var(--desk-sidebar-w)] ${
            cinema
              ? "bottom-[calc(8.5rem+env(safe-area-inset-bottom))]"
              : "bottom-[calc(5.5rem+env(safe-area-inset-bottom))]"
          }`}
        >
          <p
            className={`rounded-full px-4 py-2 text-sm font-semibold shadow-lg ${
              cinema ? "bg-white text-black" : "bg-foreground text-background"
            }`}
          >
            {t(favoriteNotice)}
          </p>
        </div>
      )}
      {extraOpen && !isKids && (
        <ExtraChannelsSheet allowAdult={allowMature} close={() => setExtraOpen(false)} />
      )}
      {selected && (
        <LivePlayerModal
          channel={selected}
          onPrevious={selectedIndex > 0 ? () => zap(-1) : undefined}
          onNext={
            selectedIndex >= 0 && selectedIndex < filtered.length - 1 ? () => zap(1) : undefined
          }
          close={() => setSelectedId(null)}
        />
      )}
    </>
  );

  if (cinema) {
    const noFavorites = category === FAVORITES && favoriteChannelIds.size === 0;
    return (
      <>
        <CinemaLive
          query={query}
          onQuery={setQuery}
          categories={categoryOptions.filter((option) => option !== FAVORITES)}
          category={category}
          onCategory={setCategory}
          allLabel={ALL}
          favoritesActive={category === FAVORITES}
          onToggleFavorites={() => setCategory(category === FAVORITES ? ALL : FAVORITES)}
          favoriteCount={favoriteChannelIds.size}
          showExtra={!isKids}
          extraCount={extraCount}
          onOpenExtra={() => setExtraOpen(true)}
          countries={countryOptions}
          country={country}
          onCountry={setCountry}
          channels={filtered.slice(0, visible)}
          favoriteIds={favoriteChannelIds}
          onSelect={select}
          onToggleFavorite={(channel) => void toggleFavorite(channel)}
          loading={localLoading}
          unavailable={localFailed && channels.length === 0 && importedChannels.length === 0}
          noFavorites={noFavorites && !localLoading}
          empty={
            !localLoading && !localFailed && filtered.length === 0 && !remoteLoading && !noFavorites
          }
          remoteLoading={remoteLoading && !localLoading}
          remoteFailed={remoteFailed && !remoteLoading}
          favoriteError={favoriteError}
          hasMore={hasMore}
          loadMoreRef={loadMoreRef}
          onImportFile={(file) => void handleImport(file)}
          onImportUrl={(url) => void handleImportUrl(url)}
          isImporting={isImporting}
          importMessage={importMessage}
        />
        <AddonContentButton section="live" />
        {overlays}
      </>
    );
  }

  return (
    <>
      <PageShell title={t("Live TV")}>
        <AddonContentButton section="live" />
        {/* Desktop and TV banner; phones have none */}
        <DesktopLiveHero
          channelCount={allChannels.length}
          countryCount={countryOptions.length}
          favoriteCount={favoriteChannelIds.size}
          favoritesActive={category === FAVORITES}
          onToggleFavorites={() => setCategory(category === FAVORITES ? ALL : FAVORITES)}
        />
        {/* Desktop and TV toolbar: search, country, and playlist import on one row */}
        <div className="mx-5 mt-5 hidden items-center gap-3 desk:flex">
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder={t("Search live channels…")}
            className="min-w-0 flex-1"
          />
          {!isKids && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic("selection");
                setExtraOpen(true);
              }}
              className="tv-lift flex h-14 shrink-0 items-center gap-2.5 rounded-full border border-foreground/15 bg-surface px-6 text-sm font-semibold transition hover:bg-foreground/[0.07] active:scale-95"
            >
              <Airplay className="size-5" strokeWidth={2} />
              {t("More Live Channels")}
              <span className="rounded-full bg-foreground/10 px-2.5 py-0.5 text-xs font-bold">
                {extraCount}
              </span>
            </button>
          )}
          {countryOptions.length > 1 && (
            <CountryFilter country={country} options={countryOptions} onChange={setCountry} />
          )}
          <ImportPlaylistUrl
            onImport={handleImportUrl}
            isImporting={isImporting}
            className="flex w-[24rem] shrink-0 gap-2"
          />
          <ImportPlaylistButton onImport={handleImport} isImporting={isImporting} />
        </div>

        <div className="px-5 pt-3 flex items-center gap-2 desk:hidden">
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder={t("Search live channels…")}
            className="flex-1"
          />
          <ImportPlaylistButton onImport={handleImport} isImporting={isImporting} />
        </div>
        <ImportPlaylistUrl
          onImport={handleImportUrl}
          isImporting={isImporting}
          className="mt-2 flex gap-2 px-5 desk:hidden"
        />
        {importMessage && (
          <p className="px-6 pt-2 text-xs text-muted-foreground desk:px-8 desk:text-sm">
            {importMessage}
          </p>
        )}
        <div className="px-5 pt-3 desk:hidden">
          <button
            type="button"
            aria-pressed={category === FAVORITES}
            onClick={() => {
              triggerHaptic("selection");
              setCategory(category === FAVORITES ? ALL : FAVORITES);
            }}
            className={`flex h-12 w-full items-center gap-3 rounded-2xl border px-4 text-left transition active:scale-[0.99] ${
              category === FAVORITES
                ? "border-primary bg-primary/10 text-primary"
                : "border-foreground/15 bg-surface"
            }`}
          >
            <Heart
              className={`size-5 ${favoriteChannelIds.size > 0 ? "fill-primary text-primary" : ""}`}
              strokeWidth={2}
            />
            <span className="flex-1 text-sm font-semibold">{t("My Favorite Channels")}</span>
            <span className="rounded-full bg-foreground/10 px-2.5 py-0.5 text-xs font-bold">
              {favoriteChannelIds.size}
            </span>
          </button>
          {!isKids && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic("selection");
                setExtraOpen(true);
              }}
              className="mt-2 flex h-12 w-full items-center gap-3 rounded-2xl border border-foreground/15 bg-surface px-4 text-left transition active:scale-[0.99]"
            >
              <Airplay className="size-5" strokeWidth={2} />
              <span className="flex-1 text-sm font-semibold">{t("More Live Channels")}</span>
              <span className="rounded-full bg-foreground/10 px-2.5 py-0.5 text-xs font-bold">
                {extraCount}
              </span>
            </button>
          )}
        </div>
        <ChipRow options={categoryOptions} value={category} onChange={setCategory} />
        {favoriteError && (
          <p role="alert" className="px-6 pt-2 text-sm text-destructive">
            {t(favoriteError)}
          </p>
        )}

        {countryOptions.length > 1 && (
          <div className="px-5 pt-3 desk:hidden">
            <CountryFilter country={country} options={countryOptions} onChange={setCountry} />
          </div>
        )}

        <section className="mt-6 desk:mt-8" aria-label={t("Channels")}>
          <SectionBar title={category === ALL ? "All Channels" : category} />

          {remoteLoading && !localLoading && (
            <p className={note}>{t("Loading more channels from online lists…")}</p>
          )}
          {remoteFailed && !remoteLoading && (
            <p className={note}>
              {t(
                "Some online channel lists couldn't be loaded. Showing the channels that are available.",
              )}
            </p>
          )}

          {localLoading && <TileSkeleton />}
          {localFailed && channels.length === 0 && importedChannels.length === 0 && (
            <StateMessage
              icon={Tv}
              title={t("Live TV is unavailable")}
              text="The channel lists couldn't be loaded. Check your connection and try again."
            />
          )}
          {category === FAVORITES && favoriteChannelIds.size === 0 && !localLoading && (
            <StateMessage
              icon={Heart}
              title={t("No favorite channels yet")}
              text="Tap the heart on a channel to save it here. Your favorites are saved to your profile."
            />
          )}
          {!localLoading &&
            !localFailed &&
            filtered.length === 0 &&
            !remoteLoading &&
            !(category === FAVORITES && favoriteChannelIds.size === 0) && (
              <StateMessage
                icon={Tv}
                title={t("No channels found")}
                text="Try a different search, category or country."
              />
            )}

          {filtered.length > 0 && (
            <>
              <div className={CHANNEL_GRID}>
                {filtered.slice(0, visible).map((channel) => (
                  <ChannelTile
                    key={channel.id}
                    channel={channel}
                    onSelect={() => select(channel)}
                    isFavorite={favoriteChannelIds.has(channel.id)}
                    onToggleFavorite={() => void toggleFavorite(channel)}
                  />
                ))}
              </div>
              <LoadMore
                sentinelRef={loadMoreRef}
                loading={hasMore}
                label={t("Loading channels…")}
              />
            </>
          )}
        </section>
      </PageShell>

      {overlays}
    </>
  );
}

export default LiveTvPage;
