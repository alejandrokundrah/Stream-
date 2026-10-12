import { forwardRef, type IframeHTMLAttributes } from "react";

type EmbeddedPlayerFrameProps = Omit<IframeHTMLAttributes<HTMLIFrameElement>, "allow"> & {
  /** Permissions commonly required by modern video providers inside a frame. */
  allow?: string;
};

const DEFAULT_ALLOW = [
  "autoplay *",
  "fullscreen *",
  "picture-in-picture *",
  "encrypted-media *",
  "accelerometer *",
  "gyroscope *",
  "web-share *",
].join("; ");

/**
 * Keep every provider iframe configured the same way. A provider still owns its
 * controls, but these permissions prevent the host app from silently denying
 * fullscreen, autoplay, PiP, or encrypted playback in mobile webviews.
 *
 * Using "no-referrer" to avoid issues with embed providers that block requests
 * from unknown referrers. Some providers check the referrer to prevent hotlinking.
 */
export const EmbeddedPlayerFrame = forwardRef<HTMLIFrameElement, EmbeddedPlayerFrameProps>(
  (
    {
      allow = DEFAULT_ALLOW,
      loading = "eager",
      // Use "no-referrer" to prevent embed providers from blocking requests
      // due to referrer checks. Some streaming embeds block if referrer doesn't
      // match their allowed domains.
      referrerPolicy = "no-referrer",
      ...props
    },
    ref,
  ) => (
    <iframe
      {...props}
      ref={ref}
      allow={allow}
      loading={loading}
      referrerPolicy={referrerPolicy}
      frameBorder="0"
      scrolling="no"
      allowFullScreen
    />
  ),
);
EmbeddedPlayerFrame.displayName = "EmbeddedPlayerFrame";
