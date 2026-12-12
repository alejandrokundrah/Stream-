/**
 * Opens a stream in VLC from a web page. A page can't see which apps are installed, so it asks
 * the system to open VLC and lets the system decide: Android hands the link to VLC through an
 * intent (the Play Store page opens if VLC is missing), iPhone and iPad use VLC's own link scheme,
 * and computers use the `vlc://` protocol (it works where VLC registered it).
 */
export function openInVlc(url: string): void {
  const agent = navigator.userAgent;
  let target: string;
  if (/android/i.test(agent)) {
    const bare = url.replace(/^https?:\/\//i, "");
    const scheme = url.startsWith("http://") ? "http" : "https";
    const store = encodeURIComponent(
      "https://play.google.com/store/apps/details?id=org.videolan.vlc",
    );
    target = `intent://${bare}#Intent;scheme=${scheme};package=org.videolan.vlc;type=video/*;S.browser_fallback_url=${store};end`;
  } else if (/iphone|ipad|ipod/i.test(agent)) {
    target = `vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(url)}`;
  } else {
    target = `vlc://${url}`;
  }
  if (/android/i.test(agent)) {
    const link = document.createElement("a");
    link.href = target;
    link.rel = "noopener";
    document.body.append(link);
    link.click();
    link.remove();
    return;
  }
  // Safari shows "cannot open the page because the address is invalid" when the app behind a
  // link is not installed. Opening it from a hidden frame fails silently instead, so the page
  // can show its own "install VLC" message.
  const frame = document.createElement("iframe");
  frame.style.display = "none";
  frame.src = target;
  document.body.append(frame);
  window.setTimeout(() => frame.remove(), 3000);
}

/**
 * Opens VLC and says whether it took over: false when the page stayed in front (VLC is not
 * installed), so the caller can offer the download.
 */
export function openInVlcChecked(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    let left = false;
    const onHide = () => {
      if (document.visibilityState === "hidden") left = true;
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    openInVlc(url);
    window.setTimeout(() => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
      resolve(left);
    }, 1800);
  });
}
