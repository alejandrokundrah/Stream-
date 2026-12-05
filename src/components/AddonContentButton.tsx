import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Loader2, Puzzle, Radio } from "lucide-react";
import { useNativePlayerEnabled } from "../lib/native-player";
import { triggerHaptic } from "../lib/haptics";
import { useTranslation } from "../lib/i18n";
import {
  catalogKey,
  catalogPool,
  catalogTitle,
  fetchAddonCatalog,
  refreshAddons,
  useAddons,
  type AddonMeta,
  type AddonSection,
  type CatalogRef,
} from "../lib/addons";
import { CinemaAddonStreams } from "./cinema/CinemaAddonStreams";
import { useOpenAddonMeta } from "./cinema/CinemaAddonRails";
import { CinemaChip } from "./cinema/CinemaChrome";

const LABELS: Record<AddonSection, string> = {
  sports: "Add-on Sports",
  live: "Add-on Live TV",
  movies: "Add-on Movies",
  series: "Add-on Series",
  kids: "Add-on Kids",
};

const PAGE = 60;

/**
 * A button on a page that opens everything the viewer's add-ons offer for it: sports add-ons on
 * Sports, IPTV and channel add-ons on Live TV, movie / series catalogs on their pages. It only
 * shows while "Use my own add-ons" is on.
 */
export function AddonContentButton({ section }: { section: AddonSection }) {
  const { t } = useTranslation();
  const enabled = useNativePlayerEnabled();
  const [open, setOpen] = useState(false);
  if (!enabled) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => {
          triggerHaptic("medium");
          setOpen(true);
        }}
        className="force-dark fixed bottom-[calc(6.25rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-12 items-center gap-2 rounded-full bg-white px-5 text-[15px] font-bold text-black shadow-lg shadow-black/50 transition active:scale-95 desk:bottom-8"
      >
        <Puzzle className="size-4" /> {t(LABELS[section])}
      </button>
      {open && <AddonContentView section={section} onClose={() => setOpen(false)} />}
    </>
  );
}

