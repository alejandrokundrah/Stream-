import { useEffect, useState, useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";
import { DownloadsScreen } from "./DownloadsScreen";
import { isDownloadsAvailable, useDownloadRecords } from "../lib/downloads";
import { useTranslation } from "../lib/i18n";

const subscribe = (callback: () => void) => {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
};

/**
 * With no connection the rest of the app has nothing to show, so a viewer who has saved titles
 * lands straight on them: the screen sits above the profile chooser and everything else, plays
 * downloads with no network, and steps aside when the connection returns or the viewer chooses
 * to carry on into the app.
 */
export function OfflineGate() {
  const { t } = useTranslation();
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  const records = useDownloadRecords();
  const [dismissed, setDismissed] = useState(false);
  const show = !online && !dismissed && isDownloadsAvailable() && records.length > 0;

  useEffect(() => {
    // The launch screen hides the page until a profile is known; offline that may never happen.
    if (show) document.documentElement.classList.remove("launch-pending");
  }, [show]);
  useEffect(() => {
    if (online) setDismissed(false);
  }, [online]);

  if (!show) return null;
  return (
    <div className="force-dark fixed inset-0 z-[400] overflow-y-auto bg-black text-white">
      <DownloadsScreen
        header={
          <header className="px-5 pb-4 pt-[max(1.25rem,env(safe-area-inset-top))]">
            <div className="flex items-center gap-3">
              <span className="flex size-11 items-center justify-center rounded-full bg-white/[0.12]">
                <WifiOff className="size-5" />
              </span>
              <div className="min-w-0">
                <h1 className="text-[24px] font-bold tracking-tight">{t("You're offline")}</h1>
                <p className="text-[14px] text-white/55">{t("Your downloads still play.")}</p>
              </div>
            </div>
          </header>
        }
      />
      <div className="fixed inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/90 to-transparent px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-8">
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="h-[52px] w-full rounded-full bg-white/[0.12] text-[16px] font-semibold active:scale-95"
        >
          {t("Continue to the app")}
        </button>
      </div>
    </div>
  );
}
