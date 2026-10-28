import { Capacitor } from "@capacitor/core";
import { Download, RefreshCw, Share, Wifi, WifiOff, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useProfiles } from "../lib/profiles";

import { useTranslation } from "../lib/i18n";
/** Chromium's install prompt event; not part of lib.dom. */
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISS_KEY = "streamplus:pwa-install-dismissed-at";
const DISMISS_MS = 14 * 24 * 60 * 60 * 1000;
const INSTALL_DELAY_MS = 8000;
const UPDATE_CHECK_MS = 60 * 60 * 1000;

function recentlyDismissed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY));
    return Number.isFinite(at) && at > 0 && Date.now() - at < DISMISS_MS;
  } catch {
    return false;
  }
}

function rememberDismissal(): void {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {
    // Storage disabled: the prompt may come back sooner, which is harmless.
  }
}

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos(): boolean {
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac, but only the iPad has a touch screen.
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

/**
 * Registers the service worker and tracks everything the install / update / offline banner needs.
 * Everything here is client-only, so the first render (and server render) is always empty.
 */
function usePwaStatus() {
  const [enabled, setEnabled] = useState(false);
  const [offline, setOffline] = useState(false);
  const [backOnline, setBackOnline] = useState(false);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [installReady, setInstallReady] = useState(false);
  const [iosHint, setIosHint] = useState(false);
  const updateRequested = useRef(false);
  const wasOffline = useRef(false);

  // The native app bundles its own assets, and a service worker inside an editor preview iframe
  // only causes stale pages, so neither gets one.
  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;
    setEnabled(true);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const sync = () => {
      const isOffline = !navigator.onLine;
      setOffline(isOffline);
      if (isOffline) {
        wasOffline.current = true;
        setBackOnline(false);
      } else if (wasOffline.current) {
        wasOffline.current = false;
        setBackOnline(true);
      }
    };
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, [enabled]);

  useEffect(() => {
    if (!backOnline) return;
    const timer = window.setTimeout(() => setBackOnline(false), 2500);
    return () => window.clearTimeout(timer);
  }, [backOnline]);

  useEffect(() => {
    if (!enabled || !("serviceWorker" in navigator)) return;

    if (import.meta.env.DEV) {
      // Never leave a worker behind from a production build on this origin while developing.
      void navigator.serviceWorker
        .getRegistrations()
        .then((registrations) =>
          registrations.forEach((registration) => void registration.unregister()),
        )
        .catch(() => undefined);
      return;
    }
    if (window.self !== window.top) return;

    let cancelled = false;
    let interval: number | undefined;
    let onVisible: (() => void) | undefined;

    const onControllerChange = () => {
      // The first install also fires this (clients.claim); only reload when the person asked.
      if (updateRequested.current) window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((registration) => {
        if (cancelled) return;

        if (registration.waiting && navigator.serviceWorker.controller) {
          setWaitingWorker(registration.waiting);
        }
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          worker?.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) {
              setWaitingWorker(worker);
            }
          });
        });

        const check = () => void registration.update().catch(() => undefined);
        onVisible = () => {
          if (document.visibilityState === "visible") check();
        };
        document.addEventListener("visibilitychange", onVisible);
        interval = window.setInterval(check, UPDATE_CHECK_MS);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      if (onVisible) document.removeEventListener("visibilitychange", onVisible);
      if (interval) window.clearInterval(interval);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || isStandalone()) return;

    const onPrompt = (event: Event) => {
      // Keep the event so the install happens from our banner, not Chrome's mini-infobar.
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallEvent(null);
      setIosHint(false);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    // Safari never fires beforeinstallprompt, so it gets a how-to hint instead.
    let iosTimer: number | undefined;
    if (isIos() && !recentlyDismissed()) {
      iosTimer = window.setTimeout(() => setIosHint(true), INSTALL_DELAY_MS);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      if (iosTimer) window.clearTimeout(iosTimer);
    };
  }, [enabled]);

  useEffect(() => {
    if (!installEvent || recentlyDismissed()) return;
    const timer = window.setTimeout(() => setInstallReady(true), INSTALL_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [installEvent]);

  const applyUpdate = useCallback(() => {
    if (!waitingWorker) return;
    updateRequested.current = true;
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
  }, [waitingWorker]);

  const install = useCallback(async () => {
    if (!installEvent) return;
    setInstallReady(false);
    try {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      if (choice.outcome === "dismissed") rememberDismissal();
    } catch {
      // The prompt can only be used once; nothing else to do.
    }
    setInstallEvent(null);
  }, [installEvent]);

  const dismissInstall = useCallback(() => {
    rememberDismissal();
    setInstallReady(false);
    setInstallEvent(null);
    setIosHint(false);
  }, []);

  const dismissUpdate = useCallback(() => setWaitingWorker(null), []);

  return {
    enabled,
    offline,
    backOnline,
    updateReady: waitingWorker !== null,
    canInstall: installEvent !== null && installReady && !recentlyDismissed(),
    iosHint,
    applyUpdate,
    install,
    dismissInstall,
    dismissUpdate,
  };
}

function Banner({
  icon,
  title,
  text,
  children,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[45] px-3 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-auto mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-border bg-surface/95 p-3 shadow-[var(--shadow-card)] backdrop-blur-xl animate-in fade-in slide-in-from-top-2 duration-200"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold leading-tight text-foreground">{title}</span>
          <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{text}</span>
        </span>
        {children}
      </div>
    </div>
  );
}

const primaryButton =
  "h-10 shrink-0 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground transition active:scale-95";
const iconButton =
  "flex size-10 shrink-0 items-center justify-center rounded-full text-foreground/60 transition hover:bg-foreground/[0.06] active:scale-90";

/**
 * Registers the service worker and shows one small banner at the top of the screen:
 * offline notice, "update ready", or an install prompt (a how-to hint on iOS).
 */
export function PwaStatus() {
  const { t } = useTranslation();
  const pwa = usePwaStatus();
  const { isKids } = useProfiles();

  if (!pwa.enabled) return null;

  if (pwa.offline) {
    return (
      <Banner
        icon={<WifiOff className="size-5" strokeWidth={1.9} />}
        title={t("You're offline")}
        text={t("Some titles and images may not load until you reconnect.")}
      />
    );
  }

  if (pwa.backOnline) {
    return (
      <Banner
        icon={<Wifi className="size-5" strokeWidth={1.9} />}
        title={t("Back online")}
        text={t("You're connected again.")}
      />
    );
  }

  if (pwa.updateReady) {
    return (
      <Banner
        icon={<RefreshCw className="size-5" strokeWidth={1.9} />}
        title={t("Update ready")}
        text={t("Refresh to get the latest version.")}
      >
        <button type="button" onClick={pwa.applyUpdate} className={primaryButton}>
          {t("Refresh")}
        </button>
        <button
          type="button"
          onClick={pwa.dismissUpdate}
          aria-label={t("Dismiss")}
          className={iconButton}
        >
          <X className="size-5" />
        </button>
      </Banner>
    );
  }

  // Install prompts are for adults deciding about their own device, not the Kids profile.
  if (isKids) return null;

  if (pwa.canInstall) {
    return (
      <Banner
        icon={<Download className="size-5" strokeWidth={1.9} />}
        title={t("Install STREAM+")}
        text={t("Get the full-screen app on your home screen.")}
      >
        <button type="button" onClick={() => void pwa.install()} className={primaryButton}>
          {t("Install")}
        </button>
        <button
          type="button"
          onClick={pwa.dismissInstall}
          aria-label={t("Not now")}
          className={iconButton}
        >
          <X className="size-5" />
        </button>
      </Banner>
    );
  }

  if (pwa.iosHint) {
    return (
      <Banner
        icon={<Share className="size-5" strokeWidth={1.9} />}
        title={t("Install STREAM+")}
        text={t("Tap Share, then Add to Home Screen.")}
      >
        <button
          type="button"
          onClick={pwa.dismissInstall}
          aria-label={t("Dismiss")}
          className={iconButton}
        >
          <X className="size-5" />
        </button>
      </Banner>
    );
  }

  return null;
}
