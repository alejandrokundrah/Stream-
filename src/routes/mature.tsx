import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Play,
  Search,
  ShieldCheck,
  Star,
  TrendingUp,
  X,
} from "lucide-react";

import { Button } from "../components/ui/button";
import { BannerChip, DesktopBanner } from "../components/desktop/DesktopBanner";
import { SectionBar } from "../components/browse";
import { LoadMore, PageShell } from "../components/page";
import { MaturePlayerModal } from "../components/MaturePlayerModal";
import { PinGateSheet, type PinGateMode } from "../components/PinGateSheet";
import { fetchMatureVideos } from "../lib/eporner-client";
import {
  ALL_CATEGORY_SLUG,
  MATURE_CATEGORIES,
  MATURE_MAX_PAGE,
  MATURE_PERIODS,
  MATURE_SORTS,
  formatAddedAt,
  formatCount,
  resolveCategory,
  type MaturePeriod,
  type MatureSort,
  type MatureVideo,
} from "../lib/eporner";
import { triggerHaptic } from "../lib/haptics";
import { useAdultPinGate } from "../lib/library-supabase";
import { useProfiles } from "../lib/profiles-supabase";
import { useTranslation } from "../lib/i18n";
import { useCinemaSkinAnywhere as useCinemaSkin } from "../lib/skin";
import { CinemaMature } from "../components/cinema/CinemaMature";

export const Route = createFileRoute("/mature")({
  // No loader: nothing from the 18+ catalog is fetched or rendered server-side,
  // so the HTML that reaches a crawler or a locked device never contains it.
  head: () => ({
    meta: [
      { title: "18+ — STREAM+" },
      { name: "description", content: "Adult catalog for verified users aged 18 and over." },
      { name: "robots", content: "noindex, nofollow, noarchive" },
      { name: "rating", content: "adult" },
    ],
  }),
  component: MaturePage,
});

const SORT_LABELS: Record<MatureSort, string> = {
  latest: "Latest",
  "top-rated": "Top rated",
  "most-viewed": "Most viewed",
  longest: "Longest",
};

const PERIOD_LABELS: Record<MaturePeriod, string> = {
  day: "Today",
  week: "This week",
  month: "This month",
  "all-time": "All time",
};

