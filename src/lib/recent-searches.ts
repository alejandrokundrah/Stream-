import { useCallback, useEffect, useState } from "react";

const KEY = "streamplus:recent-searches";
const LIMIT = 8;

function read(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string").slice(0, LIMIT)
      : [];
  } catch {
    return [];
  }
}

function write(items: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // Storage can be unavailable (private mode); the list just won't persist.
  }
}

/** The user's last few search terms, kept on this device only. */
export function useRecentSearches() {
  const [items, setItems] = useState<string[]>([]);

  useEffect(() => setItems(read()), []);

  const add = useCallback((term: string) => {
    const clean = term.trim();
    if (clean.length < 2) return;
    const next = [clean, ...read().filter((item) => item.toLowerCase() !== clean.toLowerCase())];
    const trimmed = next.slice(0, LIMIT);
    write(trimmed);
    setItems(trimmed);
  }, []);

  const remove = useCallback((term: string) => {
    const next = read().filter((item) => item !== term);
    write(next);
    setItems(next);
  }, []);

  const clear = useCallback(() => {
    write([]);
    setItems([]);
  }, []);

  return { items, add, remove, clear };
}
