import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useNativePlayerEnabled } from "../../lib/native-player";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import {
  browsableCatalogs,
  catalogKey,
  catalogTitle,
  fetchAddonCatalog,
  refreshAddons,
  searchableCatalogs,
  resolveMetaToTmdb,
  useAddons,
  type AddonMeta,
  type CatalogRef,
} from "../../lib/addons";
import { CinemaRail, CinemaSectionHeading, CinemaSeeAll } from "./CinemaChrome";

const STALE = 1000 * 60 * 30;
const MAX_PER_ADDON = 4;
const MAX_RAILS = 16;

/**
 * Opens a catalog item on the usual title page. Items from add-ons carry their own ids, so the
 * matching TMDB title is looked up first; if there is none the viewer is told.
 */
export function useOpenAddonMeta() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | null>(null);

  useEffect(() => {
    if (!missing) return;
    const timer = setTimeout(() => setMissing(null), 3500);
    return () => clearTimeout(timer);
  }, [missing]);

  const open = async (meta: AddonMeta) => {
    if (busy) return;
    triggerHaptic("light");
    setBusy(meta.id);
    const found = await resolveMetaToTmdb(meta);
    setBusy(null);
    if (!found) {
      setMissing(t("Could not find “{name}” to open.", { name: meta.name }));
      return;
    }
    void navigate({ to: "/title/$id/$type", params: { id: found.id, type: found.type } });
  };

  return { open, busy, missing };
}

/** Shelves from the viewer's catalog add-ons, under the built-in ones on Home. */
export function CinemaAddonRails() {
  const enabled = useNativePlayerEnabled();
  const addons = useAddons();
  // Add-ons saved by an older version learn their catalogs the first time Home opens.
  useEffect(() => {
    void refreshAddons();
  }, []);
  const catalogs = useMemo(() => {
    const perAddon = new Map<string, number>();
    return browsableCatalogs(addons)
      .filter((ref) => {
        const count = perAddon.get(ref.addon.id) ?? 0;
        perAddon.set(ref.addon.id, count + 1);
        return count < MAX_PER_ADDON;
      })
      .slice(0, MAX_RAILS);
  }, [addons]);
  const { open, busy, missing } = useOpenAddonMeta();
  if (!enabled || catalogs.length === 0) return null;

  return (
    <>
      {catalogs.map((source) => (
        <AddonRail key={catalogKey(source)} source={source} onOpen={open} busy={busy} />
      ))}
      {missing && (
        <p role="status" className="px-5 text-[15px] text-white/60">
          {missing}
        </p>
      )}
    </>
  );
}

function AddonRail({
  source,
  onOpen,
  busy,
}: {
  source: CatalogRef;
  onOpen: (meta: AddonMeta) => void;
  busy: string | null;
}) {
  const key = catalogKey(source);
  const { data = [] } = useQuery({
    queryKey: ["addon-catalog", key],
    queryFn: () => fetchAddonCatalog(source),
    staleTime: STALE,
    retry: 0,
  });
  const items = data.filter((meta) => meta.poster).slice(0, 20);
  if (items.length === 0) return null;

  return (
    <section aria-label={catalogTitle(source)}>
      <CinemaSectionHeading
        title={catalogTitle(source)}
        action={<CinemaSeeAll to="/explore" rail={key} />}
      />
      <CinemaRail className="gap-3">
        {items.map((meta) => (
          <button
            key={`${meta.type}-${meta.id}`}
            type="button"
            aria-label={meta.name}
            onClick={() => onOpen(meta)}
            className={`tv-lift block aspect-[0.7] w-[30vw] min-w-[110px] max-w-[150px] shrink-0 overflow-hidden rounded-[22px] bg-white/[0.08] transition active:scale-95 desk:w-44 desk:max-w-none ${
              busy === meta.id ? "opacity-60" : ""
            }`}
          >
            <img
              src={meta.poster ?? ""}
              alt=""
              loading="lazy"
              className="size-full object-cover object-top"
            />
          </button>
        ))}
      </CinemaRail>
    </section>
  );
}

/**
 * "From your add-ons" under Search results: every catalog that supports search (Cinemeta,
 * streaming catalogs, anime catalogs…) is asked for the typed text, like Stremio's search.
 */
export function CinemaAddonSearch({
  query,
  type,
}: {
  query: string;
  type: "all" | "movie" | "tv";
}) {
  const { t } = useTranslation();
  const enabled = useNativePlayerEnabled();
  const addons = useAddons();
  const [typed, setTyped] = useState(query.trim());
  // Wait for a pause in typing so each keystroke does not ask every add-on.
  useEffect(() => {
    const timer = setTimeout(() => setTyped(query.trim()), 450);
    return () => clearTimeout(timer);
  }, [query]);
  const catalogs = useMemo(
    () =>
      searchableCatalogs(addons)
        .filter((ref) => type === "all" || (type === "movie") === (ref.catalog.type === "movie"))
        .slice(0, 8),
    [addons, type],
  );
  const { open, busy, missing } = useOpenAddonMeta();
  if (!enabled || typed.length < 2 || catalogs.length === 0) return null;

  return (
    <section aria-label={t("From your add-ons")} className="mt-9 space-y-7">
      {catalogs.map((source) => (
        <AddonSearchRail
          key={catalogKey(source)}
          source={source}
          search={typed}
          onOpen={open}
          busy={busy}
        />
      ))}
      {missing && (
        <p role="status" className="px-5 text-[15px] text-white/60">
          {missing}
        </p>
      )}
    </section>
  );
}

function AddonSearchRail({
  source,
  search,
  onOpen,
  busy,
}: {
  source: CatalogRef;
  search: string;
  onOpen: (meta: AddonMeta) => void;
  busy: string | null;
}) {
  const { data = [] } = useQuery({
    queryKey: ["addon-search", catalogKey(source), search],
    queryFn: () => fetchAddonCatalog(source, { search }),
    staleTime: 1000 * 60 * 10,
    retry: 0,
  });
  const items = data.slice(0, 24);
  if (items.length === 0) return null;

  return (
    <div>
      <CinemaSectionHeading title={catalogTitle(source)} />
      <CinemaRail className="mt-3 gap-3">
        {items.map((meta) => (
          <button
            key={`${meta.type}-${meta.id}`}
            type="button"
            aria-label={meta.name}
            onClick={() => onOpen(meta)}
            className={`tv-lift block w-[30vw] min-w-[110px] max-w-[150px] shrink-0 text-left transition active:scale-95 desk:w-44 desk:max-w-none ${
              busy === meta.id ? "opacity-60" : ""
            }`}
          >
            <span className="block aspect-[0.7] overflow-hidden rounded-[22px] bg-white/[0.08]">
              {meta.poster && (
                <img
                  src={meta.poster}
                  alt=""
                  loading="lazy"
                  className="size-full object-cover object-top"
                />
              )}
            </span>
            <span className="mt-2 line-clamp-2 block text-[14px] font-semibold leading-tight">
              {meta.name}
            </span>
            {meta.year && <span className="block text-[12px] text-white/50">{meta.year}</span>}
          </button>
        ))}
      </CinemaRail>
    </div>
  );
}
