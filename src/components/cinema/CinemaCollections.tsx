import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronLeft, MoreHorizontal, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { confirmAction } from "../../lib/confirm";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import {
  MAX_COLLECTION_NAME,
  collectionHas,
  useCollections,
  type Collection,
  type CollectionItem,
} from "../../lib/collections";
import { posterUrl, searchTitles, trendingTitles, type BrowseTitle } from "../../lib/tmdb-browse";
import { CinemaChip, CinemaMessage, CinemaSectionHeading } from "./CinemaChrome";

const SUGGESTIONS = ["Horror", "Comedy", "Action", "Favorites", "Date night"];

/** Bottom sheet shell shared by the collection dialogs. */
export function CinemaSheet({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(event) => event.stopPropagation()}
        className="max-h-[88dvh] w-full max-w-xl overflow-y-auto rounded-t-[34px] bg-[#121212] px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5 text-white animate-in slide-in-from-bottom duration-200"
      >
        {children}
      </div>
    </div>
  );
}

/** Asks for a collection name, with a few quick ideas when making a new one. */
export function CollectionNameSheet({
  title,
  confirmLabel,
  initial = "",
  suggestions = false,
  onSubmit,
  onClose,
}: {
  title: string;
  confirmLabel: string;
  initial?: string;
  suggestions?: boolean;
  onSubmit: (name: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(initial);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => field.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, []);
  const ready = name.trim().length > 0;
  const submit = () => {
    if (!ready) return;
    triggerHaptic("medium");
    onSubmit(name);
  };

  return (
    <CinemaSheet label={title} onClose={onClose}>
      <div className="flex items-center justify-between">
        <h2 className="text-[26px] font-bold tracking-tight">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("Close")}
          className="flex size-11 items-center justify-center rounded-full bg-white/[0.12] transition active:scale-90"
        >
          <X className="size-5" />
        </button>
      </div>

      <form
        className="mt-5"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <input
          ref={field}
          value={name}
          maxLength={MAX_COLLECTION_NAME}
          onChange={(event) => setName(event.target.value)}
          placeholder={t("Collection name")}
          aria-label={t("Collection name")}
          enterKeyHint="done"
          autoComplete="off"
          className="h-[58px] w-full rounded-full border border-transparent bg-white/[0.09] px-6 text-[19px] font-medium text-white outline-none placeholder:text-white/45 focus:border-white/60"
        />

        {suggestions && (
          <div className="mt-4 flex flex-wrap gap-2">
            {SUGGESTIONS.map((idea) => (
              <CinemaChip key={idea} active={name.trim() === idea} onClick={() => setName(idea)}>
                {t(idea)}
              </CinemaChip>
            ))}
          </div>
        )}

        <button
          type="submit"
          disabled={!ready}
          className="mt-6 h-[56px] w-full rounded-full bg-white text-[18px] font-bold text-black transition active:scale-[0.98] disabled:opacity-35"
        >
          {confirmLabel}
        </button>
      </form>
    </CinemaSheet>
  );
}

/** Up to four posters of a collection as one square cover. */
function Cover({ collection, className }: { collection: Collection; className: string }) {
  const posters = collection.items
    .map((item) => posterUrl(item.posterPath))
    .filter((url): url is string => Boolean(url))
    .slice(0, 4);
  return (
    <div
      className={`grid grid-cols-2 grid-rows-2 gap-0.5 overflow-hidden bg-white/[0.06] ${className}`}
    >
      {posters.length === 1 ? (
        <img
          src={posters[0]}
          alt=""
          loading="lazy"
          className="col-span-2 row-span-2 size-full object-cover"
        />
      ) : (
        Array.from({ length: 4 }).map((_, index) => {
          const url = posters[index];
          return url ? (
            <img key={index} src={url} alt="" loading="lazy" className="size-full object-cover" />
          ) : (
            <span key={index} className="bg-white/[0.04]" />
          );
        })
      )}
    </div>
  );
}

