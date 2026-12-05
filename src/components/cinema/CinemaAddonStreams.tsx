import { useEffect, useState } from "react";
import { Loader2, Play, X } from "lucide-react";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import {
  fetchAddonStreams,
  resolveImdbId,
  useAddons,
  type AddonStream,
  type StreamLookup,
} from "../../lib/addons";
import { isNativePlayerAvailable, playNative } from "../../lib/native-player";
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
}: {
  tmdbId: string;
  mediaType: "movie" | "tv";
  title: string;
  season?: number;
  episode?: number;
  onClose: () => void;
  onFallback: () => void;
  onProgress: (positionSeconds: number, durationSeconds: number) => void;
}) {
  const { t } = useTranslation();
  const addons = useAddons();
  const [lookup, setLookup] = useState<StreamLookup | null>(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState<string | null>(null);
  const [webStream, setWebStream] = useState<AddonStream | null>(null);

  useEffect(() => {
    let active = true;
    setLookup(null);
    setError("");
    if (addons.length === 0) return;
    void (async () => {
      try {
        const imdb = await resolveImdbId(tmdbId, mediaType);
        if (!imdb) throw new Error(t("This title has no IMDb id, so add-ons cannot find it."));
        const found = await fetchAddonStreams(imdb, mediaType, season, episode);
        if (active) setLookup(found);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : t("Could not load sources."));
      }
    })();
    return () => {
      active = false;
    };
    // `t` changes identity with the language only; the lookup should not re-run for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tmdbId, mediaType, season, episode, addons.length]);

  const play = async (stream: AddonStream) => {
    triggerHaptic("medium");
    if (!isNativePlayerAvailable()) {
      setWebStream(stream);
      return;
    }
    const key = stream.url;
    setStarting(key);
    try {
      const result = await playNative({
        url: stream.url,
        title,
        ...(stream.headers ? { headers: stream.headers } : {}),
        subtitles: stream.subtitles,
      });
      if (result.error) {
        setError(t("Playback failed. Try another source."));
      } else {
        onProgress(result.positionSeconds ?? 0, result.durationSeconds ?? 0);
      }
    } catch {
      setError(t("The native player could not start."));
    } finally {
      setStarting(null);
    }
  };

  const loading = addons.length > 0 && !lookup && !error;

  if (webStream)
    return (
      <WebAddonPlayer
        stream={webStream}
        title={title}
        onFailed={() => setWebStream(null)}
        onClose={(position, duration) => {
          setWebStream(null);
          onProgress(position, duration);
        }}
      />
    );

  return (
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
        {lookup && lookup.streams.length === 0 && !error && (
          <p className="py-4 text-[15px] leading-relaxed text-white/60">
            {lookup.failed === lookup.addonsAsked
              ? t("Your add-ons did not answer.")
              : t("Your add-ons have no direct streams for this title.")}
          </p>
        )}
        {lookup?.streams.map((stream, index) => (
          <button
            key={`${stream.addonId}-${index}`}
            type="button"
            disabled={starting !== null}
            onClick={() => void play(stream)}
            className="flex w-full items-center gap-3 rounded-[24px] bg-[#1a1a1a] p-4 text-left transition active:scale-[0.98] disabled:opacity-60"
          >
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-black">
              {starting === stream.url ? (
                <Loader2 className="size-5 animate-spin" />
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
        ))}
      </div>

      <button
        type="button"
        onClick={onFallback}
        className="mt-5 flex h-[52px] w-full items-center justify-center rounded-full bg-white/[0.12] text-[16px] font-semibold active:scale-95"
      >
        {t("Use the regular servers instead")}
      </button>
    </CinemaSheet>
  );
}
