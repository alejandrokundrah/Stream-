import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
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
import { MobileHeader } from "../components/MobileHeader";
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
import { useAdultPinGate } from "../lib/library";
import { useProfiles } from "../lib/profiles";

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

  return (
    <div className="min-h-screen bg-background pb-24 text-foreground">
      <MobileHeader />

      <main className="px-4 pt-4 sm:px-6">
        <MatureBanner locked={!unlocked} />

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
            <section className="mt-5">
              <form
                className="flex items-center gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  submitSearch();
                }}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-foreground/10 bg-foreground/[0.05] px-3 py-2 text-foreground">
                  <Search className="size-4 shrink-0 text-muted-foreground" />
                  <input
                    value={queryDraft}
                    onChange={(event) => setQueryDraft(event.target.value)}
                    placeholder="Search the adult catalog…"
                    aria-label="Search the adult catalog"
                    className="w-full bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
                  />
                  {queryDraft && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={clearFilters}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
                <Button type="submit" size="sm" className="shrink-0 rounded-xl text-xs">
                  Search
                </Button>
              </form>

              <div
                className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]"
                role="group"
                aria-label="Categories"
              >
                {MATURE_CATEGORIES.map((option) => (
                  <Chip
                    key={option.slug}
                    active={category === option.slug}
                    onClick={() => selectCategory(option.slug)}
                  >
                    {option.label}
                  </Chip>
                ))}
              </div>

              <div
                className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]"
                role="group"
                aria-label="Sort"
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
                    {SORT_LABELS[option]}
                  </Chip>
                ))}
              </div>

              {sort !== "latest" && (
                <div
                  className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]"
                  role="group"
                  aria-label="Period"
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
                      {PERIOD_LABELS[option]}
                    </Chip>
                  ))}
                </div>
              )}

              <div className="mt-3 flex items-center justify-between gap-3">
                <p className="min-w-0 truncate text-[10px] text-muted-foreground">
                  {search ? (
                    <>
                      Results for <span className="text-foreground/80">“{search}”</span>
                      {data?.pages[0]?.totalCount
                        ? ` · ${formatCount(data.pages[0].totalCount)} available`
                        : ""}
                      {data?.pages[0] && data.pages[0].videos.length === 0 && " · none found"}
                    </>
                  ) : (
                    <>
                      Browsing the full catalog
                      {data?.pages[0]?.totalCount
                        ? ` · ${formatCount(data.pages[0].totalCount)} available`
                        : ""}
                    </>
                  )}
                </p>
                <div className="flex items-center gap-1.5">
                  {browsing ? (
                    <span className="text-[10px] font-bold text-muted-foreground">
                      Previews shown for this search
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic("light");
                        setHidePreviews((value) => !value);
                      }}
                      aria-pressed={hidePreviews}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold transition active:scale-95 ${
                        hidePreviews
                          ? "bg-primary/15 text-primary"
                          : "bg-foreground/[0.06] text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {hidePreviews ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
                      Hide previews
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic("medium");
                      gate.lock();
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-foreground/[0.06] px-2.5 py-1 text-[10px] font-bold text-muted-foreground transition hover:text-foreground active:scale-95"
                  >
                    <Lock className="size-3" />
                    Lock
                  </button>
                </div>
              </div>
            </section>

            {isLoading && (
              <div className="flex h-64 flex-col items-center justify-center gap-2">
                <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                <p className="text-xs text-muted-foreground">Loading 18+ catalog…</p>
              </div>
            )}

            {isError && (
              <div className="mt-5 rounded-2xl border border-primary/30 bg-primary/10 p-4 text-xs text-foreground/80">
                The 18+ provider is unavailable right now. Please try again shortly.
              </div>
            )}

            {!isLoading && !isError && videos.length === 0 && (
              <div className="mt-6 rounded-xl border border-foreground/10 bg-foreground/[0.04] p-6 text-center">
                <p className="text-xs text-muted-foreground">
                  {search
                    ? `No results for “${search}”. Try a single keyword — the provider matches phrases.`
                    : "No results for this category right now."}
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={clearFilters}
                  className="mt-3 rounded-xl text-xs"
                >
                  Clear search and category
                </Button>
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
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

            <div ref={loadMoreRef} className="flex min-h-16 items-center justify-center py-6">
              {isFetchingNextPage && (
                <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                  <div className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                  Loading more…
                </div>
              )}
            </div>
          </>
        )}
      </main>

      <PinGateSheet
        open={sheetMode !== null}
        mode={sheetMode ?? "create"}
        {...(sheetMode === "verify"
          ? { context: "This section is for adults only. Enter your 18+ PIN to continue." }
          : {})}
        onOpenChange={(open) => {
          if (!open) setSheetMode(null);
        }}
      />

      {activeVideo && <MaturePlayerModal video={activeVideo} close={() => setActiveVideo(null)} />}
    </div>
  );
}

/* --------------------------------- banner ---------------------------------- */