/** "My Collections": the viewer's own lists as covers, and a card to make a new one. */
export function CollectionsSection({ onOpen }: { onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const { collections, create, canCreate } = useCollections();
  const [creating, setCreating] = useState(false);

  return (
    <section aria-label={t("My Collections")} className="mb-7">
      <CinemaSectionHeading title={t("My Collections")} />
      <div className="touch-rail no-scrollbar mt-4 flex gap-3 overflow-x-auto px-5 [scrollbar-width:none]">
        {canCreate && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic("light");
              setCreating(true);
            }}
            className="flex w-[38vw] min-w-[140px] max-w-[180px] shrink-0 flex-col items-center justify-center gap-3 rounded-[28px] border-2 border-dashed border-white/25 text-white/80 transition active:scale-95"
          >
            <span className="flex size-14 items-center justify-center rounded-full bg-white/10">
              <Plus className="size-7" strokeWidth={1.9} />
            </span>
            <span className="text-[16px] font-semibold">{t("New collection")}</span>
          </button>
        )}
        {collections.map((collection) => (
          <button
            key={collection.id}
            type="button"
            onClick={() => {
              triggerHaptic("light");
              onOpen(collection.id);
            }}
            className="w-[38vw] min-w-[140px] max-w-[180px] shrink-0 rounded-[28px] bg-[#121212] p-2 text-left transition active:scale-95"
          >
            <Cover collection={collection} className="aspect-square rounded-[22px]" />
            <p className="mt-2.5 truncate px-1.5 text-[16px] font-bold">{collection.name}</p>
            <p className="mb-1 truncate px-1.5 text-[13px] text-white/50">
              {t(collection.items.length === 1 ? "{count} title" : "{count} titles", {
                count: collection.items.length,
              })}
            </p>
          </button>
        ))}
      </div>

      {collections.length === 0 && (
        <p className="mt-3 px-6 text-[14px] leading-snug text-white/50">
          {t("Make a collection like Horror or Date night and add the titles you want to it.")}
        </p>
      )}

      {creating && (
        <CollectionNameSheet
          title={t("New collection")}
          confirmLabel={t("Create")}
          suggestions
          onClose={() => setCreating(false)}
          onSubmit={(name) => {
            const made = create(name);
            setCreating(false);
            if (made) onOpen(made.id);
          }}
        />
      )}
    </section>
  );
}

