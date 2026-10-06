import { Capacitor, registerPlugin } from "@capacitor/core";

type ImmersiveModePlugin = {
  setImmersive: (options: { enabled: boolean }) => Promise<{ immersive: boolean }>;
};

const ImmersiveMode = registerPlugin<ImmersiveModePlugin>("ImmersiveMode");

/**
 * Hides the Android status and navigation bars for true fullscreen playback.
 * A no-op on web and desktop, where there are no system bars to hide.
 */
export async function setImmersiveMode(enabled: boolean): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await ImmersiveMode.setImmersive({ enabled });
  } catch {
    // Fall back to the standard system bars if the plugin is unavailable.
  }
}
