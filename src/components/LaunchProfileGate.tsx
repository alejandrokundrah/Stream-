import { useNavigate, useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  hasPickedProfileThisLaunch,
  isProfileFlowPath,
  markProfilePickedThisLaunch,
  useProfiles,
} from "../lib/profiles-supabase";

/** Screens that must stay reachable without picking a profile first. */
const OPEN_PATHS = ["/reset-password", "/delete-account", "/download"];

/**
 * Every time the app is opened (not when it is only switched back to), asks "Who's watching?"
 * before showing anything, so a child who picks the phone up can't land in a standard profile
 * that was left active. Accounts with a single profile have nothing to choose and skip it.
 */
export function LaunchProfileGate() {
  const navigate = useNavigate();
  const pathname = useLocation().pathname;
  const { profiles, loading } = useProfiles();
  // null until we have read sessionStorage on the client.
  const [picked, setPicked] = useState<boolean | null>(null);
  // If the profiles never load, stop hiding the page rather than leave a blank screen.
  const [gaveUp, setGaveUp] = useState(false);

  useEffect(() => {
    setPicked(hasPickedProfileThisLaunch());
    const timer = window.setTimeout(() => setGaveUp(true), 2500);
    return () => window.clearTimeout(timer);
  }, []);

  // Choosing a profile marks the launch in sessionStorage just before the page changes, so read it
  // fresh rather than trusting `picked`, which is a render behind at that moment. Trusting the stale
  // value covered the page and sent people straight back to the chooser right after they had picked
  // a profile and entered its PIN.
  const pickedNow = picked === false && hasPickedProfileThisLaunch() ? true : picked;

  const exempt = isProfileFlowPath(pathname) || OPEN_PATHS.includes(pathname);
  // Signed out (no profiles) or only one profile: nothing to choose.
  const nothingToChoose = !loading && profiles.length < 2;

  useEffect(() => {
    if (picked !== false) return;
    if (hasPickedProfileThisLaunch()) {
      setPicked(true);
      return;
    }
    if (loading) return;
    if (nothingToChoose) {
      if (profiles.length === 1) markProfilePickedThisLaunch();
      setPicked(profiles.length === 1 ? true : false);
      return;
    }
    if (exempt) return;
    void navigate({ to: "/profiles", replace: true });
  }, [picked, loading, nothingToChoose, exempt, profiles.length, navigate]);

  // Picking a profile on the chooser marks this launch as done.
  useEffect(() => {
    if (picked === false && hasPickedProfileThisLaunch()) setPicked(true);
  }, [picked, pathname]);

  // Lift the pre-paint hiding (see the root head) as soon as it is known what to show: the chooser
  // itself, a launch that has nothing to choose, one that already picked, or a load that gave up.
  useEffect(() => {
    if (picked === null && !gaveUp) return;
    if (pickedNow === false && !exempt && !gaveUp && !(!loading && profiles.length < 2)) return;
    document.documentElement.classList.remove("launch-pending");
  }, [picked, pickedNow, exempt, gaveUp, loading, profiles.length]);

  // Hide the page behind the redirect so the active profile's content never flashes.
  const covering = pickedNow === false && !exempt && !nothingToChoose;
  const loadingCover = pickedNow === false && !exempt && loading && !gaveUp;
  if (!covering && !loadingCover) return null;
  return (
    <div aria-hidden="true" className="fixed inset-0 z-[300]" style={{ background: "#090a0f" }} />
  );
}
