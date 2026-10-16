import { openExternal } from "./external-link";
import type { YtVideo } from "./youtube";

export const youtubeUrl = (video: Pick<YtVideo, "id">) =>
  `https://www.youtube.com/watch?v=${video.id}`;

/** Opens the share sheet, or copies the link where there isn't one. */
export async function shareVideo(video: YtVideo): Promise<void> {
  const url = `https://youtu.be/${video.id}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: video.title, url });
    } catch {
      /* cancelled */
    }
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    /* clipboard unavailable */
  }
}

export function openOnYoutube(video: Pick<YtVideo, "id">): void {
  void openExternal(youtubeUrl(video));
}
