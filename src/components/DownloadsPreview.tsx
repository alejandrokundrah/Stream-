import { Link } from "@tanstack/react-router";
import { Download, Loader2 } from "lucide-react";
import { useTranslation } from "../lib/i18n";
import {
  formatBytes,
  isDownloadsAvailable,
  useDownloadProgress,
  useDownloadRecords,
} from "../lib/downloads";

/** The viewer's downloads with live progress; each row opens the full Downloads page. */
export function DownloadsPreview() {
  const { t } = useTranslation();
  const records = useDownloadRecords();
  const live = useDownloadProgress(records);

  if (!isDownloadsAvailable() || records.length === 0) {
    return (
      <div className="flex flex-col items-center rounded-[28px] bg-[#121212] px-6 py-14 text-center">
        <Download className="mb-3 size-9 text-white/35" strokeWidth={1.5} />
        <p className="max-w-xs text-[16px] leading-relaxed text-white/55">
          {isDownloadsAvailable()
            ? t("Nothing downloaded yet")
            : t("Downloads need the Android app")}
        </p>
      </div>
    );
  }

  return (
    <ul className="space-y-3">
      {records.map((record) => {
        const item = live.get(record.dmId);
        const state = item?.state ?? "pending";
        const total = item?.total ?? 0;
        const percent = total > 0 ? Math.min(100, ((item?.downloaded ?? 0) / total) * 100) : 0;
        return (
          <li key={record.key}>
            <Link
              to="/downloads"
              className="flex items-center gap-3 rounded-[24px] bg-[#121212] p-3 active:scale-[0.98]"
            >
              <div className="h-16 w-11 shrink-0 overflow-hidden rounded-[12px] bg-white/10">
                {record.poster && <img src={record.poster} alt="" className="size-full object-cover" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[16px] font-semibold">
                  {record.title}
                  {record.season != null ? ` · S${record.season} E${record.episode}` : ""}
                </p>
                {state === "complete" ? (
                  <p className="text-[13px] text-white/60">
                    {t("Ready offline")} · {formatBytes(item?.downloaded ?? 0)}
                  </p>
                ) : state === "failed" || state === "missing" ? (
                  <p className="text-[13px] text-white/70">{t("Download failed")}</p>
                ) : (
                  <>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/15">
                      <div className="h-full rounded-full bg-white" style={{ width: `${percent}%` }} />
                    </div>
                    <p className="mt-1 text-[12px] text-white/55">{Math.round(percent)}%</p>
                  </>
                )}
              </div>
              {state !== "complete" && state !== "failed" && state !== "missing" && (
                <Loader2 className="size-5 shrink-0 animate-spin text-white/60" />
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
