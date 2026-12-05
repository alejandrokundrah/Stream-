import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Radio } from "lucide-react";
import { useNativePlayerEnabled } from "../lib/native-player";
import { triggerHaptic } from "../lib/haptics";
import { useTranslation } from "../lib/i18n";
import { useCinemaSkin } from "../lib/skin";
import {
  catalogKey,
  catalogsForSection,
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
import { CinemaRail, CinemaSectionHeading } from "./cinema/CinemaChrome";

const MAX_RAILS = 8;
const STALE = 1000 * 60 * 15;

/**
 * Shelves from the viewer's add-ons for one app page: IPTV and channel add-ons on Live TV,
 * sports add-ons on Sports, movie / series / kids catalogs on their pages. Live items open a
 * source picker; titles open the normal title page.
 */
export function AddonSectionRails({ section }: { section: AddonSection }) {
  const enabled = useNativePlayerEnabled();
  const addons = useAddons();
  const cinema = useCinemaSkin();
  const [playing, setPlaying] = useState<AddonMeta | null>(null);
  const { open, busy, missing } = useOpenAddonMeta();

  useEffect(() => {
    void refreshAddons();
  }, []);

  const catalogs = useMemo(
    () => catalogsForSection(addons, section).slice(0, MAX_RAILS),
    [addons, section],
  );
  if (!enabled || catalogs.length === 0) return null;

  const rails = (
    <>
      {catalogs.map((source) => (
        <SectionRail
          key={catalogKey(source)}
          source={source}
          busy={busy}
          onOpenTitle={open}
          onOpenLive={(meta) => {
            triggerHaptic("medium");
            setPlaying(meta);
          }}
        />
      ))}
      {missing && (
        <p role="status" className="px-5 text-[15px] text-white/60">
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
    </>
  );

  // The shelves are drawn light-on-dark, so on the Classic skin they sit on a dark panel.
  return cinema ? (
    <div className="force-dark space-y-6 text-white">{rails}</div>
  ) : (
    <div className="force-dark mx-4 my-5 space-y-6 rounded-3xl bg-black py-5 text-white desk:mx-0">
      {rails}
    </div>
  );
}

function SectionRail({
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
  const key = catalogKey(source);
  const { data = [] } = useQuery({
    queryKey: ["addon-catalog", key],
    queryFn: () => fetchAddonCatalog(source),
    staleTime: STALE,
    retry: 0,
  });
  const items = data.slice(0, 24);
  if (items.length === 0) return null;

  return (
    <section aria-label={catalogTitle(source)}>
      <CinemaSectionHeading title={catalogTitle(source)} />
      <CinemaRail className="gap-3">
        {items.map((meta) => {
          const isTitle = meta.type === "movie" || meta.type === "series";
          return isTitle ? (
            <button
              key={`${meta.type}-${meta.id}`}
              type="button"
              aria-label={meta.name}
              onClick={() => onOpenTitle(meta)}
              className={`block aspect-[0.7] w-[30vw] min-w-[110px] max-w-[150px] shrink-0 overflow-hidden rounded-[22px] bg-white/[0.08] transition active:scale-95 ${
                busy === meta.id ? "opacity-60" : ""
              }`}
            >
              {meta.poster ? (
                <img
                  src={meta.poster}
                  alt=""
                  loading="lazy"
                  className="size-full object-cover object-top"
                />
              ) : (
                <span className="flex size-full items-center justify-center p-2 text-center text-xs">
                  {meta.name}
                </span>
              )}
            </button>
          ) : (
            <button
              key={`${meta.type}-${meta.id}`}
              type="button"
              aria-label={t("Watch {name}", { name: meta.name })}
              onClick={() => onOpenLive(meta)}
              className="block w-[42vw] min-w-[150px] max-w-[200px] shrink-0 text-left transition active:scale-95"
            >
              <span className="flex aspect-video items-center justify-center overflow-hidden rounded-[22px] bg-white/[0.09] p-3">
                {meta.poster ? (
                  <img
                    src={meta.poster}
                    alt=""
                    loading="lazy"
                    className="size-full object-contain"
                  />
                ) : (
                  <Radio className="size-8 text-white/50" />
                )}
              </span>
              <span className="mt-2 block truncate text-[14px] font-semibold">{meta.name}</span>
            </button>
          );
        })}
      </CinemaRail>
    </section>
  );
}
