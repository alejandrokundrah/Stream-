import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useInfiniteQuery, type InfiniteData } from "@tanstack/react-query";
import {
  ChevronDown,
  Compass,
  Flame,
  Gamepad2,
  Lightbulb,
  Library,
  Music,
  Newspaper,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trophy,
  Users,
  Video,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type FormEvent,
} from "react";
import { MobileHeader } from "../components/MobileHeader";
import { ProfileAvatar } from "../components/ProfileAvatar";
import {
  ChannelsNavIcon,
  FollowingIcon,
  HomeNavIcon,
  LibraryNavIcon,
  PlusNavIcon,
} from "../components/videos/NavIcons";
import {
  ChannelAvatar,
  VideoActionSheet,
  VideoCard,
  VideoRow,
  VideoSkeleton,
} from "../components/videos/VideoCards";
import { WatchScreen } from "../components/videos/WatchScreen";
import { triggerHaptic } from "../lib/haptics";
import { useProfiles } from "../lib/profiles-supabase";
import {
  compactNumber,
  fetchPopular,
  searchVideos,
  viewerRegion,
  YoutubeError,
  YT_CATEGORIES,
  YT_DATES,
  YT_SORTS,
  type YtCategory,
  type YtDate,
  type YtPage,
  type YtSort,
  type YtVideo,
} from "../lib/youtube";
import { useChannels, useVideoLibrary } from "../lib/youtube-library";
import { shareVideo } from "../lib/youtube-share";
import { useTranslation } from "../lib/i18n";
import { useCinemaSkin } from "../lib/skin";
import { CinemaBell, CinemaChip, CinemaMessage } from "../components/cinema/CinemaChrome";

export const Route = createFileRoute("/videos")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Videos • STREAM+" },
      { name: "description", content: "Trending and popular videos, powered by YouTube." },
    ],
  }),
  component: VideosPage,
});

type Tab = "home" | "explore" | "channels" | "library";
type ChannelFilter = { id: string; title: string };
type ExploreState = {
  query: string;
  category: YtCategory;
  sort: YtSort;
  date: YtDate;
  channel: ChannelFilter | null;
};

const DEFAULT_EXPLORE: ExploreState = {
  query: "",
  category: "trending",
  // Relevance, not view count: a brand-new upload has few views and would sink below old hits.
  sort: "relevance",
  date: "any",
  channel: null,
};

const CATEGORY_ICONS: Record<YtCategory, LucideIcon> = {
  trending: Flame,
  music: Music,
  gaming: Gamepad2,
  learning: Lightbulb,
  news: Newspaper,
  sports: Trophy,
};

/* --------------------------------- Helpers -------------------------------- */

function uniqueVideos(data: InfiniteData<YtPage> | undefined): YtVideo[] {
  const seen = new Set<string>();
  const all: YtVideo[] = [];
  for (const page of data?.pages ?? []) {
    for (const video of page.videos) {
      if (seen.has(video.id)) continue;
      seen.add(video.id);
      all.push(video);
    }
  }
  return all;
}

/** Calls `fetchNext` when the returned element scrolls near the viewport. */
function useLoadMore(hasNext: boolean, fetching: boolean, fetchNext: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sentinel = ref.current;
    if (!sentinel || !hasNext) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !fetching) fetchNext();
      },
      { rootMargin: "700px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNext, fetching, fetchNext]);
  return ref;
}

function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  const code = error instanceof YoutubeError ? error.code : "failed";
  const text =
    code === "quota"
      ? t("Video requests are at their daily limit. Please try again later.")
      : code === "not_configured"
        ? t("Videos aren’t set up yet.")
        : t("Videos couldn’t be loaded. Check your connection and try again.");
  if (cinema)
    return (
      <div className="pt-6">
        <CinemaMessage title={t("Videos")} text={text} icon={Video} />
        {code !== "not_configured" && (
          <button
            type="button"
            onClick={onRetry}
            className="mx-auto mt-5 flex h-[52px] items-center rounded-full bg-white px-9 text-[17px] font-bold text-black active:scale-95"
          >
            {t("Try again")}
          </button>
        )}
      </div>
    );
  return (
    <div className="flex flex-col items-center px-6 pt-16 text-center">
      <div className="flex size-20 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Video className="size-10" strokeWidth={1.5} />
      </div>
      <p className="mt-5 max-w-xs text-sm text-muted-foreground">{text}</p>
      {code !== "not_configured" && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-6 h-12 rounded-full bg-primary px-8 text-sm font-semibold text-primary-foreground active:scale-95"
        >
          {t("Try again")}
        </button>
      )}
    </div>
  );
}

