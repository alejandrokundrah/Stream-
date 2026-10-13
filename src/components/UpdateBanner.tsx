import { useEffect, useState } from 'react';
import { checkForUpdate, downloadAndInstall, requestInstallPermission, type UpdateInfo } from '../lib/updater';
import { toast } from "sonner";

export function useAutoUpdate() {
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [checking, setChecking] = useState(false);

  const check = async () => {
    if (!checking) {
      setChecking(true);
      const info = await checkForUpdate();
      setUpdateInfo(info);
      setChecking(false);
      return info;
    }
    return null;
  };

  const install = async () => {
    if (!updateInfo) return;

    const result = await downloadAndInstall(updateInfo.downloadUrl);

    if (result.needsPermission) {
      const granted = await requestInstallPermission();
      if (granted) {
        await downloadAndInstall(updateInfo.downloadUrl);
      } else {
        toast('Permission required', { description: 'Please allow installing apps from this source in Settings.' });
      }
    } else if (result.installStarted) {
      toast('Installing update...', { description: 'The app will restart when complete.' });
    } else if (result.downloadStarted) {
      toast('Downloading update...', { description: 'You will be prompted to install when ready.' });
    }
  };

  return { updateInfo, checking, check, install };
}

export function UpdateBanner({ updateInfo, onInstall, onDismiss }: {
  updateInfo: UpdateInfo;
  onInstall: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="fixed bottom-4 left-4 right-4 z-50 md:max-w-md mx-auto animate-slide-up">
      <div className="card-soft p-4 shadow-2xl border-primary/30 bg-background">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <svg className="size-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-bold text-foreground">Update Available</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Version {updateInfo.latestVersion} is ready. {updateInfo.releaseNotes && ` ${updateInfo.releaseNotes.split('\n')[0]}`}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={onDismiss}
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              Later
            </button>
            <button
              onClick={onInstall}
              className="rounded-lg bg-primary px-3 py-1.5 text-sm font-bold text-primary-foreground"
            >
              Update Now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}