function AddonContentView({ section, onClose }: { section: AddonSection; onClose: () => void }) {
  const { t } = useTranslation();
  const addons = useAddons();
  const [filter, setFilter] = useState<string>("all");
  const [playing, setPlaying] = useState<AddonMeta | null>(null);
  const { open, busy, missing } = useOpenAddonMeta();

  const [refreshing, setRefreshing] = useState(true);
  useEffect(() => {
    // Add-ons saved by an older version may not know their catalogs yet, so read the manifests
    // again every time this view opens, not only once per session.
    let alive = true;
    refreshAddons(true)
      .catch(() => {})
      .finally(() => alive && setRefreshing(false));
    return () => {
      alive = false;
    };
  }, []);

  const pool = useMemo(() => catalogPool(addons, section), [addons, section]);
  const sources = useMemo(() => {
    const seen = new Map<string, string>();
    for (const ref of pool) seen.set(ref.addon.id, ref.addon.name);
    return [...seen.entries()];
  }, [pool]);
  const shown = filter === "all" ? pool : pool.filter((ref) => ref.addon.id === filter);

  return (
    <div
      className="force-dark fixed inset-0 z-[70] overflow-y-auto bg-black pb-24 text-white"
      role="dialog"
      aria-label={t(LABELS[section])}
    >
      <header className="sticky top-0 z-10 flex items-center gap-3 bg-black/90 px-5 pb-3 pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur">
        <button
          type="button"
          onClick={onClose}
          aria-label={t("Back")}
          className="flex size-[52px] items-center justify-center rounded-full bg-white/[0.09] active:scale-90"
        >
          <ArrowLeft className="size-6" />
        </button>
        <h1 className="text-[26px] font-bold tracking-tight">{t(LABELS[section])}</h1>
      </header>

      {sources.length > 1 && (
        <div className="no-scrollbar flex gap-2.5 overflow-x-auto px-5 pb-4 [scrollbar-width:none]">
          <CinemaChip active={filter === "all"} onClick={() => setFilter("all")}>
            {t("All")}
          </CinemaChip>
          {sources.map(([id, name]) => (
            <CinemaChip key={id} active={filter === id} onClick={() => setFilter(id)}>
              {name}
            </CinemaChip>
          ))}
        </div>
      )}

      {pool.length === 0 && refreshing ? (
        <p className="flex items-center justify-center gap-2 px-6 pt-10 text-[15px] text-white/60">
          <Loader2 className="size-4 animate-spin" /> {t("Loading your add-ons…")}
        </p>
      ) : pool.length === 0 ? (
        <div className="px-6 pt-10 text-center text-[15px] leading-relaxed text-white/60">
          <p>
            {t(
              "None of your add-ons offers content for this page yet. Add one in Settings > Native player, or check that it is switched on.",
            )}
          </p>
          <ul className="mt-5 space-y-1 text-left text-[13px] text-white/45">
            {addons.map((a) => (
              <li key={a.id}>
                {a.name}: {a.enabled === false ? "off" : `${a.catalogs?.length ?? 0} lists`}
                {a.configurationRequired ? ", needs setup" : ""}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="space-y-8">
          {shown.map((ref) => (
            <CatalogBlock
              key={catalogKey(ref)}
              source={ref}
              busy={busy}
              onOpenTitle={(meta) => void open(meta)}
              onOpenLive={(meta) => {
                triggerHaptic("medium");
                setPlaying(meta);
              }}
            />
          ))}
        </div>
      )}

      {missing && (
        <p role="status" className="px-5 pt-4 text-[15px] text-white/60">
          {missing}
        </p>
      )}
      {playing && (
        <CinemaAddonStreams
          title={playing.name}
          streamRef={{ type: playing.type, id: playing.id }}
          hideFallback
          onClose={() => setPlaying(null)}
          onFallback={() => setPlaying(null)}
          onProgress={() => setPlaying(null)}
        />
      )}
    </div>
  );
}

function CatalogBlock({
  source,
  busy,
  onOpenTitle,
  onOpenLive,
}: {
  source: CatalogRef;
  busy: string | null;
  onOpenTitle: (meta: AddonMeta) => void;
  onOpenLive: (meta: AddonMeta) => void;
}) {
  const { t } = useTranslation();
  const [extra, setExtra] = useState<AddonMeta[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [done, setDone] = useState(false);
  const key = catalogKey(source);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["addon-catalog", key],
    queryFn: () => fetchAddonCatalog(source),
    staleTime: 1000 * 60 * 15,
    retry: 1,
  });
  const items = [...(data ?? []), ...extra];

  const more = async () => {
    setLoadingMore(true);
    try {
      const next = await fetchAddonCatalog(source, { skip: items.length });
      const known = new Set(items.map((m) => `${m.type}:${m.id}`));
      const fresh = next.filter((m) => !known.has(`${m.type}:${m.id}`));
      if (fresh.length === 0) setDone(true);
      setExtra((current) => [...current, ...fresh]);
    } catch {
      setDone(true);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <section aria-label={catalogTitle(source)} className="px-5">
      <h2 className="mb-3 text-[19px] font-bold">{catalogTitle(source)}</h2>
      {isLoading && (
        <p className="flex items-center gap-2 text-[14px] text-white/50">
          <Loader2 className="size-4 animate-spin" /> {t("Loading…")}
        </p>
      )}
      {isError && (
        <p className="text-[14px] text-white/55">
          {t("This add-on did not answer for this list.")}
        </p>
      )}
      {!isLoading && !isError && items.length === 0 && (
        <p className="text-[14px] text-white/55">{t("Nothing in this list right now.")}</p>
      )}
      <div className="grid grid-cols-3 gap-3 desk:grid-cols-6">
        {items.slice(0, PAGE + extra.length).map((meta) => {
          const isTitle = meta.type === "movie" || meta.type === "series";
          return (
            <button
              key={`${meta.type}-${meta.id}`}
              type="button"
              onClick={() => (isTitle ? onOpenTitle(meta) : onOpenLive(meta))}
              aria-label={meta.name}
              className={`text-left transition active:scale-95 ${busy === meta.id ? "opacity-60" : ""}`}
            >
              <span
                className={`flex items-center justify-center overflow-hidden rounded-[22px] bg-white/[0.09] ${
                  isTitle ? "aspect-[0.7]" : "aspect-square p-3"
                }`}
              >
                {meta.poster ? (
                  <img
                    src={meta.poster}
                    alt=""
                    loading="lazy"
                    className={`size-full ${isTitle ? "object-cover object-top" : "object-contain"}`}
                  />
                ) : isTitle ? null : (
                  <Radio className="size-8 text-white/50" />
                )}
              </span>
              <span className="mt-1.5 block truncate text-[13px] font-semibold">{meta.name}</span>
            </button>
          );
        })}
      </div>
      {items.length >= 20 && !done && (
        <button
          type="button"
          onClick={() => void more()}
          disabled={loadingMore}
          className="mt-4 flex h-11 items-center justify-center rounded-full bg-white/[0.12] px-6 text-[14px] font-semibold active:scale-95 disabled:opacity-50"
        >
          {loadingMore ? <Loader2 className="size-4 animate-spin" /> : t("Load more")}
        </button>
      )}
    </section>
  );
}