function MatureBanner({ locked }: { locked: boolean }) {
  return (
    <div className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/20 via-black to-background p-5 shadow-xl">
      <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-primary">
        <ShieldCheck className="size-4" /> Adults only
      </div>
      <h1 className="font-display mt-2 text-2xl font-black text-foreground sm:text-4xl">
        Mature <span className="text-primary">18+</span> Section
      </h1>
      <p className="mt-1 text-xs text-foreground/70">
        A separate, PIN-locked catalog for verified adults. Nothing here loads until your access PIN
        is created and verified on this device.
      </p>

      <div className="mt-3 flex flex-wrap gap-2 text-[10px] font-bold text-foreground/80">
        <span className="inline-flex items-center gap-1 rounded-full bg-foreground/10 px-2.5 py-1">
          <KeyRound className="size-3 text-primary" /> PIN gated
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-foreground/10 px-2.5 py-1">
          <Flame className="size-3 text-primary" /> 3M+ titles
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-foreground/10 px-2.5 py-1">
          <TrendingUp className="size-3 text-primary" /> Sort & search
        </span>
      </div>

      {!locked && (
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-primary/20 bg-primary/[0.06] px-3 py-2 text-[10px] leading-snug text-foreground/70">
          <AlertTriangle className="mt-px size-3.5 shrink-0 text-primary" />
          All titles are for viewers aged 18 and over. Lock the section when you are done.
        </p>
      )}
    </div>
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
      className="mt-5 space-y-3 rounded-2xl border border-foreground/[0.08] bg-foreground/[0.02] p-5"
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
  return (
    <section className="mt-5 rounded-2xl border border-foreground/[0.08] bg-foreground/[0.02] p-5">
      <div className="flex items-center gap-3">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10">
          {hasPin ? (
            <KeyRound className="size-5 text-primary" />
          ) : (
            <ShieldCheck className="size-5 text-primary" />
          )}
        </div>
        <div className="min-w-0">
          <h2 className="font-display text-sm font-bold text-foreground">
            {hasPin ? "Enter your 18+ PIN" : "Create your 18+ PIN"}
          </h2>
          <p className="text-[11px] leading-snug text-muted-foreground">
            {hasPin
              ? "This section stays locked until the PIN is verified."
              : "A 4–8 digit PIN is required before the 18+ catalog can load."}
          </p>
        </div>
      </div>

      <ol className="mt-4 space-y-2 text-xs text-foreground/75">
        <Step index={1} done={acknowledged}>
          I confirm I am 18 years of age or older.
        </Step>
        <Step index={2} done={false}>
          {hasPin ? "Enter the PIN you created for this device." : "Create your PIN to unlock."}
        </Step>
      </ol>

      <button
        type="button"
        onClick={onAcknowledge}
        aria-pressed={acknowledged}
        className="mt-4 flex w-full items-center gap-3 rounded-xl border border-foreground/10 bg-foreground/[0.03] px-3 py-2.5 text-left transition active:scale-[0.98]"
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
        <span className="text-xs text-foreground/85">
          I am 18 or older and accept that this section contains explicit adult content.
        </span>
      </button>

      <Button
        type="button"
        disabled={!acknowledged}
        onClick={onContinue}
        className="mt-3 w-full rounded-xl text-xs"
      >
        {hasPin ? "Unlock 18+ section" : "Create PIN and continue"}
      </Button>

      <p className="mt-3 text-center text-[10px] leading-relaxed text-muted-foreground">
        The PIN is hashed (SHA-256) and stored only on this device. There is no account and no
        server-side record — clearing site data removes it.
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
      className="group min-w-0 text-left transition-transform active:scale-95"
    >
      <div className="poster-card relative aspect-video overflow-hidden bg-surface">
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

        <span className="absolute right-1.5 bottom-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-bold text-white">
          {video.duration}
        </span>

        {masked ? (
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="rounded-full bg-black/70 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-white">
              Tap to reveal
            </span>
          </span>
        ) : (
          <span className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition group-hover:opacity-100">
            <span className="flex size-9 items-center justify-center rounded-full bg-primary text-white">
              <Play className="size-4 fill-current" />
            </span>
          </span>
        )}
      </div>

      <p
        className={`mt-1 line-clamp-2 text-xs font-bold ${masked ? "text-foreground/40" : "text-foreground/90"}`}
      >
        {masked ? "Hidden title" : video.title}
      </p>

      {tags.length > 0 && (
        <p className="mt-0.5 truncate text-[10px] text-primary/80">{tags.join(" · ")}</p>
      )}

      <p className="mt-0.5 flex items-center gap-2 text-[10px] text-muted-foreground">
        <span className="inline-flex items-center gap-0.5">
          <Star className="size-2.5 text-primary" />
          {video.rating > 0 ? video.rating.toFixed(1) : "—"}
        </span>
        <span>{formatCount(video.views)} views</span>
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
      className={`shrink-0 rounded-full px-3.5 py-1 text-xs font-bold transition active:scale-95 ${
        active
          ? "bg-primary text-white shadow-md shadow-primary/20"
          : muted
            ? "bg-foreground/[0.04] text-foreground/60 hover:bg-foreground/10 hover:text-foreground"
            : "bg-foreground/[0.06] text-foreground/70 hover:bg-foreground/10 hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}

export default MaturePage;
