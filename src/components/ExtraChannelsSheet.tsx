import { useCallback, useEffect, useMemo, useState } from "react";
import { Capacitor } from "@capacitor/core";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Heart,
  Search,
  Tv,
  X,
} from "lucide-react";
import { DADDY_CHANNELS, daddyStreamUrl, type DaddyChannel } from "../lib/daddy-channels";
import { openExternal } from "../lib/external-link";
import { registerOverlayClose } from "../lib/overlay";
import { triggerHaptic } from "../lib/haptics";
import { requireSignIn } from "../lib/auth-gate";
import {
  addToLiveFavorites,
  loadLiveFavorites,
  removeFromLiveFavorites,
} from "../lib/library-supabase";
import { useTranslation } from "../lib/i18n";
import { useCinemaSkinAnywhere as useCinemaSkin } from "../lib/skin";
import { CinemaChip } from "./cinema/CinemaChrome";
import { EmbeddedPlayerFrame } from "./EmbeddedPlayerFrame";

const PAGE = 120;
/** Favorites share the account's live-channel favorites table; these ids keep them apart. */
const FAV_PREFIX = "daddy:";
const favId = (channel: DaddyChannel) => `${FAV_PREFIX}${channel.id}`;

/** Letters and digits only, lower case and without accents, so "beIN Sports" matches "bein sport". */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

type Props = {
  /** Whether 18+ channels may be listed (the profile's own adult-content rule). */
  allowAdult: boolean;
  close: () => void;
};

