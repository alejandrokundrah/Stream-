import { useEffect, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { DISPLAY_MODE_EVENT, isTvActive } from "../../lib/display-mode";

type Direction = "left" | "right" | "up" | "down";

const KEY_TO_DIRECTION: Record<string, Direction | undefined> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

// Back buttons: Escape/Backspace, Android TV, Tizen (10009), webOS (461), Roku-style browsers.
const BACK_KEYS = new Set(["Escape", "GoBack", "BrowserBack", "XF86Back"]);
const BACK_CODES = new Set([10009, 461, 8]);

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function visible(element: HTMLElement): DOMRect | null {
  const rect = element.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return null;
  if (getComputedStyle(element).visibility === "hidden") return null;
  return rect;
}

/**
 * Picks the closest focusable element in the pressed direction, so a remote's arrow keys move
 * between cards, rails and the sidebar the way the eye expects.
 */
function moveFocus(direction: Direction): boolean {
  const current = document.activeElement as HTMLElement | null;
  const modal = document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
  const scope: ParentNode = modal ?? document;
  const candidates = [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)];

  const fromRect =
    current && current !== document.body && visible(current)
      ? current.getBoundingClientRect()
      : null;
  if (!fromRect) {
    const first = candidates.find((element) => visible(element) && element.offsetParent !== null);
    first?.focus();
    return Boolean(first);
  }

  const cx = fromRect.left + fromRect.width / 2;
  const cy = fromRect.top + fromRect.height / 2;
  let best: { element: HTMLElement; score: number } | null = null;
  for (const element of candidates) {
    if (element === current) continue;
    const rect = visible(element);
    if (!rect) continue;
    const ex = rect.left + rect.width / 2;
    const ey = rect.top + rect.height / 2;
    const dx = ex - cx;
    const dy = ey - cy;
    const along =
      direction === "left" ? -dx : direction === "right" ? dx : direction === "up" ? -dy : dy;
    if (along <= 4) continue;
    const across = direction === "left" || direction === "right" ? Math.abs(dy) : Math.abs(dx);
    // Strongly prefer elements in line with the current one.
    const score = along + across * 2.5;
    if (!best || score < best.score) best = { element, score };
  }
  if (!best) return false;
  best.element.focus({ preventScroll: true });
  best.element.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  return true;
}

/**
 * Makes the app usable with a TV remote: detects TV browsers (or `?tv=1`), marks <html> with
 * `data-tv` so the TV styling applies, maps the d-pad to focus movement and the remote's Back
 * button to "go back". On laptops and phones this does nothing.
 */
export function TvNavigation() {
  const pathname = useLocation().pathname;
  const [tv, setTv] = useState(false);

  // Decided after mount (the server cannot know), and again whenever the display mode changes.
  useEffect(() => {
    const decide = () => setTv(isTvActive());
    decide();
    window.addEventListener(DISPLAY_MODE_EVENT, decide);
    window.addEventListener("resize", decide);
    return () => {
      window.removeEventListener(DISPLAY_MODE_EVENT, decide);
      window.removeEventListener("resize", decide);
    };
  }, []);

  useEffect(() => {
    if (!tv) return;
    const root = document.documentElement;
    root.setAttribute("data-tv", "");

    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable;

      const direction = KEY_TO_DIRECTION[event.key];
      if (direction && !(typing && (direction === "left" || direction === "right"))) {
        if (moveFocus(direction)) event.preventDefault();
        return;
      }

      const isBack =
        BACK_KEYS.has(event.key) ||
        BACK_CODES.has(event.keyCode) ||
        (event.key === "Backspace" && !typing);
      if (isBack && !typing) {
        // Open sheets and players close themselves on Escape; only navigate when nothing is open.
        if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
        if (window.history.length > 1) {
          event.preventDefault();
          window.history.back();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      root.removeAttribute("data-tv");
    };
  }, [tv]);

  // After each page change put focus on the first thing in the page, not back in the sidebar.
  useEffect(() => {
    if (!tv) return;
    const timer = window.setTimeout(() => {
      // Skip anything hidden at this screen size (phone-only controls inside the page).
      const first = [...document.querySelectorAll<HTMLElement>("main a[href], main button")].find(
        (element) => visible(element) !== null,
      );
      first?.focus({ preventScroll: true });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [pathname, tv]);

  return null;
}
