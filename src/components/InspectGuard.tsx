import { useEffect } from "react";

/**
 * Discourages casual "right-click → Inspect" and the usual DevTools /
 * view-source shortcuts. This is a deterrent only: browsers always let a
 * determined user open DevTools, so never rely on it to protect secrets.
 * Disabled in dev so we can still debug. Text fields keep their normal
 * context menu (paste / spell-check).
 */
export function InspectGuard() {
  useEffect(() => {
    if (import.meta.env.DEV) return;

    const isEditable = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el?.closest?.("input, textarea, [contenteditable='true']");
    };

    const onContextMenu = (e: MouseEvent) => {
      if (isEditable(e.target)) return;
      e.preventDefault();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      const blocked =
        e.key === "F12" ||
        (mod && e.shiftKey && ["i", "j", "c", "k"].includes(k)) || // DevTools panels
        (e.metaKey && e.altKey && ["i", "j", "c", "u"].includes(k)) || // macOS
        (mod && k === "u") || // view source
        (mod && k === "s"); // save page
      if (blocked) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const onDragStart = (e: DragEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.tagName === "IMG") e.preventDefault();
    };

    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("dragstart", onDragStart);
    return () => {
      document.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("dragstart", onDragStart);
    };
  }, []);

  return null;
}
