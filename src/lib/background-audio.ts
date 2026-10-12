import { Plugin, WebPlugin } from "@capacitor/core";

export interface BackgroundAudioPlugin extends Plugin {
  initialize(): Promise<{ initialized: boolean }>;
  play(options: {
    url: string;
    title?: string;
    artist?: string;
    artworkUrl?: string;
    position?: number;
  }): Promise<{ playing: boolean }>;
  pause(): Promise<{ paused: boolean }>;
  stop(): Promise<{ stopped: boolean }>;
  seek(options: { position: number }): Promise<{ seeking: boolean }>;
  next(): Promise<{ next: boolean }>;
  previous(): Promise<{ previous: boolean }>;
  getState(): Promise<{ playing: boolean; position: number; duration: number }>;
}

export class BackgroundAudioWeb extends WebPlugin implements BackgroundAudioPlugin {
  async initialize(): Promise<{ initialized: boolean }> {
    return { initialized: false };
  }
  async play(): Promise<{ playing: boolean }> {
    return { playing: false };
  }
  async pause(): Promise<{ paused: boolean }> {
    return { paused: false };
  }
  async stop(): Promise<{ stopped: boolean }> {
    return { stopped: false };
  }
  async seek(): Promise<{ seeking: boolean }> {
    return { seeking: false };
  }
  async next(): Promise<{ next: boolean }> {
    return { next: false };
  }
  async previous(): Promise<{ previous: boolean }> {
    return { previous: false };
  }
  async getState(): Promise<{ playing: boolean; position: number; duration: number }> {
    return { playing: false, position: 0, duration: 0 };
  }
}

// Re-export for native plugin registration
export const BackgroundAudio = new BackgroundAudioWeb();
