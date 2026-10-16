/**
 * YouTube's IFrame Player API, loaded once and shared by every screen that plays a video
 * (Clips and Videos). The music player keeps its own copy of this loader.
 */

export type YtPlayer = {
  playVideo(): void;
  pauseVideo(): void;
  mute(): void;
  unMute(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  setPlaybackRate(rate: number): void;
  /** YouTube treats this as a request: it may keep a different quality if it can't serve it. */
  setPlaybackQuality(quality: string): void;
  getPlaybackQuality(): string;
  getAvailableQualityLevels(): string[];
  loadVideoById(videoId: string): void;
  destroy(): void;
};

export type YtApi = {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string;
      playerVars: Record<string, string | number>;
      events: {
        onReady?: (event: { target: YtPlayer }) => void;
        onStateChange?: (event: { data: number; target: YtPlayer }) => void;
        onError?: (event: { data: number }) => void;
      };
    },
  ) => YtPlayer;
};

type YtWindow = Window & { YT?: YtApi; onYouTubeIframeAPIReady?: () => void };

export const YT_ENDED = 0;
export const YT_PLAYING = 1;
export const YT_PAUSED = 2;

let youtubeApi: Promise<YtApi> | null = null;

export function loadYouTubeApi(): Promise<YtApi> {
  const ytWindow = window as unknown as YtWindow;
  if (ytWindow.YT?.Player) return Promise.resolve(ytWindow.YT);
  if (youtubeApi) return youtubeApi;
  youtubeApi = new Promise<YtApi>((resolve, reject) => {
    const previous = ytWindow.onYouTubeIframeAPIReady;
    ytWindow.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (ytWindow.YT?.Player) resolve(ytWindow.YT);
      else reject(new Error("The YouTube player could not be loaded."));
    };
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => reject(new Error("The YouTube player could not be loaded."));
      document.head.appendChild(script);
    }
  });
  youtubeApi.catch(() => {
    youtubeApi = null;
  });
  return youtubeApi;
}
