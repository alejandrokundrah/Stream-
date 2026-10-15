import { useEffect } from "react";
import { clearDeviceRegistration, HEARTBEAT_MS, reportDevice } from "../lib/devices";
import { supabase } from "../lib/supabase";

/**
 * Keeps this device on the account's Devices list while the app is open. If the owner removed
 * this device there, it signs itself out here.
 */
export function DeviceHeartbeat() {
  useEffect(() => {
    let active = true;
    const beat = async () => {
      if (!active || document.hidden) return;
      try {
        if ((await reportDevice()) === "removed") {
          clearDeviceRegistration();
          await supabase.auth.signOut({ scope: "local" });
          window.location.assign("/signin?removed=1");
        }
      } catch (error) {
        // Most likely the devices table has not been set up yet; never get in the way of the app.
        console.warn("Device check-in failed:", error);
      }
    };
    void beat();
    const timer = window.setInterval(() => void beat(), HEARTBEAT_MS);
    const onVisible = () => void beat();
    document.addEventListener("visibilitychange", onVisible);
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") void beat();
    });
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      subscription.unsubscribe();
    };
  }, []);
  return null;
}
