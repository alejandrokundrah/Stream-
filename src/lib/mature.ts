import { useEffect, useState } from "react";
import { useAdultPinGate } from "./library-supabase";
import { useProfiles } from "./profiles-supabase";
import { useProfileSettings } from "./settings-supabase";

/**
 * Whether adult titles may appear in browse and search lists. Same rule the
 * header uses for the 18+ tab: not in Kids Mode, the profile's "Show 18+
 * content" toggle is on, and a parental PIN is set. Stays false until mounted
 * so server and first client render agree.
 */
export function useAllowMature(): boolean {
  const { isKids, activeProfile } = useProfiles();
  const { settings } = useProfileSettings(activeProfile?.id);
  const gate = useAdultPinGate();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  return mounted && !isKids && settings?.matureContent === true && gate.hasPin;
}
