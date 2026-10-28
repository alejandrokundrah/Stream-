import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { tmdbFetch } from "../lib/tmdb-client";
import { posterUrl, searchTitles, type BrowseTitle } from "../lib/tmdb-browse";

import { useTranslation } from "../lib/i18n";
/** Stored value for a blocked title. The profile filter understands `movie:123` / `tv:123`. */
const blockKey = (title: Pick<BrowseTitle, "id" | "type">) => `${title.type}:${title.id}`;

const nameCache = new Map<string, string>();

/** Readable label for a stored block entry; legacy bare IDs fall back to "Title ID 123". */
function useBlockedLabel(entry: string) {
  const [label, setLabel] = useState(() => nameCache.get(entry) ?? "");
  useEffect(() => {
    const cached = nameCache.get(entry);
    if (cached) {
      setLabel(cached);
      return;
    }
    const [type, id] = entry.split(":");
    if (!id || (type !== "movie" && type !== "tv")) return;
    let cancelled = false;
    tmdbFetch<{ title?: string; name?: string }>(`${type}/${id}`)
      .then((data) => {
        const name = data.title ?? data.name;
        if (!name) return;
        nameCache.set(entry, name);
        if (!cancelled) setLabel(name);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [entry]);
  if (label) return label;
  const [type, id] = entry.split(":");
  return id ? `${type === "tv" ? "Series" : "Movie"} ${id}` : `Title ID ${entry}`;
}

function BlockedChip({ entry, onRemove }: { entry: string; onRemove: () => void }) {
  const label = useBlockedLabel(entry);
  return (
    <button
      type="button"
      onClick={onRemove}
      aria-label={`Unblock ${label}`}
      className="inline-flex max-w-full items-center gap-1 rounded-full bg-red-400/10 px-3 py-1 text-[11px] text-red-200"
    >
      <span className="truncate">{label}</span>
      <X className="size-3 shrink-0" />
    </button>
  );
}

export function BlockedTitlesPicker({
  blocked,
  onChange,
}: {
  blocked: string[];
  onChange: (next: string[]) => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<BrowseTitle[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setLoading(false);
      setFailed(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      searchTitles(q)
        .then((rows) => {
          if (cancelled) return;
          setResults(rows.slice(0, 8));
          setFailed(false);
        })
        .catch(() => {
          if (!cancelled) setFailed(true);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const isBlocked = (title: BrowseTitle) =>
    blocked.includes(blockKey(title)) || blocked.includes(String(title.id));

  const block = (title: BrowseTitle) => {
    if (isBlocked(title)) return;
    nameCache.set(blockKey(title), title.name);
    onChange([...blocked, blockKey(title)]);
    setQuery("");
    setResults([]);
  };

  return (
    <div className="p-4">
      <p className="text-xs text-muted-foreground">
        {t("Search for a movie or series to block it for this profile.")}
      </p>
      <div className="relative mt-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground/40" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("Search movies & series")}
          aria-label={t("Search titles to block")}
          className="h-10 w-full rounded-xl border border-white/10 bg-black/20 pl-9 pr-3 text-sm text-white outline-none focus:border-primary"
        />
      </div>

      {query.trim().length >= 2 && (
        <div className="mt-2 overflow-hidden rounded-xl border border-white/10 bg-black/20">
          {loading && results.length === 0 && (
            <p className="px-3 py-3 text-xs text-muted-foreground">{t("Searching…")}</p>
          )}
          {failed && (
            <p className="px-3 py-3 text-xs text-red-200">{t("Search failed. Try again.")}</p>
          )}
          {!loading && !failed && results.length === 0 && (
            <p className="px-3 py-3 text-xs text-muted-foreground">{t("No matches.")}</p>
          )}
          {results.map((title) => {
            const already = isBlocked(title);
            const poster = posterUrl(title.poster);
            return (
              <button
                key={blockKey(title)}
                type="button"
                disabled={already}
                onClick={() => block(title)}
                className="flex w-full items-center gap-3 border-b border-foreground/[0.06] px-3 py-2 text-left last:border-b-0 disabled:opacity-50"
              >
                {poster ? (
                  <img
                    src={poster}
                    alt=""
                    loading="lazy"
                    className="h-12 w-8 shrink-0 rounded object-cover"
                  />
                ) : (
                  <div className="h-12 w-8 shrink-0 rounded bg-foreground/10" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-foreground">
                    {title.name}
                  </span>
                  <span className="block text-[11px] text-muted-foreground">
                    {[title.year, title.type === "tv" ? "Series" : "Movie"]
                      .filter(Boolean)
                      .join(" • ")}
                  </span>
                </span>
                <span className="shrink-0 rounded-xl bg-foreground/10 px-3 py-1.5 text-xs font-bold text-foreground">
                  {already ? "Blocked" : "Block"}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {blocked.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {blocked.map((entry) => (
            <BlockedChip
              key={entry}
              entry={entry}
              onRemove={() => onChange(blocked.filter((item) => item !== entry))}
            />
          ))}
        </div>
      )}
    </div>
  );
}
