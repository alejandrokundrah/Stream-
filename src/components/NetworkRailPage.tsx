import { useEffect, useMemo, useRef } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { fetchNetworkPage, type KidsNetworkRail } from "../lib/kids-home";
import { applyBrowseFilters } from "../lib/tmdb-browse";
import { useAllowMature } from "../lib/mature";
import { useProfiles } from "../lib/profiles-supabase";
import { useTranslation } from "../lib/i18n";
import {
  GridSkeleton,
  LoadMore,
  PageShell,
  PosterGrid,
  PosterTile,
  StateMessage,
} from "./page";

/** The full list behind a Home rail's "See All" (Netflix, Disney, Marvel Studios…). */
export function NetworkRailPage({ rail }: { rail: KidsNetworkRail }) {
  const { t } = useTranslation();
  const allowMature = useAllowMature();
  const { activeProfile } = useProfiles();
  const kidsOnly = activeProfile?.isKids === true;
  const loadMoreRef = useRef<HTMLDivElement>(null);

  const { data, isLoading, isError, isFetchingNextPage, hasNextPage, fetchNextPage } =
    useInfiniteQuery({
      queryKey: ["network-rail-page", rail.key],
      queryFn: ({ pageParam }) => fetchNetworkPage(rail, pageParam),
      initialPageParam: 1,
      getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
      staleTime: 1000 * 60 * 30,
    });

  const titles = useMemo(() => {
    const all = data?.pages.flatMap((page) => page.titles) ?? [];
    return applyBrowseFilters(all, { allowMature, kidsOnly });
  }, [data, allowMature, kidsOnly]);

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
  }, [fetchNextPage, hasNextPage, isFetchingNextPage, titles.length]);

  return (
    <PageShell title={t(rail.label)} cinemaSettings>
      {isLoading && <GridSkeleton count={12} />}

      {isError && (
        <StateMessage
          title={t("This category is temporarily unavailable.")}
          text="Please try again in a moment."
        />
      )}

      {!isLoading && !isError && titles.length === 0 && (
        <StateMessage title={t("Nothing to show here yet.")} />
      )}

      {titles.length > 0 && (
        <PosterGrid>
          {titles.map((item) => (
            <PosterTile
              key={`${item.type}-${item.id}`}
              to="/title/$id/$type"
              params={{ id: String(item.id), type: item.type }}
              image={item.poster}
              name={item.name}
              detail={[item.year, item.genres[0] ? t(item.genres[0]) : undefined]
                .filter(Boolean)
                .join(" • ")}
              badge={
                item.rating ? (
                  <>
                    <Star className="size-3 fill-current" />
                    {item.rating}
                  </>
                ) : undefined
              }
            />
          ))}
        </PosterGrid>
      )}

      <LoadMore
        sentinelRef={loadMoreRef}
        loading={isFetchingNextPage}
        label={t("Loading more…")}
      />
    </PageShell>
  );
}
