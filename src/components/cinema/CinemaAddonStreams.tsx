import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Download, ExternalLink, Loader2, Play, X } from "lucide-react";
import { releaseTorrent, resolveTorrentStream, useTorrentStreamingReady } from "../../lib/torrent";
import { triggerHaptic } from "../../lib/haptics";
import { openExternal as openLink } from "../../lib/external-link";
import { useTranslation } from "../../lib/i18n";
import {
  arrangeSubtitles,
  fetchAddonStreams,
  fetchStreamsFor,
  fetchAddonSubtitles,
  resolveImdbId,
  useAddons,
  type AddonStream,
  type AddonSubtitle,
  type StreamLookup,
} from "../../lib/addons";
import { isNativePlayerAvailable, openInExternalPlayer, playNative } from "../../lib/native-player";
import { isDownloadsAvailable, startDownload } from "../../lib/downloads";
import { webDownload } from "../../lib/web-download";
import { openInVlc } from "../../lib/open-in-vlc";
import { fetchSkipSegments, usePlayerPrefs, type SkipSegment } from "../../lib/skip-segments";
import { loadLastSource, saveLastSource } from "../../lib/last-source";
import { WebAddonPlayer } from "./WebAddonPlayer";
import { CinemaSheet } from "./CinemaCollections";

/**
 * Cinema skin native player: asks the viewer's Stremio-style add-ons for streams of this title,
 * lists them, and plays the chosen one in the native ExoPlayer. If nothing is playable the viewer
 * can fall back to the usual server players.
 */