function EmptyState({
  icon: Icon,
  title,
  text,
}: {
  icon: LucideIcon;
  title: string;
  text?: string;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  if (cinema)
    return (
      <div className="pt-6">
        <CinemaMessage title={t(title)} text={text ? t(text) : undefined} icon={Icon} />
      </div>
    );
  return (
    <div className="flex flex-col items-center px-6 pt-20 text-center">
      <div className="flex size-20 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground/60">
        <Icon className="size-9" strokeWidth={1.5} />
      </div>
      <h3 className="mt-5 font-display text-xl font-bold">{t(title)}</h3>
      {text && <p className="mt-2 max-w-xs text-sm text-muted-foreground">{t(text)}</p>}
    </div>
  );
}

function RoundIconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  return (
    <button
      type="button"
      aria-label={t(label)}
      onClick={() => {
        triggerHaptic("light");
        onClick();
      }}
      className={`flex items-center justify-center rounded-full transition active:scale-90 ${
        cinema ? "size-[52px] bg-white/[0.09]" : "size-11 hover:bg-foreground/[0.06]"
      }`}
    >
      {children}
    </button>
  );
}

/* ----------------------------------- Page ---------------------------------- */

function VideosPage() {
  const { t } = useTranslation();
  const { isKids, activeProfile } = useProfiles();
  const cinema = useCinemaSkin();
  const library = useVideoLibrary(activeProfile?.id);
  const region = useMemo(() => viewerRegion(), []);

  const [tab, setTab] = useState<Tab>("home");
  const [watching, setWatching] = useState<YtVideo | null>(null);
  const [menuVideo, setMenuVideo] = useState<YtVideo | null>(null);
  const [explore, setExplore] = useState<ExploreState>(DEFAULT_EXPLORE);
  const [focusSearch, setFocusSearch] = useState(0);

  const openVideo = useCallback((video: YtVideo) => {
    triggerHaptic("medium");
    setMenuVideo(null);
    setWatching(video);
  }, []);

  const openChannel = useCallback((channel: ChannelFilter) => {
    triggerHaptic("selection");
    setWatching(null);
    setExplore({ ...DEFAULT_EXPLORE, sort: "date", channel });
    setTab("explore");
  }, []);

  const startSearch = useCallback(() => {
    triggerHaptic("light");
    setTab("explore");
    setFocusSearch((value) => value + 1);
  }, []);

  if (isKids) {
    return (
      <div
        className={`grid min-h-screen place-items-center px-6 text-center ${
          cinema ? "force-dark bg-black text-white" : "app-canvas text-foreground"
        }`}
      >
        <div>
          <div className="mx-auto flex size-20 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Video className="size-10" strokeWidth={1.5} />
          </div>
          <h1 className="mt-5 font-display text-2xl font-bold">
            {t("Not available in Kids Mode")}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("Videos from YouTube aren’t shown on Kids profiles.")}
          </p>
          <Link
            to="/kids"
            className={`mt-6 inline-flex items-center rounded-full font-semibold active:scale-95 ${
              cinema
                ? "h-[52px] bg-white px-9 text-[17px] font-bold text-black"
                : "h-12 bg-primary px-6 text-sm text-primary-foreground"
            }`}
          >
            {t("Back to Kids")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen pb-32 desk:pb-12 ${
        cinema
          ? "cinema-settings force-dark bg-black text-white fade-up"
          : "app-canvas text-foreground"
      }`}
    >
      <div className="hidden desk:block">
        <MobileHeader />
      </div>

      <main className="mx-auto max-w-2xl desk:max-w-none desk:px-3">
        <DeskTabs tab={tab} onTab={setTab} onSearch={startSearch} />
        {tab === "home" && (
          <HomeTab
            region={region}
            profile={activeProfile}
            onOpen={openVideo}
            onMenu={setMenuVideo}
            onOpenChannel={openChannel}
            onSearch={startSearch}
            onFollowing={() => setTab("channels")}
          />
        )}
        {tab === "explore" && (
          <ExploreTab
            region={region}
            state={explore}
            setState={setExplore}
            focusSignal={focusSearch}
            onOpen={openVideo}
            onMenu={setMenuVideo}
          />
        )}
        {tab === "channels" && <ChannelsTab library={library} onOpenChannel={openChannel} />}
        {tab === "library" && (
          <LibraryTab library={library} onOpen={openVideo} onMenu={setMenuVideo} />
        )}
      </main>

      <BottomBar tab={tab} onTab={setTab} onPlus={startSearch} />

      <VideoActionSheet
        video={menuVideo}
        saved={menuVideo ? library.isSaved(menuVideo.id) : false}
        onClose={() => setMenuVideo(null)}
        onToggleSaved={library.toggleSaved}
        onShare={(video) => void shareVideo(video)}
        onOpenChannel={(video) => openChannel({ id: video.channelId, title: video.channelTitle })}
      />

      {watching && (
        <WatchScreen
          initial={watching}
          region={region}
          library={library}
          onClose={() => setWatching(null)}
          onOpenChannel={openChannel}
        />
      )}
    </div>
  );
}

/* --------------------------------- Bottom bar ------------------------------ */

type NavIcon = ComponentType<{ className?: string; strokeWidth?: number }>;

const TABS: { id: Tab; label: string; icon: NavIcon }[] = [
  { id: "home", label: "Home", icon: HomeNavIcon },
  { id: "explore", label: "Explore", icon: Compass },
  { id: "channels", label: "Channels", icon: ChannelsNavIcon },
  { id: "library", label: "Library", icon: LibraryNavIcon },
];

/* ----------------------------- Desktop / TV tab row ------------------------- */

/**
 * On desktop and TV the four Videos sections live in a row of labelled pills at the top of the
 * page instead of the phone's bottom bar (a floating dock over a wide video grid looked wrong).
 */
function DeskTabs({
  tab,
  onTab,
  onSearch,
}: {
  tab: Tab;
  onTab: (tab: Tab) => void;
  onSearch: () => void;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  return (
    <nav
      aria-label={t("Videos sections")}
      className="hidden items-center gap-3 px-5 pb-5 pt-2 desk:flex"
    >
      {TABS.map((entry) => {
        const active = tab === entry.id;
        const Icon = entry.icon;
        return (
          <button
            key={entry.id}
            type="button"
            aria-current={active ? "page" : undefined}
            onClick={() => {
              onTab(entry.id);
              window.scrollTo({ top: 0 });
            }}
            className={`inline-flex min-h-11 items-center gap-2.5 rounded-full px-5 text-[0.9375rem] font-semibold transition-colors ${
              active
                ? cinema
                  ? "bg-white text-black"
                  : "bg-foreground text-background"
                : "bg-foreground/[0.08] text-foreground/75 hover:bg-foreground/[0.14] hover:text-foreground"
            }`}
          >
            <Icon className="size-5" strokeWidth={active ? 2.1 : 1.8} />
            {t(entry.label)}
          </button>
        );
      })}
      <button
        type="button"
        onClick={onSearch}
        className={`ml-auto inline-flex min-h-11 items-center gap-2.5 rounded-full px-5 text-[0.9375rem] font-semibold transition hover:opacity-90 ${
          cinema ? "bg-white text-black" : "bg-primary text-primary-foreground"
        }`}
      >
        <Search className="size-5" strokeWidth={2} />
        {t("Search videos")}
      </button>
    </nav>
  );
}

function BottomBar({
  tab,
  onTab,
  onPlus,
}: {
  tab: Tab;
  onTab: (tab: Tab) => void;
  onPlus: () => void;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  const item = (entry: (typeof TABS)[number]) => {
    const active = tab === entry.id;
    const Icon = entry.icon;
    return (
      <li key={entry.id}>
        <button
          type="button"
          aria-current={active ? "page" : undefined}
          onClick={() => {
            triggerHaptic("selection");
            onTab(entry.id);
          }}
          aria-label={t(entry.label)}
          className={`group relative mx-auto flex h-12 w-16 items-center justify-center rounded-2xl transition-colors active:scale-90 ${
            active
              ? cinema
                ? "text-white"
                : "text-primary"
              : cinema
                ? "text-white/40 hover:text-white/70"
                : "text-foreground/45 hover:text-foreground/70"
          }`}
        >
          <Icon className="size-[26px]" strokeWidth={active ? 2.1 : 1.7} />
          <span
            aria-hidden="true"
            className={`absolute bottom-0 h-[3px] w-7 rounded-full transition-all duration-200 ${
              cinema ? "bg-white" : "bg-primary"
            } ${active ? "scale-x-100 opacity-100" : "scale-x-0 opacity-0"}`}
          />
        </button>
      </li>
    );
  };

  return (
    <nav
      aria-label={t("Videos navigation")}
      className={`fixed inset-x-0 bottom-0 z-40 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-xl desk:hidden ${
        cinema
          ? "rounded-t-[34px] border-t border-white/10 bg-[#101010]/95 shadow-[0_-12px_40px_-12px_rgba(0,0,0,0.9)]"
          : "border-t border-border bg-surface/95 shadow-[0_-8px_24px_-16px_rgba(20,20,43,0.25)]"
      }`}
    >
      <div className="relative mx-auto max-w-md px-4 pt-2">
        <ul className="grid grid-cols-5 items-center">
          {item(TABS[0]!)}
          {item(TABS[1]!)}
          <li aria-hidden="true" />
          {item(TABS[2]!)}
          {item(TABS[3]!)}
        </ul>
        <button
          type="button"
          aria-label={t("Start a search")}
          onClick={onPlus}
          className={`absolute left-1/2 top-0 flex size-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full transition active:scale-90 ${
            cinema
              ? "bg-white text-black shadow-lg shadow-black/60 ring-4 ring-[#101010]"
              : "bg-primary text-primary-foreground shadow-lg shadow-primary/40 ring-4 ring-surface"
          }`}
        >
          <PlusNavIcon className="size-8" />
        </button>
      </div>
    </nav>
  );
}

/* ------------------------------------ Home --------------------------------- */

/** The "Videos" title: tapping it glows briefly, then returns to the main homepage. */
function VideosHomeButton() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const cinema = useCinemaSkin();
  const [glowing, setGlowing] = useState(false);

  return (
    <button
      type="button"
      aria-label={t("Videos, back to home")}
      onClick={() => {
        triggerHaptic("light");
        setGlowing(true);
        window.setTimeout(() => void navigate({ to: "/" }), 280);
      }}
      className={`rounded-lg px-1 font-display font-extrabold tracking-tight transition active:scale-95 desk:text-4xl ${
        cinema ? "text-[30px]" : "text-2xl"
      } ${glowing ? "title-glow" : ""}`}
    >
      {t("Videos")}
    </button>
  );
}

function HomeTab({
  region,
  profile,
  onOpen,
  onMenu,
  onOpenChannel,
  onSearch,
  onFollowing,
}: {
  region: string;
  profile: ReturnType<typeof useProfiles>["activeProfile"];
  onOpen: (video: YtVideo) => void;
  onMenu: (video: YtVideo) => void;
  onOpenChannel: (channel: ChannelFilter) => void;
  onSearch: () => void;
  onFollowing: () => void;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  const [category, setCategory] = useState<YtCategory>("trending");

  const query = useInfiniteQuery({
    queryKey: ["yt-popular", category, region],
    queryFn: ({ pageParam }) => fetchPopular(category, pageParam, region),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextPageToken,
    staleTime: 1000 * 60 * 10,
  });

  const videos = useMemo(() => uniqueVideos(query.data), [query.data]);
  const channels = useChannels(videos);
  const loadMoreRef = useLoadMore(
    Boolean(query.hasNextPage),
    query.isFetchingNextPage,
    () => void query.fetchNextPage(),
  );

  const stories = useMemo(() => {
    const seen = new Map<string, string>();
    for (const video of videos)
      if (!seen.has(video.channelId)) seen.set(video.channelId, video.channelTitle);
    return [...seen].slice(0, 12);
  }, [videos]);

  return (
    <>
      <header className="flex items-center gap-1 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] desk:px-3 desk:pt-6">
        <h1 className="flex-1 pl-2 desk:pl-0">
          <VideosHomeButton />
        </h1>
        <span className="contents desk:hidden">
          <RoundIconButton label={t("Search videos")} onClick={onSearch}>
            <Search className="size-6" strokeWidth={1.8} />
          </RoundIconButton>
        </span>
        {cinema && (
          <span className="desk:hidden">
            <CinemaBell />
          </span>
        )}
        <Link
          to="/profile"
          aria-label={t("Profile")}
          className="ml-1 mr-1 active:scale-90 desk:hidden"
        >
          <ProfileAvatar profile={profile} className="size-10 rounded-full" />
        </Link>
      </header>

      <div className="no-scrollbar mt-4 flex gap-4 overflow-x-auto px-4 [scrollbar-width:none]">
        <button
          type="button"
          onClick={() => {
            triggerHaptic("selection");
            onFollowing();
          }}
          className="flex w-[72px] shrink-0 flex-col items-center gap-2 active:scale-95"
        >
          <span className="relative flex size-[72px] items-center justify-center rounded-full bg-foreground/[0.07] text-foreground/60">
            <FollowingIcon className="size-8" strokeWidth={2} />
            <span
              className={`absolute -bottom-0.5 -right-0.5 flex size-6 items-center justify-center rounded-full ${
                cinema ? "bg-white text-black" : "bg-primary text-primary-foreground"
              }`}
            >
              <Plus className="size-4" strokeWidth={2.6} />
            </span>
          </span>
          <span className="w-full truncate text-center text-[13px] text-foreground/80">
            {t("Following")}
          </span>
        </button>
        {stories.map(([id, title]) => (
          <button
            key={id}
            type="button"
            onClick={() => onOpenChannel({ id, title })}
            className="flex w-[72px] shrink-0 flex-col items-center gap-2 active:scale-95"
          >
            <ChannelAvatar
              channel={channels.get(id)}
              name={title}
              className="size-[72px] text-xl"
            />
            <span className="w-full truncate text-center text-[13px] text-foreground/80">
              {title}
            </span>
          </button>
        ))}
      </div>

      {cinema ? (
        <div className="no-scrollbar mt-5 flex gap-2.5 overflow-x-auto px-5 [scrollbar-width:none]">
          {YT_CATEGORIES.map((entry) => (
            <CinemaChip
              key={entry.id}
              active={category === entry.id}
              onClick={() => setCategory(entry.id)}
            >
              {entry.id === "trending" ? t("All") : t(entry.label)}
            </CinemaChip>
          ))}
        </div>
      ) : (
        <div className="no-scrollbar mt-5 flex gap-1 overflow-x-auto px-3 [scrollbar-width:none]">
          {YT_CATEGORIES.map((entry) => (
            <button
              key={entry.id}
              type="button"
              aria-pressed={category === entry.id}
              onClick={() => {
                triggerHaptic("selection");
                setCategory(entry.id);
              }}
              className={`shrink-0 rounded-xl px-4 py-2.5 text-[15px] font-semibold transition active:scale-95 desk:rounded-full desk:px-6 desk:text-base ${
                category === entry.id
                  ? "bg-foreground/10 text-foreground desk:bg-primary desk:text-primary-foreground"
                  : "text-foreground/55 hover:text-foreground desk:bg-foreground/[0.08] desk:text-foreground/80 desk:hover:bg-foreground/[0.14]"
              }`}
            >
              {entry.id === "trending" ? t("All") : t(entry.label)}
            </button>
          ))}
        </div>
      )}

      <div className="mt-5 px-4">
        {query.isLoading && <VideoSkeleton count={3} />}
        {query.isError && videos.length === 0 && (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
        {!query.isLoading && !query.isError && videos.length === 0 && (
          <EmptyState icon={Video} title={t("No videos here yet")} text="Try another category." />
        )}
        <div className="space-y-8 desk:grid desk:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] desk:gap-x-5 desk:gap-y-9 desk:space-y-0">
          {videos.map((video) => (
            <VideoCard
              key={video.id}
              video={video}
              channel={channels.get(video.channelId)}
              onOpen={onOpen}
              onMenu={onMenu}
            />
          ))}
        </div>
        <div ref={loadMoreRef} className="h-10" />
        {query.isFetchingNextPage && <VideoSkeleton count={1} />}
      </div>
    </>
  );
}

/* ----------------------------------- Explore ------------------------------- */

const DATE_DAYS: Record<YtDate, number> = { any: 0, today: 1, week: 7, month: 30, year: 365 };

function ExploreTab({
  region,
  state,
  setState,
  focusSignal,
  onOpen,
  onMenu,
}: {
  region: string;
  state: ExploreState;
  setState: (next: ExploreState) => void;
  focusSignal: number;
  onOpen: (video: YtVideo) => void;
  onMenu: (video: YtVideo) => void;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  const [draft, setDraft] = useState(state.query);
  const [filtersOpen, setFiltersOpen] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => setDraft(state.query), [state.query]);
  useEffect(() => {
    if (focusSignal > 0) inputRef.current?.focus();
  }, [focusSignal]);

  const searching = Boolean(state.query.trim() || state.channel);

  const query = useInfiniteQuery({
    queryKey: searching
      ? [
          "yt-search",
          state.query.trim(),
          state.channel?.id ?? "",
          state.category,
          state.sort,
          state.date,
          region,
        ]
      : ["yt-popular", state.category, region],
    queryFn: ({ pageParam }) =>
      searching
        ? searchVideos(state.query, {
            sort: state.sort,
            date: state.date,
            pageToken: pageParam,
            region,
            kids: false,
            category: state.category === "trending" ? undefined : state.category,
            channelId: state.channel?.id,
          })
        : fetchPopular(state.category, pageParam, region),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextPageToken,
    staleTime: 1000 * 60 * 10,
  });

  const videos = useMemo(() => {
    const all = uniqueVideos(query.data);
    // Searches are filtered and ordered by YouTube; the popular list is done here.
    if (searching) return all;
    const days = DATE_DAYS[state.date];
    const cutoff = days ? Date.now() - days * 86_400_000 : 0;
    const filtered = all.filter((video) => Date.parse(video.publishedAt) >= cutoff);
    if (state.sort === "viewCount")
      return [...filtered].sort((a, b) => (b.views ?? 0) - (a.views ?? 0));
    if (state.sort === "date")
      return [...filtered].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
    if (state.sort === "rating")
      return [...filtered].sort((a, b) => (b.likes ?? 0) - (a.likes ?? 0));
    return filtered;
  }, [query.data, searching, state.date, state.sort]);

  const loadMoreRef = useLoadMore(
    Boolean(query.hasNextPage),
    query.isFetchingNextPage,
    () => void query.fetchNextPage(),
  );

  const changed =
    state.query !== "" ||
    state.channel !== null ||
    state.category !== DEFAULT_EXPLORE.category ||
    state.sort !== DEFAULT_EXPLORE.sort ||
    state.date !== DEFAULT_EXPLORE.date;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    triggerHaptic("light");
    inputRef.current?.blur();
    setState({ ...state, query: draft.trim() });
  };

  const selectClass = "absolute inset-0 size-full cursor-pointer opacity-0";

  return (
    <>
      <header className="flex min-h-11 items-center justify-end px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <h1 className="sr-only">{t("Explore")}</h1>
        {changed ? (
          <RoundIconButton
            label={t("Reset search and filters")}
            onClick={() => {
              setDraft("");
              setState(DEFAULT_EXPLORE);
            }}
          >
            <RotateCcw className="size-5" strokeWidth={1.8} />
          </RoundIconButton>
        ) : null}
      </header>

      <div className="mt-4 flex gap-3 px-5">
        <form
          onSubmit={submit}
          role="search"
          className={`flex h-14 min-w-0 flex-1 items-center gap-3 rounded-full px-5 ${
            cinema
              ? "bg-white/[0.09] focus-within:ring-2 focus-within:ring-white/60"
              : "border border-foreground/15 bg-surface focus-within:border-primary"
          }`}
        >
          <Search className="size-6 shrink-0 text-foreground/70" strokeWidth={1.7} />
          <input
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={t("Search videos…")}
            aria-label={t("Search videos")}
            enterKeyHint="search"
            maxLength={100}
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
          {draft && (
            <button
              type="button"
              aria-label={t("Clear search")}
              onClick={() => {
                setDraft("");
                setState({ ...state, query: "" });
                inputRef.current?.focus();
              }}
              className="rounded-full p-1 text-foreground/50 hover:text-foreground"
            >
              <X className="size-5" />
            </button>
          )}
        </form>
        <button
          type="button"
          aria-label={t("Filters")}
          aria-pressed={filtersOpen}
          onClick={() => {
            triggerHaptic("selection");
            setFiltersOpen((open) => !open);
          }}
          className={`flex size-14 shrink-0 items-center justify-center rounded-full transition active:scale-95 ${
            cinema
              ? filtersOpen
                ? "bg-white text-black"
                : "bg-white/[0.09] text-white"
              : `border ${filtersOpen ? "border-primary text-primary" : "border-foreground/15"}`
          }`}
        >
          <SlidersHorizontal className="size-6" strokeWidth={1.7} />
        </button>
      </div>

      {cinema ? (
        <div className="no-scrollbar mt-5 flex gap-2.5 overflow-x-auto px-5 [scrollbar-width:none]">
          {YT_CATEGORIES.map((entry) => (
            <CinemaChip
              key={entry.id}
              active={state.category === entry.id}
              onClick={() => setState({ ...state, category: entry.id })}
            >
              {t(entry.label)}
            </CinemaChip>
          ))}
        </div>
      ) : (
        <div className="no-scrollbar mt-5 flex gap-1 overflow-x-auto px-3 [scrollbar-width:none]">
          {YT_CATEGORIES.map((entry) => {
            const Icon = CATEGORY_ICONS[entry.id];
            const active = state.category === entry.id;
            return (
              <button
                key={entry.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  triggerHaptic("selection");
                  setState({ ...state, category: entry.id });
                }}
                className={`relative flex shrink-0 items-center gap-2 px-3 py-2.5 text-[15px] font-semibold transition active:scale-95 ${
                  active ? "text-foreground" : "text-foreground/50"
                }`}
              >
                <Icon className={`size-5 ${active ? "text-primary" : ""}`} strokeWidth={1.8} />
                {t(entry.label)}
                {active && (
                  <span className="absolute inset-x-3 -bottom-0.5 h-[3px] rounded-full bg-primary" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {filtersOpen && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 text-sm text-muted-foreground">
          <label className="relative flex items-center gap-2">
            {t("Date:")}
            <span
              className={`flex items-center gap-1 font-medium text-foreground ${
                cinema ? "rounded-full bg-white/[0.09] px-4 py-2 text-white" : ""
              }`}
            >
              {t(YT_DATES.find((entry) => entry.id === state.date)?.label ?? "")}
              <ChevronDown className="size-4" />
            </span>
            <select
              aria-label={t("Date")}
              value={state.date}
              onChange={(event) => setState({ ...state, date: event.target.value as YtDate })}
              className={selectClass}
            >
              {YT_DATES.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {t(entry.label)}
                </option>
              ))}
            </select>
          </label>
          <label className="relative flex items-center gap-2">
            {t("Sort by:")}
            <span
              className={`flex items-center gap-1 font-medium text-foreground ${
                cinema ? "rounded-full bg-white/[0.09] px-4 py-2 text-white" : ""
              }`}
            >
              {t(YT_SORTS.find((entry) => entry.id === state.sort)?.label ?? "")}
              <ChevronDown className="size-4" />
            </span>
            <select
              aria-label={t("Sort by")}
              value={state.sort}
              onChange={(event) => setState({ ...state, sort: event.target.value as YtSort })}
              className={selectClass}
            >
              {YT_SORTS.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {t(entry.label)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {state.channel && (
        <div className="mt-4 px-4">
          <span className="inline-flex max-w-full items-center gap-2 rounded-full bg-foreground/10 py-1.5 pl-4 pr-2 text-sm font-medium">
            <span className="truncate">{state.channel.title}</span>
            <button
              type="button"
              aria-label={t("Remove channel filter")}
              onClick={() => setState({ ...state, channel: null })}
              className="flex size-6 items-center justify-center rounded-full hover:bg-foreground/10"
            >
              <X className="size-4" />
            </button>
          </span>
        </div>
      )}

      <div className="mt-5 px-4">
        {query.isLoading && <VideoSkeleton rows count={6} />}
        {query.isError && videos.length === 0 && (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
        {!query.isLoading && !query.isError && videos.length === 0 && (
          <EmptyState
            icon={Search}
            title={t("No videos found")}
            text="Try a different search, date or category."
          />
        )}
        <div className="space-y-5 desk:grid desk:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] desk:gap-x-5 desk:gap-y-9 desk:space-y-0">
          {videos.map((video) => (
            <VideoRow key={video.id} video={video} onOpen={onOpen} onMenu={onMenu} />
          ))}
        </div>
        <div ref={loadMoreRef} className="h-10" />
        {query.isFetchingNextPage && <VideoSkeleton rows count={2} />}
      </div>
    </>
  );
}

/* ---------------------------------- Channels ------------------------------- */

function ChannelsTab({
  library,
  onOpenChannel,
}: {
  library: ReturnType<typeof useVideoLibrary>;
  onOpenChannel: (channel: ChannelFilter) => void;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  return (
    <>
      <header className="px-5 pt-[max(1rem,env(safe-area-inset-top))]">
        <h1
          className={`font-display font-extrabold tracking-tight desk:text-4xl ${cinema ? "text-[30px]" : "text-2xl"}`}
        >
          {t("Channels")}
        </h1>
      </header>
      <div className="mt-4 px-4">
        {library.channels.length === 0 ? (
          <EmptyState
            icon={Users}
            title={t("No channels yet")}
            text="Follow a channel from a video and it will show up here."
          />
        ) : (
          <ul className="space-y-2 desk:grid desk:grid-cols-[repeat(auto-fill,minmax(22rem,1fr))] desk:gap-4 desk:space-y-0">
            {library.channels.map((channel) => (
              <li
                key={channel.id}
                className={`flex items-center gap-3 p-3 ${
                  cinema ? "rounded-[28px] bg-[#121212]" : "card-soft rounded-2xl"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onOpenChannel({ id: channel.id, title: channel.title })}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left active:scale-[0.99]"
                >
                  <ChannelAvatar channel={channel} name={channel.title} className="size-12" />
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-semibold">
                      {channel.title}
                    </span>
                    {channel.subscribers !== undefined && (
                      <span className="block text-xs text-muted-foreground">
                        {t("{count} subscribers", { count: compactNumber(channel.subscribers) })}
                      </span>
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic("light");
                    library.toggleFollow(channel);
                  }}
                  className={`shrink-0 rounded-full px-4 text-sm font-semibold active:scale-95 ${
                    cinema ? "h-10 bg-white/[0.12] text-white" : "h-9 border border-foreground/20"
                  }`}
                >
                  {t("Following")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

/* ----------------------------------- Library ------------------------------- */

type LibrarySection = "saved" | "liked" | "history";

function LibraryTab({
  library,
  onOpen,
  onMenu,
}: {
  library: ReturnType<typeof useVideoLibrary>;
  onOpen: (video: YtVideo) => void;
  onMenu: (video: YtVideo) => void;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  const [section, setSection] = useState<LibrarySection>("saved");
  const items = library[section];
  const sections: { id: LibrarySection; label: string }[] = [
    { id: "saved", label: "Saved" },
    { id: "liked", label: "Liked" },
    { id: "history", label: "History" },
  ];

  return (
    <>
      <header className="flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))]">
        <h1
          className={`font-display font-extrabold tracking-tight desk:text-4xl ${
            cinema ? "text-[30px]" : "text-2xl"
          }`}
        >
          {t("Library")}
        </h1>
        {section === "history" && items.length > 0 && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic("medium");
              library.clearHistory();
            }}
            className={`text-sm font-semibold active:scale-95 ${cinema ? "text-white/70" : "text-primary"}`}
          >
            {t("Clear history")}
          </button>
        )}
      </header>

      {cinema ? (
        <div className="mt-4 flex gap-2.5 px-5">
          {sections.map((entry) => (
            <CinemaChip
              key={entry.id}
              active={section === entry.id}
              onClick={() => setSection(entry.id)}
            >
              {t(entry.label)}
            </CinemaChip>
          ))}
        </div>
      ) : (
        <div className="mt-4 flex gap-2 px-4">
          {sections.map((entry) => (
            <button
              key={entry.id}
              type="button"
              aria-pressed={section === entry.id}
              onClick={() => {
                triggerHaptic("selection");
                setSection(entry.id);
              }}
              className={`rounded-full px-5 py-2 text-sm font-semibold transition active:scale-95 ${
                section === entry.id
                  ? "bg-foreground text-background"
                  : "bg-foreground/[0.07] text-foreground/70"
              }`}
            >
              {t(entry.label)}
            </button>
          ))}
        </div>
      )}

      <div className="mt-5 px-4">
        {items.length === 0 ? (
          <EmptyState
            icon={Library}
            title={
              section === "saved"
                ? "Nothing saved yet"
                : section === "liked"
                  ? "No liked videos yet"
                  : "No watch history yet"
            }
            text={
              section === "history"
                ? "Videos you watch will show up here."
                : "Use the buttons under a video to add it here."
            }
          />
        ) : (
          <div className="space-y-5 desk:grid desk:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] desk:gap-x-5 desk:gap-y-9 desk:space-y-0">
            {items.map((video) => (
              <VideoRow
                key={video.id}
                video={video}
                onOpen={onOpen}
                onMenu={onMenu}
                detail={video.channelTitle}
              />
            ))}
          </div>
        )}
      </div>
    </>
  );
}
