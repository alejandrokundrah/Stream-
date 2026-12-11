import { Link } from "@tanstack/react-router";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { triggerHaptic } from "../lib/haptics";
import { useTranslation } from "../lib/i18n";

const pill =
  "flex h-14 min-w-0 flex-1 items-center gap-3 rounded-full bg-surface px-5 text-foreground shadow-[0_0_0_1px_var(--border)]";
const round =
  "flex size-14 shrink-0 items-center justify-center rounded-full bg-surface text-foreground shadow-[0_0_0_1px_var(--border)] transition active:scale-90";

/** Looks like the search field but opens the Search screen when tapped. */
export function SearchPillLink() {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-3">
      <Link
        to="/search"
        onClick={() => triggerHaptic("light")}
        aria-label={t("Search titles")}
        className={`${pill} transition active:scale-[0.99]`}
      >
        <Search className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.8} />
        <span className="flex-1 truncate text-left text-[15px] text-muted-foreground">
          {t("Movies, series, shows...")}
        </span>
      </Link>
      <Link
        to="/search"
        onClick={() => triggerHaptic("light")}
        aria-label={t("Filter results")}
        className={round}
      >
        <SlidersHorizontal className="size-5" strokeWidth={1.8} />
      </Link>
    </div>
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
    <div className="flex items-center gap-3">
    <form
      role="search"
      className={`${pill} focus-within:shadow-[0_0_0_2px_var(--primary)]`}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <Search className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.8} />
      <input
        autoFocus
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={t("Movies, series, shows...")}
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
    </form>
      <button
        type="button"
        onClick={() => {
          triggerHaptic("selection");
          onToggleFilter();
        }}
        aria-label={t("Filter results")}
        aria-pressed={filterActive}
        className={`${round} ${filterActive ? "bg-primary! text-primary-foreground" : ""}`}
      >
        <SlidersHorizontal className="size-5" strokeWidth={1.8} />
      </button>
    </div>
  );
}
