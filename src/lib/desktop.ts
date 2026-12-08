/**
 * The Windows app (Electron) hands the page its native features through `window.streamDesktop`:
 * the mpv player and the offline downloader. Everywhere else this is undefined.
 */
declare global {
  interface Window {
    streamDesktop?: {
      call: (plugin: string, method: string, args?: unknown) => Promise<unknown>;
    };
  }
}

export const isDesktopApp = (): boolean =>
  typeof window !== "undefined" && window.streamDesktop !== undefined;

/** A Capacitor-style plugin whose methods run in the desktop app's main process. */
export function desktopPlugin<T>(name: string, methods: string[]): T {
  const plugin: Record<string, (args?: unknown) => Promise<unknown>> = {};
  for (const method of methods) {
    plugin[method] = (args) => {
      if (!window.streamDesktop) return Promise.reject(new Error("Not available here"));
      return window.streamDesktop.call(name, method, args);
    };
  }
  return plugin as T;
}
