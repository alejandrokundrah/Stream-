import type { YtVideo } from "./youtube";

/** Shorts can run up to 3 minutes, but nearly all are under one. */
export const SHORT_CERTAIN_SECONDS = 60;
export const SHORT_MAX_SECONDS = 180;
const SHORTS_TAG = /#shorts?\b/i;

/**
 * The Videos feed leaves out Shorts. The YouTube API has no "is a Short" flag, so this goes by
 * length and the #shorts tag. Treating everything under 3 minutes as a Short also hid ordinary
 * videos of that length (a 2:31 music video, for one), so they never showed up in search.
 */
export function isRegularVideo(
  video: Pick<YtVideo, "live" | "durationSeconds" | "title" | "description">,
): boolean {
  if (video.live) return true;
  if (video.durationSeconds <= SHORT_CERTAIN_SECONDS) return false;
  if (
    video.durationSeconds <= SHORT_MAX_SECONDS &&
    SHORTS_TAG.test(`${video.title} ${video.description ?? ""}`)
  ) {
    return false;
  }
  return true;
}
