import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { apiOrigin } from "../lib/api-origin";
import { isDesktopApp } from "../lib/desktop";
import { openExternal } from "../lib/external-link";
import { triggerHaptic } from "../lib/haptics";
import { useTranslation } from "../lib/i18n";

const SITE = "https://www.streammas.fun";
const SKIPPED_KEY = "streamplus:update-skipped";
const CHECK_EVERY = 6 * 60 * 60 * 1000;

type Info = Record<string, { build: number } | null>;

/**
 * Android and Windows apps only: checks the newest release and, when it is newer than this build,
 * offers to download it. The download opens in the browser (the repository is private, so the
 * site hands out the file); installing the downloaded file updates the app in place.
 */
export function UpdatePrompt() {
  const { t } = useTranslation();
  const [build, setBuild] = useState<number | null>(null);
  const [key, setKey] = useState<"android" | "windows-installer" | null>(null);

  useEffect(() => {
    const current = Number((import.meta.env as Record<string, string | undefined>)["VITE_BUILD_ID"]);
    const native = Capacitor.isNativePlatform();
    const desktop = isDesktopApp();
    if (!current || (!native && !desktop)) return;
    const platform = desktop ? "windows-installer" : "android";
    let active = true;

    const check = async () => {
      try {
        const response = await fetch(`${apiOrigin() ?? ""}/api/download?info=1`, { cache: "no-store" });
        if (!response.ok) return;
        const info = (await response.json()) as Info;
        const latest = info[platform]?.build ?? 0;
        let skipped = 0;
        try {
          skipped = Number(localStorage.getItem(SKIPPED_KEY)) || 0;
        } catch {
          /* ignore */
        }
        if (active && latest > current && latest > skipped) {
          setKey(platform);
          setBuild(latest);
        }
      } catch {
        /* offline: try again later */
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), CHECK_EVERY);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  if (build === null || key === null) return null;

  const later = () => {
    try {
      localStorage.setItem(SKIPPED_KEY, String(build));
    } catch {
      /* ignore */
    }
    setBuild(null);
  };

  return (
    <div className="fixed inset-0 z-[500] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-title"
        className="w-full max-w-sm rounded-[32px] bg-surface p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-foreground shadow-2xl ring-1 ring-foreground/10"
      >
        <h2 id="update-title" className="font-display text-2xl font-extrabold">
          {t("Update available")}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("A new version of STREAM+ is ready. Download it and open the file to update; your profiles and downloads stay.")}
        </p>
        <button
          type="button"
          onClick={() => {
            triggerHaptic("medium");
            void openExternal(`${apiOrigin() || SITE}/api/download?p=${key}`);
            setBuild(null);
          }}
          className="mt-5 min-h-14 w-full rounded-full bg-primary text-base font-bold text-primary-foreground shadow-md shadow-primary/30 active:scale-[0.98]"
        >
          {t("Update now")}
        </button>
        <button
          type="button"
          onClick={later}
          className="mt-3 min-h-12 w-full rounded-full text-base font-semibold text-muted-foreground active:scale-[0.98]"
        >
          {t("Later")}
        </button>
      </div>
    </div>
  );
}
