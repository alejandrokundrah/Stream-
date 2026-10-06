import { Capacitor } from "@capacitor/core";

export async function triggerHaptic(type: "light" | "medium" | "heavy" | "selection" = "light") {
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
