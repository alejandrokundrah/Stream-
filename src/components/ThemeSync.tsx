import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { useProfiles } from "../lib/profiles-supabase";
import { useProfileSettings } from "../lib/settings-supabase";

export const THEME_STORAGE_KEY = "streamplus:theme";
export const ACCENT_STORAGE_KEY = "streamplus:accent";

/** Runs before first paint (see __root.tsx) so a saved dark theme never flashes light. */
export const themeBootScript = `try{var d=document.documentElement,t=localStorage.getItem("${THEME_STORAGE_KEY}"),a=localStorage.getItem("${ACCENT_STORAGE_KEY}");if(t==="spectrum")d.dataset.streamTheme="spectrum";if(t===null||t==="dark"||t==="spectrum"||(t==="system"&&!matchMedia("(prefers-color-scheme: light)").matches))d.classList.add("dark");d.dataset.streamAccent=a||"red"}catch(e){}`;

const THEME_COLORS = { light: "#f9f9fc", dark: "#090a0f" } as const;

/**
 * Single owner of the document theme. Applies the active profile's theme,
 * accent and motion preference app-wide (previously only the settings screen
 * did, so other pages could not follow the saved theme).
 */
export function ThemeSync() {
  const { activeProfile } = useProfiles();
  const { settings } = useProfileSettings(activeProfile?.id);

  useEffect(() => {
    if (!settings) return;
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: light)");

    const apply = () => {
      const dark =
        settings.theme === "dark" ||
        settings.theme === "spectrum" ||
        (settings.theme === "system" && !media.matches);
      root.classList.toggle("dark", dark);
      root.classList.remove("light");
      if (settings.theme === "spectrum") root.dataset["streamTheme"] = "spectrum";
      else delete root.dataset["streamTheme"];
      root.classList.toggle("reduce-motion", settings.reduceMotion);
      root.dataset["streamAccent"] = settings.accent;

      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", dark ? THEME_COLORS.dark : THEME_COLORS.light);

      if (Capacitor.isNativePlatform()) {
        // Capacitor's "Dark" style means light icons, for dark backgrounds.
        void import("@capacitor/status-bar")
          .then(({ StatusBar, Style }) =>
            StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }),
          )
          .catch(() => undefined);
      }
    };

    apply();
    try {
      localStorage.setItem(THEME_STORAGE_KEY, settings.theme);
      localStorage.setItem(ACCENT_STORAGE_KEY, settings.accent);
    } catch {
      // Storage can be unavailable (private mode); the theme still applies for this session.
    }

    if (settings.theme !== "system") return;
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [settings]);

  return null;
}
