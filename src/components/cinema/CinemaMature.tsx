import type { RefObject } from "react";
import { KeyRound, Loader2, Lock, Play, Search, ShieldCheck, Star, X } from "lucide-react";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import { formatAddedAt, formatCount, type MatureVideo } from "../../lib/eporner";
import {
  CinemaBackButton,
  CinemaBell,
  CinemaChip,
  CinemaMessage,
  CinemaScreen,
  CinemaSectionHeading,
} from "./CinemaChrome";

type Option = { value: string; label: string };

type CinemaMatureProps = {
  /** False until the page has mounted and the PIN state is known. */
  mounted: boolean;
  unlocked: boolean;
  hasPin: boolean;
  acknowledged: boolean;
  onAcknowledge: () => void;
  onContinue: () => void;
  onLock: () => void;
  queryDraft: string;
  onQueryDraft: (value: string) => void;
  onSubmit: () => void;
  onClearFilters: () => void;
  categories: Option[];
  category: string;
  onCategory: (value: string) => void;
  sorts: Option[];
  sort: string;
  onSort: (value: string) => void;
  periods: Option[];
  period: string;
  onPeriod: (value: string) => void;
  showPeriods: boolean;
  summary: string;
  heading: string;
  browsing: boolean;
  hidePreviews: boolean;
  onToggleHidePreviews: () => void;
  loading: boolean;
  error: boolean;
  emptyText: string | null;
  videos: MatureVideo[];
  revealed: Record<string, boolean>;
  onReveal: (id: string) => void;
  onPlay: (video: MatureVideo) => void;
  loadMoreRef: RefObject<HTMLDivElement | null>;
  loadingMore: boolean;
};

/**
 * Cinema skin 18+: the same PIN gate, search, categories, sort, previews and catalog as the classic
 * page, drawn like the rest of the skin. The route keeps the gate, the data and the player.
 */
export function CinemaMature(props: CinemaMatureProps) {
  const { t } = useTranslation();

  return (
    <CinemaScreen>
      <header className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center px-5 pb-5 pt-2">
        <CinemaBackButton />
        <h1 className="text-center text-[30px] font-bold tracking-tight">18+</h1>
        <div className="flex justify-end">
          <CinemaBell />
        </div>
      </header>

      {!props.mounted ? (
        <div
          aria-hidden="true"
          className="mx-5 h-72 animate-pulse rounded-[32px] bg-white/[0.07]"
        />
      ) : !props.unlocked ? (
        <Gate {...props} />
      ) : (
        <Catalog {...props} t={t} />
      )}
    </CinemaScreen>
  );
}

