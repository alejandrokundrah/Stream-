import { useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import { collectionHas, useCollections, type CollectionItem } from "../../lib/collections";
import { posterUrl } from "../../lib/tmdb-browse";
import { CinemaSheet, CollectionNameSheet } from "./CinemaCollections";

/**
 * Cinema skin "Add to collection": the viewer's collections with a check on the ones this title is
 * in, and a way to make a new one without leaving the title page.
 */
export function CinemaAddToCollection({
  item,
  onClose,
}: {
  item: CollectionItem;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { collections, toggle, create, add, canCreate } = useCollections();
  const [creating, setCreating] = useState(false);

  if (creating) {
    return (
      <CollectionNameSheet
        title={t("New collection")}
        confirmLabel={t("Create and add")}
        suggestions
        onClose={() => setCreating(false)}
        onSubmit={(name) => {
          const made = create(name);
          if (made) add(made.id, item);
          setCreating(false);
        }}
      />
    );
  }

  return (
    <CinemaSheet label={t("Add to collection")} onClose={onClose}>
      <div className="flex items-center justify-between">
        <h2 className="text-[26px] font-bold tracking-tight">{t("Add to collection")}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("Close")}
          className="flex size-11 items-center justify-center rounded-full bg-white/[0.12] transition active:scale-90"
        >
          <X className="size-5" />
        </button>
      </div>
      <p className="mt-1 truncate text-[15px] text-white/50">{item.title}</p>

      <ul className="mt-5 space-y-2.5">
        {collections.map((collection) => {
          const inside = collectionHas(collection, item);
          const cover = posterUrl(collection.items[0]?.posterPath);
          return (
            <li key={collection.id}>
              <button
                type="button"
                aria-pressed={inside}
                onClick={() => {
                  triggerHaptic(inside ? "light" : "medium");
                  toggle(collection.id, item);
                }}
                className="flex w-full items-center gap-4 rounded-[24px] bg-white/[0.07] p-3 text-left transition active:scale-[0.98]"
              >
                <span className="size-14 shrink-0 overflow-hidden rounded-[16px] bg-white/[0.08]">
                  {cover && <img src={cover} alt="" className="size-full object-cover" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[17px] font-bold">{collection.name}</span>
                  <span className="block text-[13px] text-white/50">
                    {t(collection.items.length === 1 ? "{count} title" : "{count} titles", {
                      count: collection.items.length,
                    })}
                  </span>
                </span>
                <span
                  className={`flex size-9 shrink-0 items-center justify-center rounded-full ${
                    inside ? "bg-white text-black" : "border-2 border-white/30 text-transparent"
                  }`}
                >
                  <Check className="size-5" strokeWidth={2.8} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {canCreate && (
        <button
          type="button"
          onClick={() => {
            triggerHaptic("light");
            setCreating(true);
          }}
          className="mt-4 flex h-14 w-full items-center justify-center gap-2.5 rounded-full bg-white text-[18px] font-bold text-black transition active:scale-[0.98]"
        >
          <Plus className="size-5" strokeWidth={2.6} />
          {t("New collection")}
        </button>
      )}
    </CinemaSheet>
  );
}
