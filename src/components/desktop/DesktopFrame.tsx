import { useLocation } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { DesktopSidebar } from "./DesktopSidebar";
import { isProfileFlowPath } from "../../lib/profiles-supabase";

/**
 * Wraps every screen. On phones it renders its children untouched. On desktop and TV it adds the
 * sidebar and leaves room for it; the sign-in and profile screens stay full-screen.
 */
export function DesktopFrame({ children }: { children: ReactNode }) {
  const pathname = useLocation().pathname;
  const fullScreen = isProfileFlowPath(pathname);
  return (
    <div className={`relative min-h-screen ${fullScreen ? "" : "desk:pl-[var(--desk-sidebar-w)]"}`}>
      {!fullScreen && <DesktopSidebar />}
      {children}
    </div>
  );
}
