import devices from "./ios-splash-devices.json";

/**
 * iOS has no launch screen for a home-screen web app unless the page names one, so without these
 * the app opens on a blank screen while it loads. They are plain black so they flow into the
 * LaunchIntro film. Safari picks the <link> whose media query
 * matches the device exactly, so there is one image per screen size and orientation.
 *
 * `device-width` / `device-height` stay in portrait terms on iOS whatever the orientation, which
 * is why both orientations use the same two numbers and only `orientation` differs.
 *
 * The images in public/splash are produced by scripts/generate-ios-splash.py from the same
 * ios-splash-devices.json, so add a new device there and re-run the script.
 */
export type SplashOrientation = "portrait" | "landscape";

export function splashHref(
  device: { width: number; height: number; dpr: number },
  orientation: SplashOrientation,
): string {
  const w = device.width * device.dpr;
  const h = device.height * device.dpr;
  return orientation === "portrait" ? `/splash/${w}x${h}.png` : `/splash/${h}x${w}.png`;
}

export function splashMedia(
  device: { width: number; height: number; dpr: number },
  orientation: SplashOrientation,
): string {
  return (
    `(device-width: ${device.width}px) and (device-height: ${device.height}px) ` +
    `and (-webkit-device-pixel-ratio: ${device.dpr}) and (orientation: ${orientation})`
  );
}

const orientations: SplashOrientation[] = ["portrait", "landscape"];

export const iosSplashLinks = devices.flatMap((device) =>
  orientations.map((orientation) => ({
    rel: "apple-touch-startup-image",
    href: splashHref(device, orientation),
    media: splashMedia(device, orientation),
  })),
);