export function CinemaAddonStreams({
  tmdbId,
  mediaType,
  title,
  season,
  episode,
  onClose,
  onFallback,
  onProgress,
  nextLabel,
  autoplayAddonId,
  posterPath,
  streamRef,
  hideFallback,
  resume,
}: {
  tmdbId?: string;
  mediaType?: "movie" | "tv";
  title: string;
  season?: number;
  episode?: number;
  onClose: () => void;
  onFallback: () => void;
  onProgress: (
    positionSeconds: number,
    durationSeconds: number,
    next?: { playNext: boolean; addonId: string },
  ) => void;
  /** Label of the next episode (series only); enables the next-episode card in the player. */
  nextLabel?: string | undefined;
  /** When set, the first stream from this add-on starts by itself (continuing to a next episode). */
  autoplayAddonId?: string | undefined;
  posterPath?: string | null | undefined;
  /** A live channel or event: look streams up by the add-on item's own type and id (no TMDB title). */
  streamRef?: { type: string; id: string } | undefined;
  hideFallback?: boolean;
  /** Continue watching: start the source this title was last played from, without asking. */
  resume?: boolean;
}) {
  const { t } = useTranslation();
  const addons = useAddons();
  const [lookup, setLookup] = useState<StreamLookup | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [starting, setStarting] = useState<string | null>(null);
  const [webStream, setWebStream] = useState<AddonStream | null>(null);
  // Website only: set when VLC did not seem to open, so the viewer can install it.
  const [vlcMissing, setVlcMissing] = useState<AddonStream | null>(null);
  const [segments, setSegments] = useState<SkipSegment[]>([]);
  const [addonSubs, setAddonSubs] = useState<AddonSubtitle[]>([]);
  const prefs = usePlayerPrefs();
  const torrentsOn = useTorrentStreamingReady();
  const autoStarted = useRef(false);
  const next = prefs.nextCard ? nextLabel : undefined;

  useEffect(() => {
    let active = true;
    setLookup(null);
    setSegments([]);
    setAddonSubs([]);
    autoStarted.current = false;
    setError("");
    if (addons.length === 0) return;
    if (streamRef) {
      void fetchStreamsFor(streamRef.type, streamRef.id, (partial) => {
        if (active) setLookup(partial);
      })
        .then((found) => active && setLookup(found))
        .catch(() => active && setError(t("Could not load sources.")));
      return () => {
        active = false;
      };
    }
    void (async () => {
      try {
        if (!tmdbId || !mediaType) throw new Error(t("Could not load sources."));
        const imdb = await resolveImdbId(tmdbId, mediaType);
        if (!imdb) throw new Error(t("This title has no IMDb id, so add-ons cannot find it."));
        // Subtitle add-ons answer on their own; they join whichever stream is played.
        void fetchAddonSubtitles(imdb, mediaType, season, episode).then((list) => {
          if (active) setAddonSubs(list);
        });
        const [found, skip] = await Promise.all([
          fetchAddonStreams(
            imdb,
            mediaType,
            season,
            episode,
            (partial) => {
              // The list fills in as each add-on replies.
              if (active) setLookup(partial);
            },
            torrentsOn,
          ),
          fetchSkipSegments(imdb, mediaType, season, episode),
        ]);
        if (!active) return;
        setSegments(skip);
        setLookup(found);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : t("Could not load sources."));
      }
    })();
    return () => {
      active = false;
    };
    // `t` changes identity with the language only; the lookup should not re-run for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tmdbId, mediaType, season, episode, addons.length, streamRef?.type, streamRef?.id, torrentsOn]);

  const play = async (stream: AddonStream) => {
    triggerHaptic("medium");
    // Some add-ons answer with a page (a YouTube trailer, a provider's site) rather than a video.
    if (stream.external) {
      void openLink(stream.url);
      return;
    }
    const withSubs = {
      ...stream,
      subtitles: arrangeSubtitles(stream.subtitles, addonSubs, prefs.subtitleLang),
    };
    if (!isNativePlayerAvailable()) {
      // Website: sources are never played in the browser. Open VLC; if the page keeps focus,
      // nothing took over, so offer to install it.
      void navigator.clipboard?.writeText(stream.url).catch(() => undefined);
      openInVlc(stream.url);
      window.setTimeout(() => {
        if (document.visibilityState === "visible" && document.hasFocus()) setVlcMissing(stream);
      }, 2200);
      return;
    }
    if (!isNativePlayerAvailable()) {
      if (stream.notWebReady) {
        let copied = false;
        try {
          await navigator.clipboard.writeText(stream.url);
          copied = true;
        } catch {
          /* clipboard blocked: the link button next to the source still copies it */
        }
        // Hand it to VLC straight away; if it isn't installed the link is already on the clipboard.
        openInVlc(stream.url);
        setError(
          copied
            ? t("This source can't play in the browser. Link copied: open it in MX Player, VLC or any compatible player.")
            : t("This source can't play in the browser. Use the link button to copy it, then open it in MX Player, VLC or any compatible player."),
        );
        return;
      }
      setWebStream(withSubs);
      return;
    }
    const key = stream.url;
    setStarting(key);
    const remembered =
      tmdbId && mediaType && !streamRef ? loadLastSource(tmdbId, mediaType, season, episode) : null;
    const startAt =
      resume && remembered && remembered.url === stream.url && remembered.position > 30
        ? remembered.position
        : 0;
    const remember = (position: number, duration: number) => {
      if (!tmdbId || !mediaType || streamRef) return;
      const finished = duration > 0 && position / duration > 0.95;
      saveLastSource(tmdbId, mediaType, season, episode, {
        addonId: stream.addonId,
        url: stream.url,
        title: stream.title,
        ...(stream.detail ? { detail: stream.detail } : {}),
        position: finished ? 0 : Math.floor(position),
      });
    };
    remember(startAt, 0);
    let torrentHash: string | null = null;
    try {
      let playUrl = stream.url;
      if (stream.torrent) {
        // The torrent engine finds peers first, which can take a while.
        const started = await resolveTorrentStream(stream.torrent, { season, episode });
        playUrl = started.url;
        torrentHash = started.infoHash;
      }
      const result = await playNative({
        url: playUrl,
        title,
        ...(stream.headers ? { headers: stream.headers } : {}),
        subtitles: withSubs.subtitles,
        segments,
        autoSkip: prefs.autoSkip,
        ...(startAt > 0 ? { startSeconds: startAt } : {}),
        ...(next ? { nextLabel: next } : {}),
      });
      remember(result.positionSeconds ?? 0, result.durationSeconds ?? 0);
      if (result.error) {
        setError(t("Playback failed. Try another source."));
      } else {
        onProgress(result.positionSeconds ?? 0, result.durationSeconds ?? 0, {
          playNext: result.playNext === true,
          addonId: stream.addonId,
        });
      }
    } catch (cause) {
      setError(
        stream.torrent && cause instanceof Error && cause.message
          ? cause.message
          : t("The native player could not start."),
      );
    } finally {
      if (torrentHash) releaseTorrent(torrentHash);
      setStarting(null);
    }
  };

  const loading = addons.length > 0 && !error && (!lookup || lookup.pending > 0);

  // Continuing to the next episode: start the first stream from the same add-on by itself.
  useEffect(() => {
    if (!autoplayAddonId || autoStarted.current || !lookup) return;
    const match = lookup.streams.find((s) => s.addonId === autoplayAddonId);
    if (!match) return;
    autoStarted.current = true;
    void play(match);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookup, autoplayAddonId]);

  // Continue watching: start the source this title was last played from, without asking.
  useEffect(() => {
    if (!resume || autoplayAddonId || autoStarted.current || !lookup || !tmdbId || !mediaType) return;
    const saved = loadLastSource(tmdbId, mediaType, season, episode);
    if (!saved) return;
    const exact =
      lookup.streams.find((s) => s.addonId === saved.addonId && s.url === saved.url) ??
      lookup.streams.find(
        (s) =>
          s.addonId === saved.addonId && s.title === saved.title && (s.detail ?? "") === (saved.detail ?? ""),
      );
    // Links can change between visits; once every add-on has answered, settle for the same add-on.
    const match =
      exact ?? (lookup.pending === 0 ? lookup.streams.find((s) => s.addonId === saved.addonId) : undefined);
    if (!match) return;
    autoStarted.current = true;
    void play(match);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookup, resume]);

  const download = async (stream: AddonStream) => {
    triggerHaptic("medium");
    if (!isDownloadsAvailable()) {
      // Website: the browser saves the file.
      try {
        setError("");
        setNotice(t("Starting download…"));
        const suffix = season != null ? `-s${season}e${episode ?? 0}` : "";
        const result = await webDownload(
          stream,
          title,
          (percent) =>
            setNotice(percent === null ? t("Downloading…") : t("Downloading {percent}%", { percent })),
          suffix,
        );
        setNotice(
          result === "saved"
            ? t("Download finished.")
            : t("Opened the file in a new tab. Use your browser's Save option if it plays."),
        );
      } catch (cause) {
        setNotice("");
        setError(cause instanceof Error ? t(cause.message) : t("Could not start the download."));
      }
      return;
    }
    try {
      await startDownload({
        stream,
        title,
        mediaId: tmdbId ?? "",
        mediaType: mediaType ?? "movie",
        season,
        episode,
        posterPath,
      });
      setError("");
      setNotice(t("Download started."));
    } catch (cause) {
      setNotice("");
      setError(cause instanceof Error ? t(cause.message) : t("Could not start the download."));
    }
  };

  const external = async (stream: AddonStream) => {
    triggerHaptic("light");
    if (isNativePlayerAvailable()) {
      try {
        await openInExternalPlayer(stream.url, title);
      } catch {
        setError(t("No video app found to open this."));
      }
    } else {
      openInVlc(stream.url);
      try {
        await navigator.clipboard.writeText(stream.url);
        setError(t("Link copied. Paste it into a video app such as VLC."));
      } catch {
        setError(t("Could not copy the link."));
      }
    }
  };

  if (webStream)
    return (
      <WebAddonPlayer
        stream={webStream}
        title={title}
        segments={segments}
        autoSkip={prefs.autoSkip}
        nextLabel={next}
        subtitleLang={prefs.subtitleLang}
        onFailed={() => setWebStream(null)}
        onClose={(position, duration, playNext) => {
          const addonId = webStream.addonId;
          setWebStream(null);
          onProgress(position, duration, { playNext: playNext === true, addonId });
        }}
      />
    );

  return (
    <>
    <CinemaSheet label={t("Choose a source")} onClose={onClose}>
      <div className="flex items-center justify-between">
        <h2 className="text-[26px] font-bold tracking-tight">{t("Choose a source")}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("Close")}
          className="flex size-11 items-center justify-center rounded-full bg-white/[0.12] transition active:scale-90"
        >
          <X className="size-5" />
        </button>
      </div>
      <p className="mt-1 text-[15px] text-white/50">{title}</p>

      <div className="mt-5 max-h-[55vh] space-y-2.5 overflow-y-auto">
        {loading && (
          <div className="flex items-center gap-3 py-6 text-white/60">
            <Loader2 className="size-5 animate-spin" /> {t("Asking your add-ons…")}
          </div>
        )}
        {addons.length === 0 && (
          <p className="py-4 text-[15px] leading-relaxed text-white/60">
            {t("No add-ons yet. Add one in Settings > Appearance > Native player.")}
          </p>
        )}
        {error && <p className="py-2 text-[15px] text-white/70">{error}</p>}
        {notice && (
          <p className="flex items-center justify-between gap-3 py-2 text-[15px] text-white/70">
            {notice}
            <Link
              to="/downloads"
              className="shrink-0 rounded-full bg-white px-4 py-2 text-[14px] font-semibold text-black active:scale-95"
            >
              {t("View downloads")}
            </Link>
          </p>
        )}
        {lookup && lookup.pending === 0 && lookup.streams.length === 0 && !error && (
          <p className="py-4 text-[15px] leading-relaxed text-white/60">
            {lookup.addonsAsked === 0
              ? t("None of your add-ons provide streams for this kind of title.")
              : lookup.failed === lookup.addonsAsked
                ? t("Your add-ons did not answer.")
                : lookup.torrentsSkipped > 0
                  ? t(
                      "Your add-ons only found torrents. Use an add-on with a debrid service to get direct links.",
                    )
                  : t("Your add-ons have no direct streams for this title.")}
          </p>
        )}
        {lookup?.streams.map((stream, index) => (
          <div
            key={`${stream.addonId}-${index}`}
            className="flex items-center gap-2 rounded-[24px] bg-[#1a1a1a] p-3"
          >
            <button
              type="button"
              disabled={starting !== null}
              onClick={() => void play(stream)}
              className="flex min-w-0 flex-1 items-center gap-3 text-left transition active:scale-[0.98] disabled:opacity-60"
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-black">
                {starting === stream.url ? (
                  <Loader2 className="size-5 animate-spin" />
                ) : stream.external ? (
                  <ExternalLink className="size-5" />
                ) : (
                  <Play className="size-5 fill-current" />
                )}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[16px] font-semibold">{stream.title}</span>
                {stream.detail && (
                  <span className="block truncate text-[13px] text-white/50">{stream.detail}</span>
                )}
                <span className="block truncate text-[12px] text-white/35">{stream.addonName}</span>
              </span>
            </button>
            {!stream.external && !stream.torrent && !streamRef && (
              <button
                type="button"
                onClick={() => void download(stream)}
                aria-label={t("Download")}
                className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white/[0.1] active:scale-90"
              >
                <Download className="size-5" />
              </button>
            )}
            {!stream.torrent && (
            <button
              type="button"
              onClick={() => void external(stream)}
              aria-label={
                isNativePlayerAvailable() ? t("Open in external player") : t("Copy stream link")
              }
              className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white/[0.1] active:scale-90"
            >
              <ExternalLink className="size-5" />
            </button>
            )}
          </div>
        ))}
      </div>

      {!hideFallback && (
        <button
          type="button"
          onClick={onFallback}
          className="mt-5 flex h-[52px] w-full items-center justify-center rounded-full bg-white/[0.12] text-[16px] font-semibold active:scale-95"
        >
          {t("Use the regular servers instead")}
        </button>
      )}
    </CinemaSheet>
    {vlcMissing && (
      <div className="fixed inset-0 z-[320] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center">
        <div
          role="dialog"
          aria-modal="true"
          className="w-full max-w-sm rounded-[32px] bg-[#161616] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-white shadow-2xl ring-1 ring-white/10"
        >
          <h2 className="text-[24px] font-extrabold">{t("Play with VLC")}</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-white/65">
            {t("Videos from add-ons play in VLC. If it didn't open, install VLC (it's free), then tap the source again. The link is also copied, so you can paste it into any player.")}
          </p>
          <a
            href={
              /android/i.test(navigator.userAgent)
                ? "https://play.google.com/store/apps/details?id=org.videolan.vlc"
                : /iphone|ipad|ipod/i.test(navigator.userAgent)
                  ? "https://apps.apple.com/app/vlc-for-mobile/id650377962"
                  : "https://www.videolan.org/vlc/"
            }
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 flex h-14 w-full items-center justify-center rounded-full bg-white text-[17px] font-bold text-black active:scale-[0.98]"
          >
            {t("Install VLC")}
          </a>
          <button
            type="button"
            onClick={() => {
              openInVlc(vlcMissing.url);
            }}
            className="mt-3 flex h-12 w-full items-center justify-center rounded-full bg-white/[0.12] text-[16px] font-semibold active:scale-[0.98]"
          >
            {t("Try opening VLC again")}
          </button>
          <button
            type="button"
            onClick={() => setVlcMissing(null)}
            className="mt-3 flex h-12 w-full items-center justify-center rounded-full text-[16px] font-semibold text-white/70 active:scale-[0.98]"
          >
            {t("Close")}
          </button>
        </div>
      </div>
    )}
    </>
  );
}
