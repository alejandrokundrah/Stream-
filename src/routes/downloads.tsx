import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Download, ExternalLink, Loader2, Play, RotateCcw, Trash2 } from "lucide-react";
import { CinemaAppBar, CinemaMessage } from "../components/cinema/CinemaChrome";
import { confirmAction } from "../lib/confirm";
import { triggerHaptic } from "../lib/haptics";
import { useTranslation } from "../lib/i18n";
import {
  formatBytes,
  isDownloadsAvailable,
  removeDownload,
  retryDownload,
  subtitleFiles,
  useDownloadProgress,
  useDownloadRecords,
  type DownloadRecord,
} from "../lib/downloads";
import { openInExternalPlayer, playNative } from "../lib/native-player";

export const Route = createFileRoute("/downloads")({
  head: () => ({
    meta: [
      { title: "Downloads | STREAM+" },
      { name: "description", content: "Watch your saved titles offline." },
    ],
  }),
  component: DownloadsPage,
});

function DownloadsPage() {
  const { t } = useTranslation();
  const records = useDownloadRecords();
  const live = useDownloadProgress(records);
  const [error, setError] = useState("");

  const play = async (record: DownloadRecord) => {
    const item = live.get(record.dmId);
    if (!item?.uri) return;
    triggerHaptic("medium");
    try {
      const subtitles = await subtitleFiles(record);
      await playNative({
        url: item.uri,
        title: record.title,
        subtitles: subtitles.map((s) => ({ url: s.url, ...(s.lang ? { lang: s.lang } : {}) })),
      });
    } catch {
      setError(t("Could not play this download."));
    }
  };

  const openElsewhere = async (record: DownloadRecord) => {
    const item = live.get(record.dmId);
    if (!item?.uri) return;
    triggerHaptic("light");
    setError("");
    try {
      await openInExternalPlayer(item.uri, record.title);
    } catch {
      setError(t("No video app found to open this."));
    }
  };

  const retry = async (record: DownloadRecord) => {
    triggerHaptic("light");
    setError("");
    try {
      await retryDownload(record);
    } catch (cause) {
      setError(cause instanceof Error ? t(cause.message) : t("Could not start the download."));
    }
  };

  const remove = async (record: DownloadRecord) => {
    const ok = await confirmAction({
      title: t("Delete download?"),
      detail: t("{name} will be removed from this device.", { name: record.title }),
      confirmLabel: t("Delete"),
      destructive: true,
    });
    if (ok) await removeDownload(record);
  };

  return (
    <div className="force-dark min-h-screen bg-black pb-32 text-white">
      <CinemaAppBar title={t("Downloads")} />
      <main className="px-5">
        {!isDownloadsAvailable() ? (
          <CinemaMessage
            title={t("Downloads need the Android app")}
            text={t("Install STREAM+ on Android to save titles and watch them offline.")}
            icon={Download}
          />
        ) : records.length === 0 ? (
          <CinemaMessage
            title={t("Nothing downloaded yet")}
            text={t("Choose a source on a title page and tap the download button.")}
            icon={Download}
          />
        ) : (
          <ul className="space-y-3">
            {records.map((record) => {
              const item = live.get(record.dmId);
              const total = item?.total ?? 0;
              const percent =
                total > 0 ? Math.min(100, ((item?.downloaded ?? 0) / total) * 100) : 0;
              const state = item?.state ?? "pending";
              const done = state === "complete";
              return (
                <li key={record.key} className="flex gap-3 rounded-[28px] bg-[#121212] p-3">
                  <div className="h-24 w-16 shrink-0 overflow-hidden rounded-[18px] bg-white/10">
                    {record.poster && (
                      <img src={record.poster} alt="" className="size-full object-cover" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 py-1">
                    <p className="truncate text-[17px] font-semibold">{record.title}</p>
                    {record.season != null && (
                      <p className="text-[13px] text-white/50">
                        S{record.season} · E{record.episode}
                      </p>
                    )}
                    {done ? (
                      <p className="mt-2 text-[13px] text-white/60">
                        {t("Ready offline")} · {formatBytes(item?.downloaded ?? 0)}
                      </p>
                    ) : state === "failed" || state === "missing" ? (
                      <p className="mt-2 text-[13px] text-white/70">{t("Download failed")}</p>
                    ) : (
                      <>
                        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/15">
                          <div
                            className="h-full rounded-full bg-white"
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                        <p className="mt-2 text-[12px] text-white/55">
                          {state === "paused" || state === "pending"
                            ? t("Waiting for network…")
                            : `${Math.round(percent)}% · ${formatBytes(item?.downloaded ?? 0)}${
                                total ? ` / ${formatBytes(total)}` : ""
                              } · ${formatBytes(item?.speed ?? 0)}/s`}
                        </p>
                      </>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col items-center justify-center gap-2">
                    {done ? (
                      <button
                        type="button"
                        aria-label={t("Play")}
                        onClick={() => void play(record)}
                        className="flex size-11 items-center justify-center rounded-full bg-white text-black active:scale-90"
                      >
                        <Play className="size-5 fill-current" />
                      </button>
                    ) : null}
                    {done ? (
                      <button
                        type="button"
                        aria-label={t("Open in another app")}
                        onClick={() => void openElsewhere(record)}
                        className="flex size-11 items-center justify-center rounded-full bg-white/[0.1] active:scale-90"
                      >
                        <ExternalLink className="size-5" />
                      </button>
                    ) : null}
                    {done ? null : state === "failed" || state === "missing" ? (
                      <button
                        type="button"
                        aria-label={t("Try again")}
                        onClick={() => void retry(record)}
                        className="flex size-11 items-center justify-center rounded-full bg-white text-black active:scale-90"
                      >
                        <RotateCcw className="size-5" />
                      </button>
                    ) : (
                      <Loader2 className="size-5 animate-spin text-white/60" />
                    )}
                    <button
                      type="button"
                      aria-label={t("Delete")}
                      onClick={() => void remove(record)}
                      className="flex size-11 items-center justify-center rounded-full bg-white/[0.1] active:scale-90"
                    >
                      <Trash2 className="size-5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {error && <p className="mt-4 text-center text-[14px] text-white/70">{error}</p>}
      </main>
    </div>
  );
}
