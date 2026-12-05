import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Capacitor } from "@capacitor/core";
import { clearEpisodeAlerts, syncEpisodeAlerts } from "../lib/episode-alerts";
import { useProfiles } from "../lib/profiles-supabase";
import { useProfileSettings } from "../lib/settings-supabase";

/**
 * Keeps the Android new-episode alerts in step with the "New releases" setting, refreshes them
 * whenever the app opens or returns to the front, and opens the show when an alert is tapped.
 */
export function EpisodeAlerts() {
  const { activeProfile, isKids } = useProfiles();
  const { settings } = useProfileSettings(activeProfile?.id);
  const navigate = useNavigate();
  const enabled = settings?.notify_new_releases ?? false;

  useEffect(() => {
    if (!Capacitor.isNativePlatform() || !settings || !activeProfile) return;
    if (!enabled) {
      void clearEpisodeAlerts().catch(() => undefined);
      return;
    }
    const run = (force = false) =>
      void syncEpisodeAlerts({ kidsOnly: isKids, force }).catch(() => undefined);
    run(true);
    const onVisible = () => {
      if (!document.hidden) run();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [settings, activeProfile, enabled, isKids]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let remove: (() => void) | undefined;
    void import("@capacitor/local-notifications").then(async ({ LocalNotifications }) => {
      const handle = await LocalNotifications.addListener(
        "localNotificationActionPerformed",
        (event) => {
          const mediaId = (event.notification.extra as { mediaId?: string } | undefined)?.mediaId;
          if (mediaId)
            void navigate({ to: "/title/$id/$type", params: { id: mediaId, type: "tv" } });
        },
      );
      remove = () => void handle.remove();
    });
    return () => remove?.();
  }, [navigate]);

  return null;
}
