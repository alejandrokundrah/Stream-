import { Capacitor } from '@capacitor/core';

export interface UpdateInfo {
  hasUpdate: boolean;
  currentVersion: number;
  latestVersion: number;
  tagName: string;
  downloadUrl: string;
  releaseNotes: string;
}

export interface DownloadResult {
  downloadStarted?: boolean;
  installStarted?: boolean;
  needsPermission?: boolean;
  granted?: boolean;
}

// Access plugin via Capacitor.Plugins (Capacitor 5+ uses a different internal structure)
// Use type assertion since the plugin is registered natively
const Updater = (Capacitor as any).Plugins?.Updater || (window as any).Capacitor?.Plugins?.Updater;

const UpdaterPlugin = Updater as {
  checkForUpdate(): Promise<UpdateInfo>;
  downloadAndInstall(options: { downloadUrl: string }): Promise<DownloadResult>;
  requestInstallPermission(): Promise<DownloadResult>;
} | undefined;

export async function checkForUpdate(): Promise<UpdateInfo | null> {
  if (!Capacitor.isNativePlatform()) {
    return null;
  }

  if (!UpdaterPlugin) {
    return null;
  }

  try {
    return await UpdaterPlugin.checkForUpdate();
  } catch (error) {
    console.error('[Updater] Check failed:', error);
    return null;
  }
}

export async function downloadAndInstall(downloadUrl: string): Promise<DownloadResult> {
  if (!Capacitor.isNativePlatform()) {
    return { downloadStarted: false };
  }

  if (!UpdaterPlugin) {
    return { downloadStarted: false };
  }

  try {
    return await UpdaterPlugin.downloadAndInstall({ downloadUrl });
  } catch (error) {
    console.error('[Updater] Download/install failed:', error);
    return { downloadStarted: false };
  }
}

export async function requestInstallPermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) {
    return true;
  }

  if (!UpdaterPlugin) {
    return false;
  }

  try {
    const result = await UpdaterPlugin.requestInstallPermission();
    return result?.granted === true;
  } catch (error) {
    console.error('[Updater] Permission request failed:', error);
    return false;
  }
}

export function formatReleaseNotes(notes: string): string {
  return notes
    .split('\n')
    .filter(line => line.trim().length > 0)
    .slice(0, 10)
    .join('\n');
}