import { Link } from "@tanstack/react-router";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { triggerHaptic } from "../lib/haptics";
import { useTranslation } from "../lib/i18n";

const pill =
  "flex h-14 w-full items-center gap-3 rounded-full border border-foreground/15 bg-surface px-5 text-foreground";

/** Looks like the search field but opens the Search screen when tapped. */
export function SearchPillLink() {
  const { t } = useTranslation();
  return (
    <Link
      to="/search"
      onClick={() => triggerHaptic("light")}
      aria-label={t("Search titles")}
      className={`${pill} transition active:scale-[0.99]`}
    >
      <Search className="size-6 shrink-0 text-foreground/70" strokeWidth={1.7} />
      <span className="flex-1 text-left text-base text-muted-foreground">{t("Search....")}</span>
      <SlidersHorizontal className="size-6 shrink-0" strokeWidth={1.7} aria-hidden="true" />
    </Link>
  );
}

/** The real search field. The filter button toggles the Movies/Series filter. */
export function SearchPillInput({
  value,
  onChange,
  onSubmit,
  filterActive,
  onToggleFilter,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  filterActive: boolean;
  onToggleFilter: () => void;
}) {
  const { t } = useTranslation();
  return (
    <form
      role="search"
      className={`${pill} focus-within:border-primary`}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <Search className="size-6 shrink-0 text-foreground/70" strokeWidth={1.7} />
      <input
        autoFocus
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={t("Search....")}
        aria-label={t("Search titles")}
        enterKeyHint="search"
        className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label={t("Clear search")}
          className="rounded-full p-1 text-foreground/50 hover:text-foreground"
        >
          <X className="size-5" />
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          triggerHaptic("selection");
          onToggleFilter();
        }}
        aria-label={t("Filter results")}
        aria-pressed={filterActive}
        className={`rounded-full p-1 transition ${filterActive ? "text-primary" : ""}`}
      >
        <SlidersHorizontal className="size-6" strokeWidth={1.7} />
      </button>
    </form>
  );
}