/** One collection: its titles, rename and delete, and a way to add more. */
export function CollectionDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { t } = useTranslation();
  const { collections, rename, remove, removeItem } = useCollections();
  const collection = collections.find((c) => c.id === id);
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [adding, setAdding] = useState(false);

  // The collection was deleted (or belongs to another profile): go back to the list.
  useEffect(() => {
    if (!collection) onBack();
  }, [collection, onBack]);
  if (!collection) return null;

  return (
    <>
      <header className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center px-5 pb-5 pt-2">
        <button
          type="button"
          aria-label={t("Go back")}
          onClick={() => {
            triggerHaptic("light");
            onBack();
          }}
          className="flex size-[52px] items-center justify-center rounded-full bg-white/[0.09] transition active:scale-90"
        >
          <ChevronLeft className="size-7" strokeWidth={2.2} />
        </button>
        <h1 className="truncate text-center text-[28px] font-bold tracking-tight">
          {collection.name}
        </h1>
        <div className="relative flex justify-end">
          <button
            type="button"
            aria-label={t("Collection options")}
            aria-expanded={menu}
            onClick={() => {
              triggerHaptic("light");
              setMenu((open) => !open);
            }}
            className="flex size-[52px] items-center justify-center rounded-full bg-white/[0.09] transition active:scale-90"
          >
            <MoreHorizontal className="size-6" />
          </button>
          {menu && (
            <>
              <button
                type="button"
                aria-label={t("Close")}
                className="fixed inset-0 z-40 cursor-default"
                onClick={() => setMenu(false)}
              />
              <ul
                role="menu"
                className="absolute right-0 top-full z-50 mt-2 w-52 overflow-hidden rounded-3xl border border-white/10 bg-[#161616] py-2 shadow-2xl"
              >
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenu(false);
                      setRenaming(true);
                    }}
                    className="flex w-full items-center gap-3 px-5 py-3 text-[17px] font-semibold text-white/90 active:bg-white/10"
                  >
                    <Pencil className="size-5" />
                    {t("Rename")}
                  </button>
                </li>
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenu(false);
                      void confirmAction({
                        title: t("Delete the collection {name}?", { name: collection.name }),
                        detail: t("The titles themselves are not deleted."),
                        confirmLabel: t("Delete"),
                        destructive: true,
                      }).then((confirmed) => {
                        if (confirmed) {
                          triggerHaptic("medium");
                          remove(collection.id);
                        }
                      });
                    }}
                    className="flex w-full items-center gap-3 px-5 py-3 text-[17px] font-semibold text-[#ff6b78] active:bg-white/10"
                  >
                    <Trash2 className="size-5" />
                    {t("Delete")}
                  </button>
                </li>
              </ul>
            </>
          )}
        </div>
      </header>

      <div className="px-5">
        <p className="mb-4 text-[15px] text-white/50">
          {t(collection.items.length === 1 ? "{count} title" : "{count} titles", {
            count: collection.items.length,
          })}
        </p>
        <button
          type="button"
          onClick={() => {
            triggerHaptic("medium");
            setAdding(true);
          }}
          className="flex h-14 w-full items-center justify-center gap-2.5 rounded-full bg-white text-[18px] font-bold text-black transition active:scale-[0.98]"
        >
          <Plus className="size-5" strokeWidth={2.6} />
          {t("Add titles")}
        </button>
      </div>

      <div className="mt-6">
        {collection.items.length === 0 ? (
          <CinemaMessage
            title={t("This collection is empty")}
            text={t("Tap Add titles to search for movies and series to put in it.")}
          />
        ) : (
          <div className="grid grid-cols-3 gap-x-3 gap-y-5 px-5">
            {collection.items.map((item) => (
              <div key={`${item.mediaType}-${item.mediaId}`} className="relative min-w-0">
                <Link
                  to="/title/$id/$type"
                  params={{ id: item.mediaId, type: item.mediaType }}
                  aria-label={item.title}
                  onClick={() => triggerHaptic("light")}
                  className="block aspect-[0.67] overflow-hidden rounded-[22px] bg-white/[0.08] transition active:scale-95"
                >
                  {posterUrl(item.posterPath) ? (
                    <img
                      src={posterUrl(item.posterPath) ?? ""}
                      alt=""
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  ) : (
                    <span className="flex size-full items-center justify-center p-3 text-center text-xs font-semibold text-white/70">
                      {item.title}
                    </span>
                  )}
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic("light");
                    removeItem(collection.id, item);
                  }}
                  aria-label={t("Remove {title} from this collection", { title: item.title })}
                  className="absolute right-1.5 top-1.5 flex size-8 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-md transition active:scale-90"
                >
                  <X className="size-4" strokeWidth={2.4} />
                </button>
                <p className="mt-2 line-clamp-2 text-[14px] font-semibold leading-tight">
                  {item.title}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {renaming && (
        <CollectionNameSheet
          title={t("Rename collection")}
          confirmLabel={t("Save")}
          initial={collection.name}
          onClose={() => setRenaming(false)}
          onSubmit={(name) => {
            rename(collection.id, name);
            setRenaming(false);
          }}
        />
      )}
      {adding && <AddTitlesScreen collectionId={collection.id} onClose={() => setAdding(false)} />}
    </>
  );
}

function entryFor(title: BrowseTitle): CollectionItem {
  return {
    mediaId: String(title.id),
    mediaType: title.type,
    title: title.name,
    posterPath: title.poster,
  };
}

/** Full-screen search for titles to add to one collection. */
function AddTitlesScreen({ collectionId, onClose }: { collectionId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { collections, toggle } = useCollections();
  const collection = collections.find((c) => c.id === collectionId);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);
  const searching = debounced.length >= 2;

  const { data, isLoading, isError } = useQuery({
    queryKey: ["collection-titles", searching ? debounced : "trending"],
    queryFn: () => (searching ? searchTitles(debounced) : trendingTitles()),
    staleTime: 1000 * 60 * 10,
  });

  if (!collection) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("Add titles")}
      className="fixed inset-0 z-[70] overflow-y-auto bg-black pb-10 pt-[max(0.75rem,env(safe-area-inset-top))] text-white animate-in slide-in-from-bottom duration-200"
    >
      <div className="mx-auto max-w-xl">
        <header className="flex items-center gap-3 px-5 pb-4 pt-2">
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Done")}
            className="flex size-[52px] shrink-0 items-center justify-center rounded-full bg-white/[0.09] transition active:scale-90"
          >
            <ChevronLeft className="size-7" strokeWidth={2.2} />
          </button>
          <label className="flex h-[52px] min-w-0 flex-1 items-center gap-3 rounded-full bg-white/[0.09] px-4 text-white/55 focus-within:bg-white/[0.14] focus-within:text-white">
            <Search className="size-[26px] shrink-0 text-white/80" strokeWidth={1.9} />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("Search movies and series")}
              aria-label={t("Search movies and series")}
              enterKeyHint="search"
              className="min-w-0 flex-1 bg-transparent text-[19px] font-medium text-white outline-none placeholder:text-white/55"
            />
          </label>
        </header>

        <div className="px-5 pb-3">
          <p className="text-[15px] text-white/50">
            {t("Adding to {name}", { name: collection.name })}
            {" · "}
            {t(collection.items.length === 1 ? "{count} title" : "{count} titles", {
              count: collection.items.length,
            })}
          </p>
        </div>

        <CinemaSectionHeading title={searching ? t("Results") : t("Trending now")} />
        <ul className="mt-4 space-y-3 px-5">
          {isLoading &&
            Array.from({ length: 5 }).map((_, index) => (
              <li key={index} className="h-[104px] animate-pulse rounded-[28px] bg-white/[0.07]" />
            ))}
          {data?.map((title) => {
            const entry = entryFor(title);
            const added = collectionHas(collection, entry);
            return (
              <li
                key={`${title.type}-${title.id}`}
                className="flex items-center gap-4 rounded-[28px] bg-[#121212] p-3"
              >
                <div className="aspect-[0.67] w-[64px] shrink-0 overflow-hidden rounded-[16px] bg-white/[0.08]">
                  {title.poster && (
                    <img
                      src={title.poster}
                      alt=""
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-[17px] font-bold leading-snug">{title.name}</p>
                  <p className="mt-0.5 truncate text-[14px] text-white/50">
                    {[title.type === "tv" ? t("Series") : t("Movie"), title.year]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <button
                  type="button"
                  aria-pressed={added}
                  aria-label={
                    added
                      ? t("Remove {title} from this collection", { title: title.name })
                      : t("Add {title} to this collection", { title: title.name })
                  }
                  onClick={() => {
                    triggerHaptic(added ? "light" : "medium");
                    toggle(collection.id, entry);
                  }}
                  className={`mr-1 flex size-11 shrink-0 items-center justify-center rounded-full transition active:scale-90 ${
                    added ? "bg-white text-black" : "bg-white/[0.12] text-white"
                  }`}
                >
                  {added ? (
                    <Check className="size-5" strokeWidth={2.8} />
                  ) : (
                    <Plus className="size-5" strokeWidth={2.4} />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        {isError && <CinemaMessage title={t("Search is temporarily unavailable.")} />}
        {!isLoading && !isError && data?.length === 0 && (
          <CinemaMessage title={t("No titles matched that search.")} />
        )}
      </div>
    </div>
  );
}
