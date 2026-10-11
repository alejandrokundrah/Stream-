import { createFileRoute } from "@tanstack/react-router";
import { useQueries } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ExternalLink, Play, Radio, SatelliteDish, Tv, Globe } from "lucide-react";
import { triggerHaptic } from "../lib/haptics";
import { SectionBar } from "../components/browse";
import { ChipRow, LoadMore, PageShell, SearchField, StateMessage } from "../components/page";
import { LivePlayerModal } from "../components/LivePlayerModal";
import { useProfiles } from "../lib/profiles";
import {
  LIVE_SOURCES,
  countryName,
  fetchPlaylist,
  foldText,
  isKidsChannel,
  mergeChannels,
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
const ALL_COUNTRIES = "";
const MIN_CATEGORY_CHANNELS = 3;

function ChannelTile({ channel, onSelect }: { channel: Channel; onSelect: () => void }) {
  const detail = [channel.categories[0], channel.country ? countryName(channel.country) : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <button
      type="button"
      onClick={onSelect}
      className="group relative min-w-0 text-left transition-transform active:scale-95"
    >
      <div className="poster-card relative flex aspect-video items-center justify-center bg-white p-4">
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
          <span className="absolute right-1.5 top-1.5 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-md">
            {channel.quality}
          </span>
        )}
        <span className="absolute bottom-1.5 right-1.5 flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground opacity-0 shadow-lg transition group-hover:opacity-100 group-focus-visible:opacity-100">
          {channel.kind === "external" ? (
            <ExternalLink className="size-3.5" />
          ) : (
            <Play className="size-3.5 fill-current" />
          )}
        </span>
      </div>
      <p className="mt-2 truncate text-sm font-bold">{channel.name}</p>
      {detail && <p className="truncate text-xs text-muted-foreground">{detail}</p>}
    </button>
  );
}

function TileSkeleton({ count = 12 }: { count?: number }) {
  return (
    <div
      className="grid grid-cols-2 gap-3 px-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"
      aria-hidden="true"
    >
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="space-y-2">
          <div className="aspect-video animate-pulse rounded-2xl bg-foreground/5" />
          <div className="h-3 w-4/5 animate-pulse rounded bg-foreground/5" />
        </div>
      ))}
    </div>
  );
}

function LiveTvPage() {
  const { activeProfile } = useProfiles();
  const isKids = activeProfile?.isKids ?? false;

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
  const loadMoreRef = useRef<HTMLDivElement>(null);

  const categoryOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const channel of channels) {
      for (const name of channel.categories) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const ranked = [...counts.entries()]
      .filter(([, count]) => count >= MIN_CATEGORY_CHANNELS)
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);
    return [ALL, ...ranked];
  }, [channels]);

  const countryOptions = useMemo(() => {
    const codes = new Set<string>();
    for (const channel of channels) if (channel.country) codes.add(channel.country);
    return [...codes]
      .map((code) => ({ code, name: countryName(code) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [channels]);

  const filtered = useMemo(() => {
    const needle = foldText(query.trim());
    return channels.filter((channel) => {
      if (category !== ALL && !channel.categories.includes(category)) return false;
      if (country !== ALL_COUNTRIES && channel.country !== country) return false;
      return !needle || foldText(channel.name).includes(needle);
    });
  }, [channels, query, category, country]);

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
      : (channels.find((item) => item.id === selectedId) ?? null);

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

  const note = "card-soft mx-5 mb-3 p-4 text-sm text-muted-foreground";
  const countrySelectActive = country !== ALL_COUNTRIES;

  return (
    <>
      <PageShell title="Live TV">
        <section
          aria-label="Live TV"
          className="relative mx-5 mt-2 overflow-hidden rounded-[28px] bg-primary p-6 text-primary-foreground shadow-[0_18px_40px_-20px_var(--primary)]"
        >
          <div
            aria-hidden="true"
            className="absolute -bottom-20 -right-6 size-48 rounded-full border-2 border-white/60"
          />
          <div className="relative">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary-foreground/80">
              <SatelliteDish className="size-4" /> Live TV
            </p>
            <h2 className="mt-2 font-display text-[26px] font-bold leading-tight sm:text-4xl">
              Free Channels, Live Now
            </h2>
            <p className="mt-1.5 max-w-xs text-sm text-primary-foreground/80">
              News, sports, kids, movies and music from around the world.
            </p>
            <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5">
                <Radio className="size-3.5" /> {channels.length.toLocaleString()} Channels
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5">
                <Globe className="size-3.5" /> {countryOptions.length || "Global"} Countries
              </span>
            </div>
          </div>
        </section>

        <SearchField value={query} onChange={setQuery} placeholder="Search live channels…" />
        <ChipRow options={categoryOptions} value={category} onChange={setCategory} />

        {countryOptions.length > 1 && (
          <div className="px-5 pt-3">
            <label
              className={`relative inline-flex h-11 items-center gap-2 rounded-full border bg-surface pl-4 pr-10 text-sm font-semibold ${
                countrySelectActive ? "border-primary text-primary" : "border-foreground/15"
              }`}
            >
              <Globe className="size-4 shrink-0" />
              <select
                value={country}
                onChange={(event) => {
                  triggerHaptic("selection");
                  setCountry(event.target.value);
                }}
                aria-label="Filter by country"
                className="max-w-[60vw] appearance-none bg-transparent pr-2 outline-none"
              >
                <option value={ALL_COUNTRIES}>All countries</option>
                {countryOptions.map(({ code, name }) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3.5 size-4" />
            </label>
          </div>
        )}

        <section className="mt-6" aria-label="Channels">
          <SectionBar title={category === ALL ? "All Channels" : category} />

          {remoteLoading && !localLoading && (
            <p className={note}>Loading more channels from online lists…</p>
          )}
          {remoteFailed && !remoteLoading && (
            <p className={note}>
              Some online channel lists couldn’t be loaded. Showing the channels that are available.
            </p>
          )}

          {localLoading && <TileSkeleton />}
          {localFailed && channels.length === 0 && (
            <StateMessage
              icon={Tv}
              title="Live TV is unavailable"
              text="The channel lists couldn’t be loaded. Check your connection and try again."
            />
          )}
          {!localLoading && !localFailed && filtered.length === 0 && !remoteLoading && (
            <StateMessage
              icon={Tv}
              title="No channels found"
              text="Try a different search, category or country."
            />
          )}

          {filtered.length > 0 && (
            <>
              <div className="grid grid-cols-2 gap-3 px-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {filtered.slice(0, visible).map((channel) => (
                  <ChannelTile
                    key={channel.id}
                    channel={channel}
                    onSelect={() => select(channel)}
                  />
                ))}
              </div>
              <LoadMore sentinelRef={loadMoreRef} loading={hasMore} label="Loading channels…" />
            </>
          )}
        </section>
      </PageShell>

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
}

export default LiveTvPage;
