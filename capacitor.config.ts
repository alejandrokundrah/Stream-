import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.streamplus.app",
  appName: "STREAM+",
  webDir: ".output/public",
  // The WebView is white until the page paints; match the app so there is no flash after the splash.
  backgroundColor: "#090a0f",
  android: {
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: "#090a0f",
      showSpinner: false,
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#090a0f",
      overlaysWebView: true,
    },
  },
};

export default config;
