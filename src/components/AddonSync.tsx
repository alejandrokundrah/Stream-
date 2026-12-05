import { useEffect } from "react";
import { watchAddonSync } from "../lib/addons-sync";

/** Keeps the viewer's add-ons in step with their account (see addons-sync.ts). */
export function AddonSync() {
  useEffect(() => watchAddonSync(), []);
  return null;
}
