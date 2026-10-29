import { useEffect, useMemo, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { ChevronDown, ChevronLeft, ChevronRight, ExternalLink, Search, Tv, X } from "lucide-react";
import { DADDY_CHANNELS, daddyStreamUrl, type DaddyChannel } from "../lib/daddy-channels";
import { openExternal } from "../lib/external-link";
import { registerOverlayClose } from "../lib/overlay";
import { triggerHaptic } from "../lib/haptics";
import { requireSignIn } from "../lib/auth-gate";
import { useTranslation } from "../lib/i18n";
import { EmbeddedPlayerFrame } from "./EmbeddedPlayerFrame";

const PAGE = 120;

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
  const isNative = Capacitor.isNativePlatform();

  const channels = useMemo(
    () => DADDY_CHANNELS.filter((channel) => allowAdult || !channel.adult),
    [allowAdult],
  );
  const filtered = useMemo(() => {
    const needle = fold(query);
    return needle ? channels.filter((channel) => fold(channel.name).includes(needle)) : channels;
  }, [channels, query]);

  useEffect(() => setVisible(PAGE), [query]);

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

  const round =
    "flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground/10 text-foreground transition active:scale-90 disabled:opacity-30";

  if (playing) {
    const url = daddyStreamUrl(playing.id);
    return (
      <div
        className="force-dark fixed inset-0 z-[70] flex flex-col bg-black"
        role="dialog"
        aria-modal="true"
        aria-label={playing.name}
      >
        <header className="flex shrink-0 items-center gap-2 border-b border-foreground/10 bg-background px-3.5 py-2.5 pt-[max(0.65rem,env(safe-area-inset-top))]">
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
            onClick={() => void openExternal(url)}
            className={round}
            aria-label={t("Open stream in browser")}
          >
            <ExternalLink className="size-4" />
          </button>
        </header>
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
      className="fixed inset-0 z-[70] flex flex-col bg-background text-foreground"
      role="dialog"
      aria-modal="true"
      aria-label={t("More live channels")}
    >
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

      <div className="shrink-0 px-5 pb-3 desk:px-10">
        <label className="flex h-12 items-center gap-3 rounded-full border border-foreground/15 bg-surface px-5 focus-within:border-primary desk:h-14">
          <Search className="size-5 shrink-0 text-foreground/70" strokeWidth={1.7} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Search channels…")}
            aria-label={t("Search channels…")}
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
        </label>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] desk:px-10">
        {filtered.length === 0 ? (
          <p className="py-16 text-center text-sm text-muted-foreground">
            {t("No channels found")}
          </p>
        ) : (
          <>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 desk:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] desk:gap-3">
              {filtered.slice(0, visible).map((channel) => (
                <li key={channel.id}>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic("medium");
                      setPlaying(channel);
                    }}
                    className="tv-lift card-soft flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition active:scale-[0.99] desk:min-h-16"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                      <Tv className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold desk:text-base">
                      {channel.name}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {visible < filtered.length && (
              <button
                type="button"
                onClick={() => setVisible((count) => count + PAGE)}
                className="mx-auto mt-5 flex h-12 items-center rounded-full border border-foreground/15 px-6 text-sm font-semibold active:scale-95"
              >
                {t("Show more")} ({filtered.length - visible})
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** Playing a channel needs an account, like every other player here. */
export const ExtraChannelsSheet = requireSignIn(ExtraChannelsSheetInner);
