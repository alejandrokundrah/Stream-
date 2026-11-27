import { Capacitor } from "@capacitor/core";

let lastAt = 0;
/** When a haptic was last requested (ms since epoch). */
export const lastHapticAt = () => lastAt;

export async function triggerHaptic(type: "light" | "medium" | "heavy" | "selection" = "light") {
  lastAt = Date.now();
  try {
    const raw = JSON.parse(localStorage.getItem("streamplus:ui-feedback") ?? "{}") as {
      vibrate?: boolean;
    };
    if (raw.vibrate === false) return;
  } catch {
    // Unreadable preference: keep vibration on.
  }
  if (!Capacitor.isNativePlatform()) return;
  try {
    const { Haptics, ImpactStyle } = await import("@capacitor/haptics");
    if (type === "selection") {
      await Haptics.selectionStart();
    } else {
      const style =
        type === "heavy"
          ? ImpactStyle.Heavy
          : type === "medium"
            ? ImpactStyle.Medium
            : ImpactStyle.Light;
      await Haptics.impact({ style });
    }
  } catch {
    // Ignore haptic errors if not supported
  }
}
