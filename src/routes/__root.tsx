import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { Capacitor } from "@capacitor/core";

import appCss from "../styles.css?url";
import { closeTopOverlay } from "../lib/overlay";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { ThemeSync, themeBootScript } from "../components/ThemeSync";
import { iosSplashLinks } from "../lib/ios-splash";
import { useProfiles } from "../lib/profiles-supabase";
import { useProfileSettings } from "../lib/settings-supabase";
import { I18nProvider } from "../lib/i18n";

function NotFoundComponent() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">{t("Page not found")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("The page you're looking for doesn't exist or has been moved.")}
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t("Go home")}
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  const { t } = useTranslation();
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {t("This page didn't load")}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("Something went wrong on our end. You can try refreshing or head back home.")}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t("Try again")}
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            {t("Go home")}
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "STREAM+" },
      {
        name: "description",
        content: "Discover movies, series, anime, sports, and original stories on STREAM+.",
      },
      { name: "author", content: "STREAM+" },
      { name: "theme-color", content: "#090a0f" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "STREAM+" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "preconnect", href: "https://image.tmdb.org" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@600;700;800&family=Outfit:wght@400;500;600;700;800;900&family=Plus+Jakarta+Sans:wght@400;500;600;700;800;900&display=swap",
      },
      { rel: "icon", href: "/icons/icon-192.png", type: "image/png", sizes: "192x192" },
      { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png", sizes: "180x180" },
      ...iosSplashLinks,
      { rel: "manifest", href: "/site.webmanifest" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} suppressHydrationWarning />
        {/* On a fresh launch (nothing picked yet this launch) nothing of the app may paint until
            the launch gate has decided where to go, so Home can never show for a moment before
            "Who's watching". This runs before the first paint; the gate lifts it. The animation is
            a fail-safe that reveals the page after 3s if the app never starts. */}
        <style
          dangerouslySetInnerHTML={{
            __html:
              "html.launch-pending{color-scheme:dark}html.launch-pending,html.launch-pending body{background:#090a0f}html.launch-pending body>*{visibility:hidden;animation:launchReveal 0s 3s forwards}@keyframes launchReveal{to{visibility:visible}}",
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(sessionStorage.getItem('streamplus:profile-picked-this-launch')!=='1')document.documentElement.classList.add('launch-pending')}catch(e){}",
          }}
          suppressHydrationWarning
        />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

import { MobileNavBar } from "../components/MobileNavBar";
import { DesktopFrame } from "../components/desktop/DesktopFrame";
import { TvNavigation } from "../components/tv/TvNavigation";
import { TvSuggestion } from "../components/tv/TvSuggestion";
import { SignInRequiredHost } from "../lib/auth-gate";
import { MusicPlayerBar } from "../components/MusicPlayerBar";
import { PwaStatus } from "../components/PwaStatus";
import { LaunchProfileGate } from "../components/LaunchProfileGate";
import { LanguagePrompt } from "../components/LanguagePrompt";
import { SkinPrompt } from "../components/SkinPrompt";
import { UpdatePrompt } from "../components/UpdatePrompt";
import { AddonSync } from "../components/AddonSync";
import { OfflineGate } from "../components/OfflineGate";
import { EpisodeAlerts } from "../components/EpisodeAlerts";
import { installUiFeedback } from "../lib/ui-feedback";
import { CinemaConfirmHost } from "../components/cinema/CinemaConfirmHost";
import { InspectGuard } from "../components/InspectGuard";
import { AppIntro } from "../components/AppIntro";
import { DeviceHeartbeat } from "../components/DeviceHeartbeat";
import { MusicPlayerProvider } from "../lib/music-player";

import { useTranslation } from "../lib/i18n";
function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const { activeProfile } = useProfiles();
  const profileSettings = useProfileSettings(activeProfile.id);

  useEffect(() => installUiFeedback(), []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let removeBackListener: (() => void) | undefined;

    void import("@capacitor/app")
      .then(({ App }) =>
        App.addListener("backButton", ({ canGoBack }) => {
          if (closeTopOverlay()) return;
          if (canGoBack) window.history.back();
          else void App.exitApp();
        }),
      )
      .then((handle) => {
        removeBackListener = () => void handle.remove();
      })
      .catch(() => undefined);

    void import("@capacitor/status-bar")
      .then(({ StatusBar, Style }) =>
        Promise.all([
          StatusBar.setStyle({ style: Style.Dark }),
          // Overlay rather than paint the bar: a coloured status bar draws a
          // visible strip along the cutout edge while the player is fullscreen.
          StatusBar.setOverlaysWebView({ overlay: true }),
        ]),
      )
      .catch(() => undefined);

    return () => removeBackListener?.();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider language={profileSettings.settings?.interface_language}>
        <ThemeSync />
        <PwaStatus />
        <DeviceHeartbeat />
        <LaunchProfileGate />
        <OfflineGate />
        <UpdatePrompt />
        <SkinPrompt profileId={activeProfile.id} />
        <LanguagePrompt
          profileId={activeProfile.id}
          ready={profileSettings.settings !== null}
          current={profileSettings.settings?.interface_language}
        />
        <EpisodeAlerts />
        <AddonSync />
        <CinemaConfirmHost />
        <AppIntro />
        <InspectGuard />
        <SignInRequiredHost />
        <TvNavigation />
        <TvSuggestion />
        <MusicPlayerProvider>
          <DesktopFrame>
            {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
            <Outlet />
            <MusicPlayerBar />
            <MobileNavBar />
          </DesktopFrame>
        </MusicPlayerProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}