function MaturePage() {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  const navigate = useNavigate();
  const { activeProfile } = useProfiles();
  useEffect(() => {
    if (activeProfile?.isKids) void navigate({ to: "/" });
  }, [activeProfile?.isKids, navigate]);

  const gate = useAdultPinGate();

  // The PIN lives in localStorage, which is unavailable during SSR and on the
  // very first client render. Holding the gate until after mount keeps the
  // first paint identical on both sides instead of flashing the wrong screen.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [sheetMode, setSheetMode] = useState<PinGateMode | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);

  // A PIN must exist AND be verified: creating one is what grants access.
  const unlocked = mounted && gate.hasPin && gate.bypassed;

  const [queryDraft, setQueryDraft] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string>(ALL_CATEGORY_SLUG);
  const [sort, setSort] = useState<MatureSort>("latest");
  const [period, setPeriod] = useState<MaturePeriod>("week");
  const [hidePreviews, setHidePreviews] = useState(true);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [activeVideo, setActiveVideo] = useState<MatureVideo | null>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  // A search or a category is already an explicit opt-in, so results stop being
  // masked: a grid of blurred cards captioned "Hidden title" read as "no results".
  const browsing = search.length > 0;

  const { data, isLoading, isError, isFetchingNextPage, hasNextPage, fetchNextPage } =
    useInfiniteQuery({
      queryKey: ["mature-catalog", search, category, sort, period],
      queryFn: ({ pageParam }) =>
        fetchMatureVideos(pageParam, { query: search, category, sort, period }),
      initialPageParam: 1,
      getNextPageParam: (lastPage) =>
        lastPage.page < Math.min(lastPage.totalPages, MATURE_MAX_PAGE)
          ? lastPage.page + 1
          : undefined,
      // Hard-gated: no request is issued until the 18+ PIN is verified.
      enabled: unlocked,
      staleTime: 1000 * 60 * 10,
    });

  const videos = useMemo(() => {
    const seen = new Set<string>();
    return (data?.pages ?? []).flatMap((page) =>
      page.videos.filter((video) => {
        if (seen.has(video.id)) return false;
        seen.add(video.id);
        return true;
      }),
    );
  }, [data]);

  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || !hasNextPage || !unlocked) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isFetchingNextPage) fetchNextPage();
      },
      { rootMargin: "600px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage, unlocked]);

  // Re-locking (manually or by PIN timeout) must also tear down an open player,
  // otherwise the video would keep playing after the gate closes.
  useEffect(() => {
    if (!unlocked) setActiveVideo(null);
  }, [unlocked]);

  function submitSearch() {
    triggerHaptic("light");
    // A hand-typed query replaces the category browse, so the active chip and
    // the provider's gay-content flag must not keep the old category's meaning.
    setCategory(ALL_CATEGORY_SLUG);
    setSearch(queryDraft.trim());
    setRevealed({});
  }

  // Categories are curated provider phrases, so picking one fills the search box
  // and becomes the active query — one code path, no hidden state to desync.
  function selectCategory(slug: string) {
    triggerHaptic("selection");
    const next = resolveCategory(slug);
    setCategory(next.slug);
    setQueryDraft(next.query);
    // The provider applies the category phrase itself when the query is empty,
    // so the box is left blank to show that the chip is driving the browse.
    setSearch("");
    setRevealed({});
  }

  function clearFilters() {
    triggerHaptic("light");
    setCategory(ALL_CATEGORY_SLUG);
    setQueryDraft("");
    setSearch("");
    setRevealed({});
  }

  if (activeProfile?.isKids) return null;

  const resultsLabel = search
    ? `${t("Results for “{query}”", { query: search })}${
        data?.pages[0]?.totalCount
          ? ` · ${t("{count} available", { count: formatCount(data.pages[0].totalCount) })}`
          : ""
      }${data?.pages[0] && data.pages[0].videos.length === 0 ? ` · ${t("none found")}` : ""}`
    : `${t("Browsing the full catalog")}${
        data?.pages[0]?.totalCount
          ? ` · ${t("{count} available", { count: formatCount(data.pages[0].totalCount) })}`
          : ""
      }`;

  const overlays = (
    <>
      <PinGateSheet
        open={sheetMode !== null}
        mode={sheetMode ?? "create"}
        {...(sheetMode === "verify"
          ? { context: t("This section is for adults only. Enter your 18+ PIN to continue.") }
          : {})}
        onOpenChange={(open) => {
          if (!open) setSheetMode(null);
        }}
      />

      {activeVideo && <MaturePlayerModal video={activeVideo} close={() => setActiveVideo(null)} />}
    </>
  );

  if (cinema) {
    return (
      <>
        <CinemaMature
          mounted={mounted}
          unlocked={unlocked}
          hasPin={gate.hasPin}
          acknowledged={acknowledged}
          onAcknowledge={() => {
            triggerHaptic("selection");
            setAcknowledged((value) => !value);
          }}
          onContinue={() => {
            triggerHaptic("medium");
            setSheetMode(gate.hasPin ? "verify" : "create");
          }}
          onLock={() => {
            triggerHaptic("medium");
            gate.lock();
          }}
          queryDraft={queryDraft}
          onQueryDraft={setQueryDraft}
          onSubmit={submitSearch}
          onClearFilters={clearFilters}
          categories={MATURE_CATEGORIES.map((option) => ({
            value: option.slug,
            label: t(option.label),
          }))}
          category={category}
          onCategory={selectCategory}
          sorts={MATURE_SORTS.map((option) => ({ value: option, label: t(SORT_LABELS[option]) }))}
          sort={sort}
          onSort={(value) => {
            triggerHaptic("selection");
            setSort(value as MatureSort);
            setRevealed({});
          }}
          periods={MATURE_PERIODS.map((option) => ({
            value: option,
            label: t(PERIOD_LABELS[option]),
          }))}
          period={period}
          onPeriod={(value) => {
            triggerHaptic("selection");
            setPeriod(value as MaturePeriod);
          }}
          showPeriods={sort !== "latest"}
          summary={resultsLabel}
          heading={
            search
              ? t("Results")
              : t(MATURE_CATEGORIES.find((option) => option.slug === category)?.label ?? "Browse")
          }
          browsing={browsing}
          hidePreviews={hidePreviews}
          onToggleHidePreviews={() => setHidePreviews((value) => !value)}
          loading={isLoading}
          error={isError}
          emptyText={
            !isLoading && !isError && videos.length === 0
              ? search
                ? t(
                    "No results for “{query}”. Try a single keyword — the provider matches phrases.",
                    { query: search },
                  )
                : t("No results for this category right now.")
              : null
          }
          videos={videos}
          revealed={revealed}
          onReveal={(id) => setRevealed((current) => ({ ...current, [id]: true }))}
          onPlay={setActiveVideo}
          loadMoreRef={loadMoreRef}
          loadingMore={isFetchingNextPage}
        />
        {overlays}
      </>
    );
  }

  return (
    <>
      <PageShell title="18+" width="max-w-6xl" hideDesktopTitle>
        <DesktopMatureBanner
          unlocked={unlocked}
          onLock={() => {
            triggerHaptic("medium");
            gate.lock();
          }}
        />

        {!mounted ? (
          <GateSkeleton />
        ) : !unlocked ? (
          <AgeGate
            hasPin={gate.hasPin}
            acknowledged={acknowledged}
            onAcknowledge={() => {
              triggerHaptic("selection");
              setAcknowledged((value) => !value);
            }}
            onContinue={() => {
              triggerHaptic("medium");
              setSheetMode(gate.hasPin ? "verify" : "create");
            }}
          />
        ) : (
          <>
            <section className="mt-4">
              <form
                className="flex items-center gap-2 px-5 desk:max-w-4xl desk:gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  submitSearch();
                }}
              >
                <div className="flex h-14 min-w-0 flex-1 items-center gap-3 rounded-full border border-foreground/15 bg-surface px-5 text-foreground focus-within:border-primary">
                  <Search className="size-5 shrink-0 text-foreground/70" strokeWidth={1.7} />
                  <input
                    value={queryDraft}
                    onChange={(event) => setQueryDraft(event.target.value)}
                    placeholder={t("Search the adult catalog…")}
                    aria-label={t("Search the adult catalog")}
                    className="w-full bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
                  />
                  {queryDraft && (
                    <button
                      type="button"
                      aria-label={t("Clear search")}
                      onClick={clearFilters}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
                <Button
                  type="submit"
                  aria-label={t("Search")}
                  className="tv-lift size-14 shrink-0 rounded-full p-0 desk:h-14 desk:w-auto desk:px-8 desk:text-base"
                >
                  <Search className="size-6 desk:hidden" strokeWidth={1.9} />
                  <span className="hidden desk:inline">{t("Search")}</span>
                </Button>
              </form>

              <div
                className="no-scrollbar mt-4 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none] desk:flex-wrap desk:overflow-visible"
                role="group"
                aria-label={t("Categories")}
              >
                {MATURE_CATEGORIES.map((option) => (
                  <Chip
                    key={option.slug}
                    active={category === option.slug}
                    onClick={() => selectCategory(option.slug)}
                  >
                    {t(option.label)}
                  </Chip>
                ))}
              </div>

              <div
                className="no-scrollbar mt-2 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none] desk:mt-4 desk:flex-wrap desk:overflow-visible"
                role="group"
                aria-label={t("Sort")}
              >
                {MATURE_SORTS.map((option) => (
                  <Chip
                    key={option}
                    muted
                    active={sort === option}
                    onClick={() => {
                      triggerHaptic("selection");
                      setSort(option);
                      setRevealed({});
                    }}
                  >
                    {t(SORT_LABELS[option])}
                  </Chip>
                ))}
              </div>

              {sort !== "latest" && (
                <div
                  className="no-scrollbar mt-2 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none] desk:flex-wrap desk:overflow-visible"
                  role="group"
                  aria-label={t("Period")}
                >
                  {MATURE_PERIODS.map((option) => (
                    <Chip
                      key={option}
                      muted
                      active={period === option}
                      onClick={() => {
                        triggerHaptic("selection");
                        setPeriod(option);
                      }}
                    >
                      {t(PERIOD_LABELS[option])}
                    </Chip>
                  ))}
                </div>
              )}

              <div className="mt-4 flex items-center justify-between gap-3 px-5 desk:mt-6">
                <p className="min-w-0 truncate text-xs text-muted-foreground desk:text-sm">
                  {search ? (
                    <>
                      {t("Results for “{query}”", { query: search })}
                      {data?.pages[0]?.totalCount
                        ? ` · ${t("{count} available", { count: formatCount(data.pages[0].totalCount) })}`
                        : ""}
                      {data?.pages[0] &&
                        data.pages[0].videos.length === 0 &&
                        ` · ${t("none found")}`}
                    </>
                  ) : (
                    <>
                      {t("Browsing the full catalog")}
                      {data?.pages[0]?.totalCount
                        ? ` · ${t("{count} available", { count: formatCount(data.pages[0].totalCount) })}`
                        : ""}
                    </>
                  )}
                </p>
                <div className="flex items-center gap-1.5">
                  {browsing ? (
                    <span className="text-xs font-bold text-muted-foreground desk:text-sm">
                      {t("Previews shown for this search")}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic("light");
                        setHidePreviews((value) => !value);
                      }}
                      aria-pressed={hidePreviews}
                      className={`tv-lift inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition active:scale-95 desk:gap-2 desk:px-4 desk:py-2 desk:text-sm ${
                        hidePreviews
                          ? "bg-primary/15 text-primary"
                          : "bg-foreground/[0.06] text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {hidePreviews ? (
                        <EyeOff className="size-3.5" />
                      ) : (
                        <Eye className="size-3.5" />
                      )}
                      {t("Hide previews")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic("medium");
                      gate.lock();
                    }}
                    className="tv-lift inline-flex items-center gap-1.5 rounded-full bg-foreground/[0.06] px-3.5 py-2 text-xs font-bold text-muted-foreground transition hover:text-foreground active:scale-95 desk:gap-2 desk:px-4 desk:py-2 desk:text-sm"
                  >
                    <Lock className="size-3.5" />
                    {t("Lock")}
                  </button>
                </div>
              </div>
            </section>

            {isLoading && (
              <div className="flex h-64 flex-col items-center justify-center gap-2 px-5 desk:h-96">
                <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                <p className="text-sm text-muted-foreground desk:text-base">
                  {t("Loading 18+ catalog…")}
                </p>
              </div>
            )}

            {isError && (
              <div className="mx-5 mt-5 rounded-2xl border border-primary/30 bg-primary/10 p-4 text-sm text-foreground/80 desk:p-6 desk:text-base">
                {t("The 18+ provider is unavailable right now. Please try again shortly.")}
              </div>
            )}

            {!isLoading && !isError && videos.length === 0 && (
              <div className="card-soft mx-5 mt-6 p-6 text-center desk:mx-auto desk:max-w-2xl desk:rounded-[2rem] desk:p-10">
                <p className="text-sm text-muted-foreground desk:text-base">
                  {search
                    ? t(
                        "No results for “{query}”. Try a single keyword — the provider matches phrases.",
                        { query: search },
                      )
                    : t("No results for this category right now.")}
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={clearFilters}
                  className="mt-3 rounded-xl text-xs"
                >
                  {t("Clear search and category")}
                </Button>
              </div>
            )}

            <div className="mt-6 desk:hidden">
              <SectionBar
                title={
                  search
                    ? t("Results")
                    : t(
                        MATURE_CATEGORIES.find((option) => option.slug === category)?.label ??
                          "Browse",
                      )
                }
              />
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-5 px-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 desk:mt-5 desk:grid-cols-[repeat(auto-fill,minmax(19rem,1fr))] desk:gap-6">
              {videos.map((video) => (
                <MatureCard
                  key={video.id}
                  video={video}
                  hidden={hidePreviews}
                  showTitle={browsing}
                  revealed={revealed[video.id] === true}
                  onReveal={() => setRevealed((current) => ({ ...current, [video.id]: true }))}
                  onPlay={() => {
                    triggerHaptic("medium");
                    setActiveVideo(video);
                  }}
                />
              ))}
            </div>

            <LoadMore
              sentinelRef={loadMoreRef}
              loading={isFetchingNextPage}
              label={t("Loading more…")}
            />
          </>
        )}
      </PageShell>

      {overlays}
    </>
  );
}

/* --------------------------------- banner ---------------------------------- */

/** The banner for desktop and TV, in the same style as Live TV and Sports. Phones have none. */
function DesktopMatureBanner({ unlocked, onLock }: { unlocked: boolean; onLock: () => void }) {
  const { t } = useTranslation();
  return (
    <DesktopBanner
      ariaLabel={t("Mature 18+ section")}
      icon={ShieldCheck}
      tag={
        <>
          <ShieldCheck className="size-4 text-amber-400" />
          {t("Adults only")}
        </>
      }
      title={t("Mature 18+")}
      subtitle={t(
        "A separate, PIN-locked catalog for verified adults. Nothing loads until your access PIN is created and verified on this device.",
      )}
    >
      <BannerChip>
        <KeyRound className="size-4" /> {t("PIN gated")}
      </BannerChip>
      <BannerChip>
        <TrendingUp className="size-4" /> {t("Sort & search")}
      </BannerChip>
      {unlocked && (
        <button
          type="button"
          onClick={onLock}
          className="tv-lift flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full bg-white px-6 text-sm font-bold text-black transition hover:bg-white/90 active:scale-95"
        >
          <Lock className="size-4" /> {t("Lock now")}
        </button>
      )}
    </DesktopBanner>
  );
}

/* ------------------------------- age gate ---------------------------------- */

/**
 * Rendered during SSR and the first client paint, when the PIN state is not yet
 * known. Mirrors the AgeGate footprint so the layout does not collapse when the
 * real gate swaps in after mount.
 */
function GateSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="card-soft mx-5 mt-5 space-y-3 rounded-[28px] p-6 desk:mx-auto desk:max-w-2xl desk:p-8"
    >
      <div className="flex items-center gap-3">
        <div className="size-11 shrink-0 animate-pulse rounded-2xl bg-foreground/[0.06]" />
        <div className="flex-1 space-y-2">
          <div className="h-3.5 w-40 animate-pulse rounded bg-foreground/[0.06]" />
          <div className="h-2.5 w-56 animate-pulse rounded bg-foreground/[0.04]" />
        </div>
      </div>
      <div className="h-2.5 w-full animate-pulse rounded bg-foreground/[0.04]" />
      <div className="h-2.5 w-4/5 animate-pulse rounded bg-foreground/[0.04]" />
      <div className="h-11 w-full animate-pulse rounded-xl bg-foreground/[0.05]" />
      <div className="h-9 w-full animate-pulse rounded-xl bg-foreground/[0.05]" />
    </div>
  );
}

function AgeGate({
  hasPin,
  acknowledged,
  onAcknowledge,
  onContinue,
}: {
  hasPin: boolean;
  acknowledged: boolean;
  onAcknowledge: () => void;
  onContinue: () => void;
}) {
  const { t } = useTranslation();
  return (
    <section className="card-soft mx-5 mt-5 rounded-[28px] p-6 desk:mx-auto desk:mt-8 desk:max-w-2xl desk:rounded-[2rem] desk:p-10">
      <div className="flex items-center gap-3">
        <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 desk:size-16 desk:rounded-3xl">
          {hasPin ? (
            <KeyRound className="size-6 text-primary desk:size-8" />
          ) : (
            <ShieldCheck className="size-6 text-primary desk:size-8" />
          )}
        </div>
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold text-foreground desk:text-2xl">
            {hasPin ? t("Enter your 18+ PIN") : t("Create your 18+ PIN")}
          </h2>
          <p className="mt-0.5 text-sm leading-snug text-muted-foreground desk:mt-1 desk:text-base">
            {hasPin
              ? t("This section stays locked until the PIN is verified.")
              : t("A 4–8 digit PIN is required before the 18+ catalog can load.")}
          </p>
        </div>
      </div>

      <ol className="mt-5 space-y-3 text-sm text-foreground/75 desk:mt-6 desk:text-base">
        <Step index={1} done={acknowledged}>
          {t("I confirm I am 18 years of age or older.")}
        </Step>
        <Step index={2} done={false}>
          {hasPin
            ? t("Enter the PIN you created for this device.")
            : t("Create your PIN to unlock.")}
        </Step>
      </ol>

      <button
        type="button"
        onClick={onAcknowledge}
        aria-pressed={acknowledged}
        className="tv-lift mt-5 flex w-full items-center gap-3 rounded-2xl border border-foreground/10 bg-foreground/[0.03] px-4 py-3.5 text-left transition active:scale-[0.98] desk:mt-6 desk:gap-4 desk:px-5 desk:py-4"
      >
        <span
          className={`flex size-5 shrink-0 items-center justify-center rounded-md border transition ${
            acknowledged
              ? "border-primary bg-primary text-white"
              : "border-foreground/20 bg-foreground/5 text-transparent"
          }`}
        >
          <CheckCircle2 className="size-3.5" />
        </span>
        <span className="text-sm text-foreground/85 desk:text-base">
          {t("I am 18 or older and accept that this section contains explicit adult content.")}
        </span>
      </button>

      <Button
        type="button"
        disabled={!acknowledged}
        onClick={onContinue}
        className="tv-lift mt-3 h-14 w-full rounded-full text-base"
      >
        {hasPin ? t("Unlock 18+ section") : t("Create PIN and continue")}
      </Button>

      <p className="mt-4 text-center text-xs leading-relaxed text-muted-foreground desk:mt-5 desk:text-sm">
        {t(
          "The PIN is hashed (SHA-256) and stored only on this device. There is no account and no server-side record — clearing site data removes it.",
        )}
      </p>
    </section>
  );
}

function Step({
  index,
  done,
  children,
}: {
  index: number;
  done: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-2.5">
      <span
        className={`flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-black ${
          done ? "bg-primary text-white" : "bg-foreground/10 text-muted-foreground"
        }`}
      >
        {index}
      </span>
      <span className={done ? "text-foreground/55 line-through" : ""}>{children}</span>
    </li>
  );
}

/* ---------------------------------- card ----------------------------------- */

function MatureCard({
  video,
  hidden,
  showTitle,
  revealed,
  onReveal,
  onPlay,
}: {
  video: MatureVideo;
  hidden: boolean;
  /** Set when a query or category is active: the user already opted in. */
  showTitle: boolean;
  revealed: boolean;
  onReveal: () => void;
  onPlay: () => void;
}) {
  const { t } = useTranslation();
  const masked = hidden && !revealed && !showTitle;
  const added = formatAddedAt(video.addedAt);
  // Proof that a hit is actually related to what was typed, which the masked
  // "Hidden title" caption gave no way to check.
  const tags = showTitle ? video.keywords.slice(0, 3) : [];

  return (
    <button
      type="button"
      onClick={() => {
        if (masked) onReveal();
        else onPlay();
      }}
      className="tv-lift group min-w-0 rounded-2xl text-left transition-transform active:scale-95"
    >
      <div className="poster-card relative aspect-video overflow-hidden bg-surface desk:rounded-[1.5rem]">
        {video.thumbnail ? (
          <img
            src={video.thumbnail}
            alt=""
            loading="lazy"
            className={`size-full object-cover transition duration-300 group-hover:scale-105 ${
              masked ? "blur-xl" : ""
            }`}
          />
        ) : (
          <div className="flex size-full items-center justify-center bg-foreground/5">
            <Play className="size-4 text-muted-foreground" />
          </div>
        )}

        <span className="absolute right-1.5 bottom-1.5 rounded-lg bg-black/75 px-2 py-0.5 text-[11px] font-bold text-white desk:bottom-3 desk:right-3 desk:rounded-full desk:px-3 desk:py-1 desk:text-xs">
          {video.duration}
        </span>

        {masked ? (
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="rounded-full bg-black/70 px-3.5 py-2 text-[11px] font-black uppercase tracking-wider text-white desk:px-5 desk:py-2.5 desk:text-xs">
              {t("Tap to reveal")}
            </span>
          </span>
        ) : (
          <span className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition group-hover:opacity-100">
            <span className="flex size-9 items-center justify-center rounded-full bg-primary text-white desk:size-14">
              <Play className="size-4 fill-current desk:size-6" />
            </span>
          </span>
        )}
      </div>

      <p
        className={`mt-2 line-clamp-2 text-[13px] font-bold leading-snug desk:mt-3 desk:text-base ${masked ? "text-foreground/40" : "text-foreground/90"}`}
      >
        {masked ? t("Hidden title") : video.title}
      </p>

      {tags.length > 0 && (
        <p className="mt-0.5 truncate text-xs text-primary/80 desk:mt-1 desk:text-sm">
          {tags.join(" · ")}
        </p>
      )}

      <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground desk:mt-1 desk:gap-3 desk:text-sm">
        <span className="inline-flex items-center gap-0.5">
          <Star className="size-3 text-primary desk:size-3.5" />
          {video.rating > 0 ? video.rating.toFixed(1) : "—"}
        </span>
        <span>{t("{count} views", { count: formatCount(video.views) })}</span>
        {added && <span>{added}</span>}
      </p>
    </button>
  );
}

function Chip({
  active,
  muted,
  onClick,
  children,
}: {
  active: boolean;
  muted?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`tv-lift shrink-0 rounded-xl font-semibold transition active:scale-95 desk:rounded-full desk:px-6 desk:py-3 desk:text-base ${
        muted ? "px-4 py-2 text-sm" : "px-5 py-2.5 text-[15px]"
      } ${
        active
          ? "bg-primary text-primary-foreground"
          : muted
            ? "text-foreground/55 hover:text-foreground desk:bg-foreground/[0.05] desk:hover:bg-foreground/[0.12]"
            : "text-foreground/80 hover:text-foreground desk:bg-foreground/[0.08] desk:hover:bg-foreground/[0.14]"
      }`}
    >
      {children}
    </button>
  );
}

export default MaturePage;
