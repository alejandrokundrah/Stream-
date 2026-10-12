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
  "clipboard-read *",
  "clipboard-write *",
].join("; ");

/**
 * Keep every provider iframe configured the same way. A provider still owns its
 * controls, but these permissions prevent the host app from silently denying
 * fullscreen, autoplay, PiP, or encrypted playback in mobile webviews.
 */
export const EmbeddedPlayerFrame = forwardRef<HTMLIFrameElement, EmbeddedPlayerFrameProps>(
  (
    {
      allow = DEFAULT_ALLOW,
      loading = "eager",
      // Preserve the browser's long-standing default. A few providers use the
      // referring app URL for anti-hotlink checks; stripping it can make a
      // frame appear loaded while its controls cannot start playback.
      referrerPolicy = "no-referrer-when-downgrade",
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
      playsInline
    />
  ),
);
EmbeddedPlayerFrame.displayName = "EmbeddedPlayerFrame";