function ExtraChannelsSheetInner({ allowAdult, close }: Props) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [visible, setVisible] = useState(PAGE);
  const [playing, setPlaying] = useState<DaddyChannel | null>(null);
  const [tab, setTab] = useState<"all" | "favorites">("all");
  const [favorites, setFavorites] = useState<Set<number>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const isNative = Capacitor.isNativePlatform();
  const cinema = useCinemaSkin();

  const refreshFavorites = useCallback(async () => {
    try {
      const result = await loadLiveFavorites();
      if (result.status !== "ready") return;
      setFavorites(
        new Set(
          result.items
            .filter((entry) => entry.channelId.startsWith(FAV_PREFIX))
            .map((entry) => Number(entry.channelId.slice(FAV_PREFIX.length)))
            .filter(Number.isInteger),
        ),
      );
    } catch {
      // Favorites just stay as they were; the channels still play.
    }
  }, []);

  useEffect(() => {
    void refreshFavorites();
    window.addEventListener("streamplus:library-changed", refreshFavorites);
    return () => window.removeEventListener("streamplus:library-changed", refreshFavorites);
  }, [refreshFavorites]);

  const toggleFavorite = async (channel: DaddyChannel) => {
    triggerHaptic("selection");
    const was = favorites.has(channel.id);
    const apply = (on: boolean) =>
      setFavorites((current) => {
        const next = new Set(current);
        if (on) next.add(channel.id);
        else next.delete(channel.id);
        return next;
      });
    apply(!was); // instant; undone below if saving fails
    try {
      const ok = was
        ? await removeFromLiveFavorites(favId(channel))
        : await addToLiveFavorites({
            channelId: favId(channel),
            channelName: channel.name,
            channelUrl: daddyStreamUrl(channel.id),
            channelCategories: ["Extra"],
          });
      if (!ok) throw new Error("not saved");
      setNotice(was ? t("Removed from favorites") : t("Added to favorites"));
    } catch {
      apply(was);
      setNotice(t("This channel favorite could not be saved. Please try again."));
    }
  };

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 2200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const channels = useMemo(
    () => DADDY_CHANNELS.filter((channel) => allowAdult || !channel.adult),
    [allowAdult],
  );
  const favoriteCount = useMemo(
    () => channels.filter((channel) => favorites.has(channel.id)).length,
    [channels, favorites],
  );
  const filtered = useMemo(() => {
    const needle = fold(query);
    const pool = tab === "favorites" ? channels.filter((c) => favorites.has(c.id)) : channels;
    return needle ? pool.filter((channel) => fold(channel.name).includes(needle)) : pool;
  }, [channels, query, tab, favorites]);

  useEffect(() => setVisible(PAGE), [query, tab]);

  // Back closes the player first, then the list.
  useEffect(() => {
    registerOverlayClose(() => (playing ? setPlaying(null) : close()));
    return () => registerOverlayClose(null);
  }, [playing, close]);

  const index = playing ? filtered.findIndex((channel) => channel.id === playing.id) : -1;
  const step = (by: number) => {
    const next = filtered[index + by];
    if (next) {
      triggerHaptic("selection");
      setPlaying(next);
    }
  };

  const round = cinema
    ? "flex size-10 shrink-0 items-center justify-center rounded-full bg-white/[0.09] text-white transition active:scale-90 disabled:opacity-30"
    : "flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground/10 text-foreground transition active:scale-90 disabled:opacity-30";
  const heartOn = cinema ? "fill-[#e5192d] text-[#e5192d]" : "fill-primary text-primary";
  const heartOff = cinema ? "text-white/60" : "text-foreground/60";
  const toast = cinema ? "bg-white text-black" : "bg-foreground text-background";

  if (playing) {
    const url = daddyStreamUrl(playing.id);
    return (
      <div
        className="force-dark fixed inset-0 z-[70] flex flex-col bg-black"
        role="dialog"
        aria-modal="true"
        aria-label={playing.name}
      >
        <header
          className={`flex shrink-0 items-center gap-2 border-b px-3.5 py-2.5 pt-[max(0.65rem,env(safe-area-inset-top))] ${
            cinema ? "border-white/10 bg-black" : "border-foreground/10 bg-background"
          }`}
        >
          <button
            type="button"
            onClick={() => setPlaying(null)}
            className={round}
            aria-label={t("Back to channels")}
          >
            <ChevronDown className="size-5" />
          </button>
          <h2 className="min-w-0 flex-1 truncate font-display text-sm font-bold text-foreground desk:text-lg">
            {playing.name}
          </h2>
          <button
            type="button"
            onClick={() => step(-1)}
            disabled={index <= 0}
            className={round}
            aria-label={t("Previous channel")}
          >
            <ChevronLeft className="size-5" />
          </button>
          <button
            type="button"
            onClick={() => step(1)}
            disabled={index < 0 || index >= filtered.length - 1}
            className={round}
            aria-label={t("Next channel")}
          >
            <ChevronRight className="size-5" />
          </button>
          <button
            type="button"
            onClick={() => void toggleFavorite(playing)}
            aria-pressed={favorites.has(playing.id)}
            className={round}
            aria-label={
              favorites.has(playing.id) ? t("Remove from favorites") : t("Add to favorites")
            }
          >
            <Heart className={`size-4 ${favorites.has(playing.id) ? heartOn : ""}`} />
          </button>
          <button
            type="button"
            onClick={() => void openExternal(url)}
            className={round}
            aria-label={t("Open stream in browser")}
          >
            <ExternalLink className="size-4" />
          </button>
        </header>
        {notice && (
          <p
            role="status"
            className={`pointer-events-none absolute inset-x-0 bottom-6 z-10 mx-auto w-fit rounded-full px-4 py-2 text-sm font-semibold shadow-lg ${toast}`}
          >
            {notice}
          </p>
        )}
        <div className="flex min-h-0 flex-1 items-center justify-center bg-black">
          <div className="relative aspect-video h-auto max-h-full w-full max-w-full">
            {isNative ? (
              <div className="absolute inset-0 flex items-center justify-center p-5">
                <div className="w-full max-w-sm rounded-3xl border border-foreground/10 bg-surface p-6 text-center shadow-2xl">
                  <h3 className="font-display text-lg font-bold text-foreground">
                    {t("Continue in browser")}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-foreground/60">
                    {t(
                      "This live provider does not allow playback inside Android’s embedded web view. Opening it in your browser is required for the player controls to work.",
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => void openExternal(url)}
                    className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-white active:scale-[0.98]"
                  >
                    <ExternalLink className="size-4" />
                    {t("Open live match")}
                  </button>
                </div>
              </div>
            ) : (
              <EmbeddedPlayerFrame
                key={playing.id}
                src={url}
                title={playing.name}
                className="absolute inset-0 size-full border-0"
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`fixed inset-0 z-[70] flex flex-col ${
        cinema ? "bg-black text-white" : "bg-background text-foreground"
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={t("More live channels")}
    >
      {cinema ? (
        <header className="shrink-0 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <div className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center px-5 pb-4 pt-2">
            <button
              type="button"
              onClick={close}
              aria-label={t("Close")}
              className="flex size-[52px] items-center justify-center rounded-full bg-white/[0.09] transition active:scale-90"
            >
              <ChevronLeft className="size-7" strokeWidth={2.2} />
            </button>
            <div className="min-w-0 text-center">
              <h2 className="truncate text-[28px] font-bold leading-tight tracking-tight">
                {t("More Live Channels")}
              </h2>
              <p className="text-[13px] text-white/50">
                {t("{count} channels", { count: channels.length })}
              </p>
            </div>
            <span aria-hidden="true" />
          </div>
        </header>
      ) : (
        <header className="flex shrink-0 items-center gap-3 px-5 pb-3 pt-[max(1rem,env(safe-area-inset-top))] desk:px-10 desk:pt-8">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-xl font-extrabold desk:text-3xl">
              {t("More Live Channels")}
            </h2>
            <p className="text-xs text-muted-foreground desk:text-sm">
              {t("{count} channels", { count: channels.length })}
            </p>
          </div>
          <button type="button" onClick={close} className={round} aria-label={t("Close")}>
            <X className="size-5" />
          </button>
        </header>
      )}

      <div className="shrink-0 px-5 pb-3 desk:px-10">
        <label
          className={`flex items-center gap-3 rounded-full px-5 ${
            cinema
              ? "h-[52px] bg-white/[0.09] transition focus-within:bg-white/[0.14]"
              : "h-12 border border-foreground/15 bg-surface focus-within:border-primary desk:h-14"
          }`}
        >
          <Search
            className={`size-5 shrink-0 ${cinema ? "text-white/80" : "text-foreground/70"}`}
            strokeWidth={1.7}
          />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Search channels…")}
            aria-label={t("Search channels…")}
            className={`min-w-0 flex-1 bg-transparent text-base outline-none ${
              cinema ? "placeholder:text-white/55" : "placeholder:text-muted-foreground"
            }`}
          />
        </label>
      </div>

      <div className="flex shrink-0 gap-2 px-5 pb-3 desk:px-10">
        {(
          [
            ["all", t("All Channels")],
            ["favorites", `${t("My Favorites")} (${favoriteCount})`],
          ] as const
        ).map(([value, label]) =>
          cinema ? (
            <CinemaChip key={value} active={tab === value} onClick={() => setTab(value)}>
              {label}
            </CinemaChip>
          ) : (
            <button
              key={value}
              type="button"
              aria-pressed={tab === value}
              onClick={() => {
                triggerHaptic("selection");
                setTab(value);
              }}
              className={`h-11 rounded-full px-5 text-sm font-semibold transition active:scale-95 ${
                tab === value
                  ? "bg-foreground/[0.12] shadow-[inset_0_0_0_1px_var(--border)]"
                  : "text-foreground/70"
              }`}
            >
              {label}
            </button>
          ),
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] desk:px-10">
        {filtered.length === 0 ? (
          <p
            className={`mx-auto max-w-sm py-16 text-center text-sm ${
              cinema ? "text-white/55" : "text-muted-foreground"
            }`}
          >
            {tab === "favorites" && !query
              ? t("No favorite channels yet. Tap the heart on a channel to save it here.")
              : t("No channels found")}
          </p>
        ) : (
          <>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 desk:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] desk:gap-3">
              {filtered.slice(0, visible).map((channel) => (
                <li key={channel.id} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic("medium");
                      setPlaying(channel);
                    }}
                    className={`flex w-full items-center gap-3 py-3 pl-4 pr-14 text-left transition ${
                      cinema
                        ? "min-h-16 rounded-[24px] bg-[#121212] active:scale-[0.98]"
                        : "tv-lift card-soft min-h-14 rounded-2xl active:scale-[0.99] desk:min-h-16"
                    }`}
                  >
                    <span
                      className={`flex size-9 shrink-0 items-center justify-center rounded-full ${
                        cinema ? "bg-white/10 text-white" : "bg-primary/15 text-primary"
                      }`}
                    >
                      <Tv className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold desk:text-base">
                      {channel.name}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleFavorite(channel)}
                    aria-pressed={favorites.has(channel.id)}
                    aria-label={
                      favorites.has(channel.id)
                        ? `${t("Remove from favorites")}: ${channel.name}`
                        : `${t("Add to favorites")}: ${channel.name}`
                    }
                    className="absolute right-2 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full transition active:scale-90 hover:bg-foreground/10"
                  >
                    <Heart className={`size-5 ${favorites.has(channel.id) ? heartOn : heartOff}`} />
                  </button>
                </li>
              ))}
            </ul>
            {visible < filtered.length && (
              <button
                type="button"
                onClick={() => setVisible((count) => count + PAGE)}
                className={`mx-auto mt-5 flex h-12 items-center rounded-full px-6 text-sm font-semibold active:scale-95 ${
                  cinema ? "bg-white/[0.09]" : "border border-foreground/15"
                }`}
              >
                {t("Show more")} ({filtered.length - visible})
              </button>
            )}
          </>
        )}
      </div>
      {notice && (
        <p
          role="status"
          className={`pointer-events-none absolute inset-x-0 bottom-6 mx-auto w-fit rounded-full px-4 py-2 text-sm font-semibold shadow-lg ${toast}`}
        >
          {notice}
        </p>
      )}
    </div>
  );
}

/** Playing a channel needs an account, like every other player here. */
export const ExtraChannelsSheet = requireSignIn(ExtraChannelsSheetInner);
