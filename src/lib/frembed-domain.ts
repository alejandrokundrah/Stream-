import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";

const FALLBACK = "frembed.uno";
const STORAGE_KEY = "frembed-domain";

function stored(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) || FALLBACK;
  } catch {
    return FALLBACK;
  }
}

function apiBase(): string | null {
  if (!Capacitor.isNativePlatform()) return "";
  const origin = import.meta.env["VITE_MUSIC_API_ORIGIN"] as string | undefined;
  return origin ? origin.replace(/\/$/, "") : null;
}

/** Frembed's current domain: last known value at once, refreshed from the server in the background. */
export function useFrembedDomain(): string {
  const [domain, setDomain] = useState(stored);
  useEffect(() => {
    const base = apiBase();
    if (base === null) return;
    let cancelled = false;
    fetch(`${base}/api/frembed-domain`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { domain?: string } | null) => {
        if (cancelled || !data?.domain) return;
        setDomain(data.domain);
        try {
          localStorage.setItem(STORAGE_KEY, data.domain);
        } catch {
          // ignore
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return domain;
}