function Gate({
  hasPin,
  acknowledged,
  onAcknowledge,
  onContinue,
}: Pick<CinemaMatureProps, "hasPin" | "acknowledged" | "onAcknowledge" | "onContinue">) {
  const { t } = useTranslation();
  return (
    <section className="mx-5 rounded-[32px] bg-[#121212] p-6">
      <div className="flex items-center gap-4">
        <div className="flex size-14 shrink-0 items-center justify-center rounded-full bg-white/10">
          {hasPin ? <KeyRound className="size-7" /> : <ShieldCheck className="size-7" />}
        </div>
        <div className="min-w-0">
          <h2 className="text-[22px] font-bold leading-tight">
            {hasPin ? t("Enter your 18+ PIN") : t("Create your 18+ PIN")}
          </h2>
          <p className="mt-1 text-[14px] leading-snug text-white/55">
            {hasPin
              ? t("This section stays locked until the PIN is verified.")
              : t("A 4–8 digit PIN is required before the 18+ catalog can load.")}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onAcknowledge}
        aria-pressed={acknowledged}
        className="mt-6 flex w-full items-center gap-4 rounded-[24px] bg-white/[0.07] p-4 text-left transition active:scale-[0.98]"
      >
        <span
          className={`flex size-7 shrink-0 items-center justify-center rounded-full border-2 transition ${
            acknowledged ? "border-white bg-white text-black" : "border-white/30 text-transparent"
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
          >
            <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="text-[15px] leading-snug text-white/85">
          {t("I am 18 or older and accept that this section contains explicit adult content.")}
        </span>
      </button>

      <button
        type="button"
        disabled={!acknowledged}
        onClick={onContinue}
        className="mt-4 h-[56px] w-full rounded-full bg-white text-[18px] font-bold text-black transition active:scale-[0.98] disabled:opacity-35"
      >
        {hasPin ? t("Unlock 18+ section") : t("Create PIN and continue")}
      </button>

      <p className="mt-4 text-center text-[12px] leading-relaxed text-white/40">
        {t(
          "The PIN is hashed (SHA-256) and stored only on this device. There is no account and no server-side record — clearing site data removes it.",
        )}
      </p>
    </section>
  );
}

function Catalog(props: CinemaMatureProps & { t: (key: string) => string }) {
  const { t } = props;
  return (
    <>
      <div className="px-5">
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            props.onSubmit();
          }}
          className="flex h-[52px] items-center gap-3 rounded-full bg-white/[0.09] px-4 text-white/55 transition focus-within:bg-white/[0.14] focus-within:text-white"
        >
          <Search className="size-[26px] shrink-0 text-white/80" strokeWidth={1.9} />
          <input
            value={props.queryDraft}
            onChange={(event) => props.onQueryDraft(event.target.value)}
            placeholder={t("Search the adult catalog…")}
            aria-label={t("Search the adult catalog")}
            enterKeyHint="search"
            className="min-w-0 flex-1 bg-transparent text-[19px] font-medium text-white outline-none placeholder:text-white/55"
          />
          {props.queryDraft && (
            <button
              type="button"
              onClick={props.onClearFilters}
              aria-label={t("Clear search")}
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition active:scale-90"
            >
              <X className="size-4" strokeWidth={2.4} />
            </button>
          )}
        </form>
      </div>

      <ChipGroup label={t("Categories")} className="mt-5">
        {props.categories.map((option) => (
          <CinemaChip
            key={option.value}
            active={props.category === option.value}
            onClick={() => props.onCategory(option.value)}
          >
            {option.label}
          </CinemaChip>
        ))}
      </ChipGroup>

      <ChipGroup label={t("Sort")} className="mt-3">
        {props.sorts.map((option) => (
          <CinemaChip
            key={option.value}
            active={props.sort === option.value}
            onClick={() => props.onSort(option.value)}
          >
            {option.label}
          </CinemaChip>
        ))}
      </ChipGroup>

      {props.showPeriods && (
        <ChipGroup label={t("Period")} className="mt-3">
          {props.periods.map((option) => (
            <CinemaChip
              key={option.value}
              active={props.period === option.value}
              onClick={() => props.onPeriod(option.value)}
            >
              {option.label}
            </CinemaChip>
          ))}
        </ChipGroup>
      )}

      <div className="mt-5 flex items-center justify-between gap-3 px-5">
        <p className="min-w-0 truncate text-[13px] text-white/50">{props.summary}</p>
        <div className="flex shrink-0 items-center gap-2">
          {!props.browsing && (
            <button
              type="button"
              aria-pressed={props.hidePreviews}
              onClick={() => {
                triggerHaptic("light");
                props.onToggleHidePreviews();
              }}
              className={`rounded-full px-4 py-2 text-[13px] font-semibold transition active:scale-95 ${
                props.hidePreviews ? "bg-white text-black" : "bg-white/[0.09] text-white/75"
              }`}
            >
              {t("Hide previews")}
            </button>
          )}
          <button
            type="button"
            onClick={props.onLock}
            className="flex items-center gap-1.5 rounded-full bg-white/[0.09] px-4 py-2 text-[13px] font-semibold text-white/85 transition active:scale-95"
          >
            <Lock className="size-3.5" />
            {t("Lock")}
          </button>
        </div>
      </div>

      <div className="mt-6">
        <CinemaSectionHeading title={props.heading} />
      </div>

      <div className="mt-4">
        {props.loading ? (
          <div className="grid grid-cols-2 gap-3 px-5 desk:grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] desk:gap-5" aria-hidden="true">
            {Array.from({ length: 6 }).map((_, index) => (
              <div
                key={index}
                className="aspect-video animate-pulse rounded-[22px] bg-white/[0.07]"
              />
            ))}
          </div>
        ) : props.error ? (
          <CinemaMessage
            title={t("The 18+ provider is unavailable right now. Please try again shortly.")}
          />
        ) : props.emptyText ? (
          <div>
            <CinemaMessage title={props.emptyText} />
            <div className="mt-4 flex justify-center">
              <CinemaChip active={false} onClick={props.onClearFilters}>
                {t("Clear search and category")}
              </CinemaChip>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-3 gap-y-6 px-5 desk:grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] desk:gap-5 desk:gap-y-8">
            {props.videos.map((video) => (
              <Card
                key={video.id}
                video={video}
                masked={props.hidePreviews && !props.revealed[video.id] && !props.browsing}
                onReveal={() => props.onReveal(video.id)}
                onPlay={() => props.onPlay(video)}
              />
            ))}
          </div>
        )}

        <div ref={props.loadMoreRef} className="flex h-16 items-center justify-center">
          {props.loadingMore && <Loader2 className="size-6 animate-spin text-white/60" />}
        </div>
      </div>
    </>
  );
}

function ChipGroup({
  label,
  className,
  children,
}: {
  label: string;
  className: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`no-scrollbar flex gap-2.5 overflow-x-auto px-5 [scrollbar-width:none] desk:flex-wrap desk:overflow-visible ${className}`}
    >
      {children}
    </div>
  );
}

function Card({
  video,
  masked,
  onReveal,
  onPlay,
}: {
  video: MatureVideo;
  masked: boolean;
  onReveal: () => void;
  onPlay: () => void;
}) {
  const { t } = useTranslation();
  const added = formatAddedAt(video.addedAt);
  return (
    <button
      type="button"
      onClick={() => {
        triggerHaptic(masked ? "light" : "medium");
        if (masked) onReveal();
        else onPlay();
      }}
      className="block min-w-0 text-left transition active:scale-95"
    >
      <div className="relative aspect-video overflow-hidden rounded-[22px] bg-white/[0.08]">
        {video.thumbnail ? (
          <img
            src={video.thumbnail}
            alt=""
            loading="lazy"
            className={`size-full object-cover ${masked ? "blur-xl" : ""}`}
          />
        ) : (
          <div className="flex size-full items-center justify-center">
            <Play className="size-5 text-white/50" />
          </div>
        )}
        <span className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2.5 py-1 text-[12px] font-semibold backdrop-blur-md">
          {video.duration}
        </span>
        {masked && (
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="rounded-full bg-black/65 px-4 py-2 text-[12px] font-bold uppercase tracking-wider">
              {t("Tap to reveal")}
            </span>
          </span>
        )}
      </div>
      <p
        className={`mt-2.5 line-clamp-2 text-[15px] font-semibold leading-tight ${
          masked ? "text-white/40" : ""
        }`}
      >
        {masked ? t("Hidden title") : video.title}
      </p>
      <p className="mt-1 flex items-center gap-2 text-[12px] text-white/50">
        <span className="inline-flex items-center gap-1">
          <Star className="size-3 fill-current" />
          {video.rating > 0 ? video.rating.toFixed(1) : "—"}
        </span>
        <span className="truncate">{t("{count} views", { count: formatCount(video.views) })}</span>
        {added && <span className="hidden min-[400px]:inline">{added}</span>}
      </p>
    </button>
  );
}
