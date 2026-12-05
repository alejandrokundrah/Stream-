import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import {
  CATALOG_SKIP_SUPPORTED,
  catalogKey,
  catalogTitle,
  fetchAddonCatalog,
  type AddonMeta,
  type CatalogRef,
} from "../lib/addons";
import { useTranslation } from "../lib/i18n";
import { useOpenAddonMeta } from "./cinema/CinemaAddonRails";
import { CinemaAddonStreams } from "./cinema/CinemaAddonStreams";
import { GridSkeleton, LoadMore, PageShell, PosterGrid, StateMessage } from "./page";

/** The full list behind an add-on catalog rail's "See All"; pages through the add-on's `skip`. */
export function AddonCatalogPage({ source }: { source: CatalogRef }) {
  const { t } = useTranslation();
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const { open, busy, missing } = useOpenAddonMeta();
  const [playing, setPlaying] = useState<AddonMeta | null>(null);
  const paged = CATALOG_SKIP_SUPPORTED(source.catalog);

  const { data, isLoading, isError, isFetchingNextPage, hasNextPage, fetchNextPage } =
    useInfiniteQuery({
      queryKey: ["addon-catalog-page", catalogKey(source)],
      queryFn: ({ pageParam }) => fetchAddonCatalog(source, { skip: pageParam }),
      initialPageParam: 0,
      // Pages are sized by the add-on, so the next one starts after what has been received.
      getNextPageParam: (last, all) =>
        paged && last.length > 0 ? all.reduce((sum, page) => sum + page.length, 0) : undefined,
      staleTime: 1000 * 60 * 30,
      retry: 0,
    });

  const items = useMemo(() => {
    const seen = new Set<string>();
    return (data?.pages.flat() ?? []).filter((meta) => {
      if (seen.has(meta.id)) return false;
      seen.add(meta.id);
      return true;
    });
  }, [data]);

  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || !hasNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: "600px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage, items.length]);

  return (
    <PageShell title={catalogTitle(source)} cinemaSettings>
      {isLoading && <GridSkeleton count={12} />}
      {isError && (
        <StateMessage
          title={t("This add-on did not answer.")}
          text="Check that it is still online, then try again."
        />
      )}
      {!isLoading && !isError && items.length === 0 && (
        <StateMessage title={t("Nothing to show here yet.")} />
      )}
      {missing && <p className="px-5 pb-3 text-[15px] text-white/60">{missing}</p>}
      {items.length > 0 && (
        <PosterGrid>
          {items.map((meta) => (
            <button
              key={`${meta.type}-${meta.id}`}
              type="button"
              onClick={() =>
                meta.type === "movie" || meta.type === "series" ? void open(meta) : setPlaying(meta)
              }
              className={`tv-lift min-w-0 text-left transition active:scale-95 ${
                busy === meta.id ? "opacity-60" : ""
              }`}
            >
              <span className="block aspect-[0.7] overflow-hidden rounded-[22px] bg-white/[0.08]">
                {meta.poster && (
                  <img
                    src={meta.poster}
                    alt=""
                    loading="lazy"
                    className="size-full object-cover object-top"
                  />
                )}
              </span>
              <span className="mt-2 line-clamp-1 block text-[14px] font-semibold">{meta.name}</span>
              {meta.year && <span className="block text-[12px] text-white/50">{meta.year}</span>}
            </button>
          ))}
        </PosterGrid>
      )}
      {playing && (
        <CinemaAddonStreams
          title={playing.name}
          streamRef={{ type: playing.type, id: playing.id }}
          hideFallback
          onClose={() => setPlaying(null)}
          onFallback={() => setPlaying(null)}
          onProgress={() => setPlaying(null)}
        />
      )}
      <LoadMore sentinelRef={loadMoreRef} loading={isFetchingNextPage} label={t("Loading more…")} />
    </PageShell>
  );
}
