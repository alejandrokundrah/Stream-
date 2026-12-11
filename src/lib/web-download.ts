import type { AddonStream } from "./addons";

/**
 * Saving a video from the website (no Android or Windows app). The browser does the work: the file
 * is streamed straight to a file the viewer picks (Chrome, Edge), or collected and saved when the
 * browser has no file picker. Servers that block cross-site reads can't be streamed this way, so
 * the link is opened in a new tab as a last resort, where the browser's own save works.
 */
type SaveHandle = { createWritable: () => Promise<WritableStream<Uint8Array> & { close: () => Promise<void> }> };
type PickerWindow = Window & {
  showSaveFilePicker?: (options: { suggestedName: string }) => Promise<SaveHandle>;
};

function safeName(text: string) {
  return text.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "video";
}

function extensionOf(url: string) {
  const match = /\.([a-z0-9]{2,4})(?:\?|#|$)/i.exec(url.split("?")[0] ?? "");
  return match?.[1]?.toLowerCase() ?? "mp4";
}

export const canWebDownload = () => typeof window !== "undefined";

export type WebDownloadResult = "saved" | "opened";

export async function webDownload(
  stream: AddonStream,
  title: string,
  onProgress: (percent: number | null) => void,
  suffix = "",
): Promise<WebDownloadResult> {
  if (/\.m3u8(\?|$)/i.test(stream.url)) {
    throw new Error("This source is a live-style stream (HLS) and cannot be saved offline.");
  }
  const fileName = `${safeName(title)}${suffix}.${extensionOf(stream.url)}`;
  const picker = (window as PickerWindow).showSaveFilePicker;

  // The picker needs the tap that started the download, so ask for the file before fetching.
  let handle: SaveHandle | null = null;
  if (picker) {
    try {
      handle = await picker.call(window, { suggestedName: fileName });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new Error("Download cancelled.");
      }
    }
  }

  try {
    const response = await fetch(stream.url, {
      ...(stream.headers ? { headers: stream.headers } : {}),
      credentials: "omit",
    });
    if (!response.ok || !response.body) throw new Error("bad response");
    const total = Number(response.headers.get("content-length")) || 0;
    const reader = response.body.getReader();
    let received = 0;
    const report = () => onProgress(total ? Math.min(99, Math.round((received / total) * 100)) : null);

    if (handle) {
      const writable = await handle.createWritable();
      const writer = writable.getWriter();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        await writer.write(value);
        received += value.length;
        report();
      }
      await writer.close();
    } else {
      const chunks: BlobPart[] = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.length;
        report();
      }
      const url = URL.createObjectURL(
        new Blob(chunks, { type: response.headers.get("content-type") ?? "video/mp4" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }
    onProgress(100);
    return "saved";
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    // Blocked by the other site (cross-site rules) or the network dropped: let the browser try.
    const link = document.createElement("a");
    link.href = stream.url;
    link.download = fileName;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    document.body.append(link);
    link.click();
    link.remove();
    return "opened";
  }
}
