import { isDesktopApp } from "../lib/desktop";
import { useEffect, useMemo, useState, type ComponentType } from "react";
import { setPlayerPrefs, usePlayerPrefs } from "../lib/skip-segments";
import { AddonManager } from "./cinema/AddonManager";
import {
  isNativePlayerAvailable,
  setNativeEngine,
  setNativePlayerEnabled,
  useNativeEngine,
  useNativePlayerEnabled,
  type NativeEngine,
} from "../lib/native-player";
import {
  setTorrentStreaming,
  setTorrentUpload,
  useTorrentStreamingSetting,
  useTorrentUploadSetting,
} from "../lib/torrent";
import {
  SOUND_PACKS,
  playUiSound,
  setFeedbackPrefs,
  useFeedbackPrefs,
  type SoundPack,
} from "../lib/ui-feedback";
import { getDisplayMode, setDisplayMode, type DisplayMode } from "../lib/display-mode";
import {
  SKIN_OPTIONS,
  setSkin,
  useCinemaSkinAnywhere as useCinemaSkin,
  useSkin,
} from "../lib/skin";
import { CinemaAppBar } from "./cinema/CinemaChrome";
import { BlobDefs } from "./cinema/CinemaCollection";
import { Link, useNavigate } from "@tanstack/react-router";
import { supabase } from "../lib/supabase";
import {
  ArrowLeft,
  Bell,
  BookOpen,
  Check,
  ChevronRight,
  CircleHelp,
  Clock3,
  Download,
  Eye,
  FileText,
  Film,
  Globe,
  HelpCircle,
  Info,
  Languages,
  Lock,
  MonitorSmartphone,
  LockKeyhole,
  LogOut,
  MessageCircleQuestion,
  Moon,
  Palette,
  Play,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  Star,
  Sun,
  Trash2,
  Video,
  Tv,
  UserCog,
  UserRound,
  X,
  Search,
} from "lucide-react";
import { WatchlistIcon } from "./WatchlistIcon";
import { BlockedTitlesPicker } from "./BlockedTitlesPicker";
import { MobileHeader } from "./MobileHeader";
import { ProfileAvatar } from "./ProfileAvatar";
import { confirmAction } from "../lib/confirm";
import { triggerHaptic } from "../lib/haptics";
import { sendSecurityAlert } from "../lib/security-alerts";
import { useProfiles, type StreamProfile } from "../lib/profiles-supabase";
import { useAppSettings, useProfileSettings } from "../lib/settings-supabase";
import {
  clearHistory,
  useAdultPinGate,
  getAdultPinLockRemaining,
  loadHistory,
  loadWatchlist,
  removeFromHistory,
  removeFromWatchlist,
  setAdultPin,
  verifyAdultPin,
  removeAdultPin,
  type LibraryEntry,
} from "../lib/library-supabase";
import type { ProfileSettings } from "../lib/supabase-repository";
import { useTranslation } from "../lib/i18n";

type Section =
  | "hub"
  | "profile"
  | "language"
  | "playback"
  | "subtitles"
  | "parental"
  | "appearance"
  | "notifications"
  | "downloads"
  | "activity"
  | "my-list"
  | "legal"
  | "help";

type SettingsIcon = ComponentType<{ className?: string; strokeWidth?: number }>;

type SettingsRowData = {
  label: string;
  icon: SettingsIcon;
  /** Opens one of the in-page panels. */
  section?: Section;
  /** Navigates to another route instead. */
  href?: "/account" | "/signin" | "/devices" | "/delete-account" | "/videos";
  /** Show the current interface language on the right, like the design. */
  showLanguage?: boolean;
};

const generalRows: SettingsRowData[] = [
  { label: "Sign In / Create Account", icon: UserRound, href: "/signin" },
  { label: "Edit Profile", icon: UserRound, section: "profile" },
  { label: "Change Password", icon: LockKeyhole, href: "/account" },
  { label: "Devices", icon: MonitorSmartphone, href: "/devices" },
  { label: "Notifications", icon: Bell, section: "notifications" },
  { label: "Security", icon: ShieldCheck, section: "parental" },
  { label: "Language", icon: Globe, section: "language", showLanguage: true },
];

const appRows: SettingsRowData[] = [
  { label: "Videos", icon: Video, href: "/videos" },
  { label: "Playback", icon: Play, section: "playback" },
  { label: "Subtitles & Audio", icon: Languages, section: "subtitles" },
  { label: "Appearance", icon: Palette, section: "appearance" },
  { label: "Downloads & Storage", icon: Download, section: "downloads" },
  { label: "Viewing Activity", icon: Clock3, section: "activity" },
  { label: "My List", icon: WatchlistIcon, section: "my-list" },
];

const preferenceRows: SettingsRowData[] = [
  { label: "Legal and Policies", icon: Shield, section: "legal" },
  { label: "Help & Support", icon: MessageCircleQuestion, section: "help" },
];

const sectionLabels: Record<Exclude<Section, "hub">, string> = {
  profile: "Edit Profile",
  language: "Language",
  playback: "Playback",
  subtitles: "Subtitles & Audio",
  parental: "Security",
  appearance: "Appearance",
  notifications: "Notifications",
  downloads: "Downloads & Storage",
  activity: "Viewing Activity",
  "my-list": "My List",
  legal: "Legal and Policies",
  help: "Help & Support",
};

function Toast({ message, onClose }: { message: string; onClose: () => void }) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  return (
    <div
      role="status"
      className={`fixed inset-x-4 z-50 mx-auto flex max-w-sm items-center shadow-2xl shadow-black/40 ${
        cinema
          ? "bottom-36 gap-3 rounded-full bg-[#1c1c1c] py-2.5 pl-3 pr-2.5 text-[15px] font-semibold text-white"
          : "bottom-24 gap-2 rounded-2xl border border-emerald-300/20 bg-surface px-4 py-3 text-xs font-semibold text-foreground"
      }`}
    >
      {cinema ? (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-black">
          <Check className="size-4" strokeWidth={3} />
        </span>
      ) : (
        <Check className="size-4 text-emerald-400" />
      )}
      {t(message)}
      <button
        type="button"
        onClick={onClose}
        aria-label={t("Dismiss notification")}
        className={`ml-auto flex items-center justify-center ${
          cinema ? "size-8 rounded-full bg-white/[0.12] text-white" : "text-foreground/50"
        }`}
      >
        <X className="size-4" />
      </button>
    </div>
  );
}

function SettingsRow({
  label,
  icon: Icon,
  value,
  onClick,
  danger = false,
  disabled = false,
}: {
  label: string;
  icon: SettingsIcon;
  value?: string | undefined;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`card-soft ${cinema ? "settings-row" : ""} group flex ${cinema ? "min-h-[76px] gap-4 px-4" : "min-h-[72px] gap-4 rounded-[26px] px-4"} w-full items-center py-3 text-left transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-wait disabled:opacity-60 desk:min-h-[4.5rem] desk:rounded-2xl desk:hover:bg-foreground/[0.07]`}
    >
      {cinema ? (
        <span
          className={`flex size-12 shrink-0 items-center justify-center rounded-full ${danger ? "bg-destructive/15" : "bg-white/[0.08]"}`}
        >
          <Icon
            className={`size-6 ${danger ? "text-destructive" : "text-foreground"}`}
            strokeWidth={1.8}
          />
        </span>
      ) : (
        <span
          className={`flex size-11 shrink-0 items-center justify-center rounded-full ${danger ? "bg-destructive/15" : "bg-foreground/[0.08]"}`}
        >
          <Icon
            className={`size-5 ${danger ? "text-destructive" : "text-foreground"}`}
            strokeWidth={1.8}
          />
        </span>
      )}
      <span
        className={`min-w-0 flex-1 truncate text-[17px] font-medium ${danger ? "text-destructive" : "text-foreground"}`}
      >
        {t(label)}
      </span>
      {value && <span className="shrink-0 text-sm text-muted-foreground">{value}</span>}
      {!danger && (
        <ChevronRight className="size-5 shrink-0 text-foreground/35 transition group-hover:translate-x-0.5" />
      )}
    </button>
  );
}

function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  description?: string;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`flex w-full items-center text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
        cinema ? "min-h-[72px] gap-4 px-5 py-3.5" : "min-h-16 gap-3 px-5 py-3.5"
      }`}
    >
      <span className="min-w-0 flex-1">
        <span
          className={`block font-semibold text-foreground ${cinema ? "text-[17px]" : "text-base"}`}
        >
          {t(label)}
        </span>
        {description && (
          <span
            className={`mt-0.5 block text-muted-foreground ${cinema ? "text-[13px]" : "text-xs"}`}
          >
            {t(description)}
          </span>
        )}
      </span>
      {cinema ? (
        // Cinema switch: white track with a black knob when on, soft grey when off.
        <span
          className={`relative h-8 w-[54px] shrink-0 rounded-full p-1 transition ${checked ? "bg-white" : "bg-white/20"}`}
        >
          <span
            className={`block size-6 rounded-full shadow transition ${checked ? "translate-x-[22px] bg-black" : "translate-x-0 bg-white"}`}
          />
        </span>
      ) : (
        <span
          className={`relative h-8 w-[54px] shrink-0 rounded-full p-1 transition ${checked ? "bg-primary" : "bg-foreground/15"}`}
        >
          <span
            className={`block size-6 rounded-full bg-white shadow transition ${checked ? "translate-x-[22px]" : "translate-x-0"}`}
          />
        </span>
      )}
    </button>
  );
}

function Choice<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          onClick={() => onChange(option.value)}
          className={`transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            cinema
              ? `min-h-12 rounded-full px-4 text-[15px] font-semibold active:scale-95 ${value === option.value ? "bg-white text-black" : "bg-white/[0.09] text-white/75"}`
              : `min-h-12 rounded-full px-4 text-sm font-semibold active:scale-95 ${value === option.value ? "bg-primary text-primary-foreground shadow-sm shadow-primary/30" : "bg-foreground/[0.06] text-foreground/70 hover:text-foreground"}`
          }`}
        >
          {t(option.label)}
        </button>
      ))}
    </div>
  );
}

function Panel({
  description,
  children,
}: {
  title?: string;
  description: string;
  onBack?: () => void;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  return (
    <section className="animate-in fade-in slide-in-from-right-2 duration-200">
      {/* The app bar (phones) or the page title and side menu (desktop) carry the title and the way back. */}
      <div className={cinema ? "mb-6 px-1" : "mb-5"}>
        <p className={`text-muted-foreground ${cinema ? "text-[17px] leading-snug" : "text-sm"}`}>
          {t(description)}
        </p>
      </div>
      {children}
    </section>
  );
}

/**
 * Chooses the look of the phone screens. It is saved on this device (not per profile) and takes
 * effect immediately; desktop and TV keep the classic layout.
 */
function SkinField() {
  const { t } = useTranslation();
  const skin = useSkin();
  return (
    <>
      <SelectField
        label={t("Skin")}
        value={skin}
        options={SKIN_OPTIONS}
        onChange={(value) => setSkin(value === "cinema" ? "cinema" : "classic")}
      />
      <p className="px-4 pb-3 text-xs text-muted-foreground">
        {t("Cinema is a dark, poster-first design for the main screens and Settings on phones.")}
      </p>
    </>
  );
}

function NativePlayerFields() {
  const { t } = useTranslation();
  const enabled = useNativePlayerEnabled();
  const engine = useNativeEngine();
  const prefs = usePlayerPrefs();
  const torrents = useTorrentStreamingSetting();
  const upload = useTorrentUploadSetting();
  const toggleTorrents = async (value: boolean) => {
    if (!value) {
      setTorrentStreaming(false);
      return;
    }
    // Torrents connect to strangers, so the viewer says yes to that first.
    const ok = await confirmAction({
      title: t("Turn on torrent streaming?"),
      detail: t(
        "Torrents are downloaded from, and shared with, other people, who can see your IP address. Only stream content you have the right to watch.",
      ),
      confirmLabel: t("Turn on"),
    });
    if (ok) setTorrentStreaming(true);
  };
  return (
    <>
      <Toggle
        label={t("Use my own add-ons")}
        description={t(
          "Off: the normal STREAM+ catalog (TMDB) and its player servers. On: play from the Stremio / Nuvio add-ons you install, with add-on catalogs and subtitles",
        )}
        checked={enabled}
        onChange={setNativePlayerEnabled}
      />
      {enabled && isNativePlayerAvailable() && (
        <>
          <SelectField
            label={t("Player engine")}
            value={engine}
            options={
              isDesktopApp()
                ? [
                    { value: "auto", label: "VLC" },
                    { value: "mpv", label: "mpv" },
                  ]
                : [
                    { value: "auto", label: "Automatic" },
                    { value: "exoplayer", label: "ExoPlayer" },
                    { value: "mpv", label: "mpv" },
                  ]
            }
            onChange={(value) => setNativeEngine(value as NativeEngine)}
          />
          <Toggle
            label={t("Stream torrents")}
            description={t(
              "Play add-on results that are torrents. Needs the Android app; they start after finding peers",
            )}
            checked={torrents}
            onChange={(value) => void toggleTorrents(value)}
          />
          {torrents && (
            <Toggle
              label={t("Share while streaming")}
              description={t(
                "Upload pieces to other peers. Turning it off can make torrents slower",
              )}
              checked={upload}
              onChange={setTorrentUpload}
            />
          )}
          <p className="px-4 pb-3 text-xs text-muted-foreground">
            {isDesktopApp()
              ? t("The Windows app plays add-on streams in VLC, which is built in.")
              : t(
                  "Automatic starts in ExoPlayer and switches to mpv if a stream will not play. mpv handles more audio formats, containers and subtitles.",
                )}
          </p>
        </>
      )}
      {enabled && (
        <>
          <Toggle
            label={t("Auto-skip intros and credits")}
            description={t("Skip recaps, intros and end credits automatically when known")}
            checked={prefs.autoSkip}
            onChange={(value) => setPlayerPrefs({ autoSkip: value })}
          />
          <Toggle
            label={t("Next-episode card")}
            description={t("Offer the next episode near the end of an episode")}
            checked={prefs.nextCard}
            onChange={(value) => setPlayerPrefs({ nextCard: value })}
          />
          <AddonManager />
        </>
      )}
      <Link
        to="/downloads"
        className="mx-4 my-2 flex h-12 items-center justify-center rounded-full bg-white/[0.09] text-sm font-semibold active:scale-95"
      >
        {t("Downloads")}
      </Link>
    </>
  );
}

function SoundFields() {
  const { t } = useTranslation();
  const prefs = useFeedbackPrefs();
  return (
    <>
      <Toggle
        label={t("Button sounds")}
        description={t("A short sound when you tap buttons")}
        checked={prefs.sound}
        onChange={(value) => {
          setFeedbackPrefs({ sound: value });
          if (value) playUiSound(prefs.pack);
        }}
      />
      {prefs.sound && (
        <SelectField
          label={t("Sound")}
          value={prefs.pack}
          options={SOUND_PACKS}
          onChange={(value) => {
            setFeedbackPrefs({ pack: value as SoundPack });
            playUiSound(value as SoundPack);
          }}
        />
      )}
      <Toggle
        label={t("Vibration")}
        description={t("A light buzz when you tap buttons (Android app)")}
        checked={prefs.vibrate}
        onChange={(value) => setFeedbackPrefs({ vibrate: value })}
      />
    </>
  );
}

function DisplayModeField() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<DisplayMode>("auto");
  useEffect(() => setMode(getDisplayMode()), []);
  return (
    <SelectField
      label={t("Layout")}
      value={mode}
      options={[
        { value: "auto", label: "Automatic" },
        { value: "tv", label: "TV" },
        { value: "standard", label: "Phone / computer" },
      ]}
      onChange={(value) => {
        setMode(value as DisplayMode);
        setDisplayMode(value as DisplayMode);
      }}
    />
  );
}

function Group({ title, children }: { title?: string; children: React.ReactNode }) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  if (cinema) {
    // Cinema: the heading sits above a dark rounded card; rows are split by hairlines.
    return (
      <section className="mb-8">
        {title && (
          <h3 className="mb-3 px-1 text-[22px] font-semibold leading-tight tracking-tight text-white/60">
            {t(title)}
          </h3>
        )}
        <div className="divide-y divide-white/[0.07] overflow-hidden rounded-[28px] bg-[#121212]">
          {children}
        </div>
      </section>
    );
  }
  return (
    <section className="mb-6">
      {title && (
        <h3 className="mb-3 px-1 font-display text-lg font-bold text-foreground">{t(title)}</h3>
      )}
      <div className="card-soft divide-y divide-border overflow-hidden rounded-[28px]">
        {children}
      </div>
    </section>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | number;
  options: Array<{ value: string | number; label: string }>;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  return (
    <label
      className={`flex items-center ${
        cinema
          ? "min-h-[72px] gap-4 px-5 py-3.5"
          : "min-h-14 gap-3 border-b border-foreground/[0.06] px-4 py-3 last:border-0"
      }`}
    >
      <span
        className={`min-w-0 flex-1 font-semibold text-foreground ${cinema ? "text-[17px]" : "text-sm"}`}
      >
        {t(label)}
      </span>
      <select
        value={String(value)}
        onChange={(event) => onChange(event.target.value)}
        className={
          cinema
            ? "max-w-[52%] rounded-full bg-white/[0.09] px-4 py-2.5 text-right text-[15px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            : "max-w-[48%] rounded-lg border border-white/10 bg-black/20 px-2 py-2 text-right text-xs font-semibold text-white outline-none focus:border-primary"
        }
      >
        {options.map((option) => (
          <option key={String(option.value)} value={String(option.value)}>
            {t(option.label)}
          </option>
        ))}
      </select>
    </label>
  );
}

function PinModal({
  mode,
  onClose,
  onSuccess,
}: {
  mode: "set" | "manage" | "verify";
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  const [step, setStep] = useState<"verify" | "actions" | "set">(mode === "set" ? "set" : "verify");
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setError("");
    if (!/^\d{4}$/.test(pin)) return setError(t("Use exactly 4 digits."));
    if (step === "set" && pin !== confirm) return setError(t("PINs do not match."));
    if (step === "verify") {
      const remaining = getAdultPinLockRemaining();
      if (remaining > 0)
        return setError(
          t("Too many attempts. Try again in {seconds} seconds.", {
            seconds: Math.ceil(remaining / 1000),
          }),
        );
    }
    setBusy(true);
    try {
      if (step === "verify") {
        const valid = await verifyAdultPin(pin);
        if (!valid) {
          const remaining = getAdultPinLockRemaining();
          setBusy(false);
          setPin("");
          return setError(
            remaining > 0
              ? t("Too many attempts. Try again in {seconds} seconds.", {
                  seconds: Math.ceil(remaining / 1000),
                })
              : t("That PIN is not correct."),
          );
        }
        if (mode === "verify") {
          setBusy(false);
          onSuccess();
          return;
        }
        setStep("actions");
        setPin("");
        setBusy(false);
        return;
      }

      const result = await setAdultPin(pin);
      if (!result.ok) {
        setBusy(false);
        return setError(t(result.reason));
      }
    } catch (error) {
      console.error("Could not update parental PIN:", error);
      setBusy(false);
      return setError(t("Could not save the PIN. Please try again."));
    }
    setBusy(false);
    onSuccess();
  };
  const removePin = async () => {
    setError("");
    setBusy(true);
    try {
      const removed = await removeAdultPin();
      if (!removed) {
        setBusy(false);
        return setError(t("Could not remove the PIN. Please try again."));
      }
      onSuccess();
    } catch (error) {
      console.error("Could not remove parental PIN:", error);
      setError(t("Could not remove the PIN. Please try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className={`fixed inset-0 z-[60] flex items-end justify-center p-4 backdrop-blur-sm sm:items-center ${
        cinema ? "bg-black/75 backdrop-blur-md" : "bg-black/70"
      }`}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={`w-full max-w-sm shadow-2xl ${
          cinema
            ? "force-dark rounded-[32px] bg-[#121212] p-6 text-white"
            : "rounded-[32px] bg-surface p-6 ring-1 ring-foreground/10"
        }`}
      >
        <div className="flex items-start justify-between">
          <div>
            <p className="eyebrow">{t("Parental controls")}</p>
            <h2 className="font-display mt-1 text-xl font-extrabold text-foreground">
              {step === "set"
                ? t("Create a 4-digit PIN")
                : step === "actions"
                  ? t("Manage PIN")
                  : t("Enter your PIN")}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Close")}
            className={`flex items-center justify-center rounded-full ${
              cinema
                ? "size-11 bg-white/[0.12] text-white"
                : "size-10 bg-foreground/[0.06] text-foreground/70"
            }`}
          >
            <X className="size-4" />
          </button>
        </div>
        {(step === "verify" || step === "set") && (
          <input
            autoFocus
            inputMode="numeric"
            maxLength={4}
            type="password"
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
            placeholder="••••"
            className={`mt-6 h-14 w-full text-center text-2xl tracking-[0.5em] text-white outline-none ${
              cinema
                ? "h-[58px] rounded-full border border-transparent bg-white/[0.09] focus:border-white/60"
                : "h-14 rounded-full border-2 border-transparent bg-foreground/[0.06] focus:border-primary"
            }`}
          />
        )}
        {step === "set" && (
          <input
            inputMode="numeric"
            maxLength={4}
            type="password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value.replace(/\D/g, ""))}
            placeholder={t("Repeat PIN")}
            className={`mt-3 h-12 w-full px-4 text-center text-sm tracking-[0.35em] text-white outline-none ${
              cinema
                ? "h-[54px] rounded-full border border-transparent bg-white/[0.09] focus:border-white/60"
                : "h-14 rounded-full border-2 border-transparent bg-foreground/[0.06] focus:border-primary"
            }`}
          />
        )}
        {error && <p className="mt-3 text-xs text-red-300">{error}</p>}
        {step === "actions" ? (
          <div className="mt-5 grid gap-2">
            <button
              type="button"
              onClick={() => {
                setStep("set");
                setError("");
              }}
              className={`w-full font-bold ${
                cinema
                  ? "min-h-[56px] rounded-full bg-white text-[17px] text-black"
                  : "min-h-14 rounded-full bg-primary text-base text-primary-foreground shadow-md shadow-primary/30"
              }`}
            >
              {t("Change PIN")}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void removePin()}
              className={`w-full font-bold text-destructive disabled:opacity-50 ${
                cinema
                  ? "min-h-[56px] rounded-full bg-white/[0.09] text-[17px] text-[#ff6b78]"
                  : "min-h-14 rounded-full bg-destructive/10 text-base text-destructive"
              }`}
            >
              {busy ? t("Removing…") : t("Remove PIN")}
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => void submit()}
            className={`mt-5 w-full font-bold disabled:opacity-50 ${
              cinema
                ? "min-h-[56px] rounded-full bg-white text-[17px] text-black"
                : "min-h-14 rounded-full bg-primary text-base text-primary-foreground shadow-md shadow-primary/30"
            }`}
          >
            {busy ? t("Please wait…") : step === "set" ? t("Save PIN") : t("Verify PIN")}
          </button>
        )}
      </div>
    </div>
  );
}

export function ProfileSettingsHub() {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  const profiles = useProfiles();
  const profile = profiles.activeProfile;
  const navigate = useNavigate();
  const profileSettings = useProfileSettings(profile?.id);
  const appSettings = useAppSettings();
  const adultPin = useAdultPinGate();
  const settings = profileSettings.settings;
  const [section, setSection] = useState<Section>("hub");
  const [toast, setToast] = useState("");
  const [query, setQuery] = useState("");
  const [pinMode, setPinMode] = useState<"set" | "manage" | "verify" | null>(null);
  const [pendingSection, setPendingSection] = useState<Section | null>(null);
  const [pendingExitKidsMode, setPendingExitKidsMode] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  // Check auth state
  useEffect(() => {
    let active = true;
    const checkAuth = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (active) {
        setIsAuthenticated(!!session);
      }
    };
    void checkAuth();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) {
        setIsAuthenticated(!!session);
      }
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  // Debug logging
  useEffect(() => {
    console.log("ProfileSettingsHub state:", {
      profilesLoading: profiles.loading,
      profileId: profile?.id,
      profileName: profile?.name,
      profileSettingsLoading: profileSettings.loading,
      hasSettings: !!settings,
      isAuthenticated,
    });
  }, [profiles.loading, profile, profileSettings.loading, settings, isAuthenticated]);

  const notify = (message = "Saved") => {
    setToast(message);
    window.setTimeout(() => setToast(""), 1800);
  };
  const signOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await sendSecurityAlert("sign_out");
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
      triggerHaptic("medium");
      void navigate({ to: "/signin", replace: true });
    } catch (error) {
      console.error("Failed to sign out:", error);
      notify(t("Could not sign out. Please try again."));
      setSigningOut(false);
    }
  };
  const update = async (
    patch: Partial<Omit<ProfileSettings, "id" | "profile_id" | "updated_at">>,
  ) => {
    await profileSettings.update(patch);
    if (patch.theme || patch.accent) {
      await appSettings.update({
        ...(patch.theme ? { theme: patch.theme } : {}),
        ...(patch.accent ? { accent: patch.accent } : {}),
      });
    }
    notify();
  };
  const openSection = (next: Section) => {
    if (next === "parental" && profile?.isKids) {
      setPendingSection(next);
      setPinMode("verify");
      return;
    }
    setSection(next);
  };

  // Redirect to sign-in if not authenticated (no real profiles)
  if (profiles.loading) {
    return (
      <div className="app-canvas min-h-screen text-foreground">
        <div className="hidden desk:block">
          <MobileHeader />
        </div>
        <div className="mx-auto max-w-5xl space-y-4 px-5 py-8">
          <div className="skeleton h-16 rounded-3xl" />
          <div className="skeleton h-16 rounded-3xl" />
          <div className="skeleton h-16 rounded-3xl" />
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="app-canvas grid min-h-screen place-items-center px-6 text-center text-foreground">
        <div>
          <p className="font-display text-2xl font-bold">{t("No profile found")}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("Please create a profile to access your settings.")}
          </p>
          <Link
            to="/profiles"
            className="mt-6 inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition active:scale-95"
          >
            {t("Create Profile")}
          </Link>
        </div>
      </div>
    );
  }

  // Show sign-in prompt for unauthenticated users
  if (!isAuthenticated) {
    return (
      <div className="app-canvas grid min-h-screen place-items-center px-6 text-center text-foreground">
        <div>
          <p className="font-display text-2xl font-bold">{t("Sign in required")}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("Please sign in to access your profile settings.")}
          </p>
          <Link
            to="/signin"
            className="mt-6 inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition active:scale-95"
          >
            {t("Sign In")}
          </Link>
        </div>
      </div>
    );
  }

  // Show "You are signed in" message for authenticated users with local fallback profiles
  if (profile.id.startsWith("standard-session") || profile.id.startsWith("kids-session")) {
    return (
      <div className="app-canvas grid min-h-screen place-items-center px-6 text-center text-foreground">
        <div>
          <p className="font-display text-2xl font-bold">{t("You are signed in")}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("Create a profile to personalize your experience.")}
          </p>
          <Link
            to="/profiles"
            className="mt-6 inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition active:scale-95"
          >
            {t("Create Profile")}
          </Link>
        </div>
      </div>
    );
  }

  if (profileSettings.loading || !settings)
    return (
      <div className="app-canvas min-h-screen text-foreground">
        <div className="hidden desk:block">
          <MobileHeader />
        </div>
        <div className="mx-auto max-w-5xl space-y-4 px-5 py-8">
          <div className="skeleton h-16 rounded-3xl" />
          <div className="skeleton h-16 rounded-3xl" />
          <div className="skeleton h-16 rounded-3xl" />
        </div>
      </div>
    );

  const onPinSuccess = () => {
    const target = pendingSection;
    const exitKids = pendingExitKidsMode;
    setPinMode(null);
    setPendingSection(null);
    setPendingExitKidsMode(false);
    if (target) setSection(target);
    if (exitKids) {
      void profiles.setKidsMode(false).then((ok) => {
        if (ok) notify(t("Switched to Standard Session"));
      });
    } else {
      notify(t("Parental controls updated"));
    }
  };

  const toggleKidsMode = async () => {
    triggerHaptic("medium");
    if (profile.isKids) {
      if (adultPin.hasPin) {
        setPendingExitKidsMode(true);
        setPinMode("verify");
      } else {
        const ok = await profiles.setKidsMode(false);
        if (ok) notify(t("Switched to Standard Session"));
      }
    } else {
      const ok = await profiles.setKidsMode(true);
      if (ok) notify(t("Kids Mode activated"));
    }
  };

  const goBack = () => {
    triggerHaptic("light");
    if (section !== "hub") setSection("hub");
    else window.history.back();
  };

  const title = section === "hub" ? t("Settings") : t(sectionLabels[section]);
  const navRows = [...generalRows, ...appRows, ...preferenceRows].filter((row) => row.section);

  return (
    <div
      className={`app-canvas min-h-screen text-foreground desk:pb-12 ${
        cinema ? "cinema-settings pb-36" : "pb-28"
      }`}
    >
      <div className="hidden desk:block">
        <MobileHeader />
      </div>

      {/* Phone app bar: back, centred title */}
      {cinema ? (
        <CinemaAppBar
          title={title}
          onBack={goBack}
          backLabel={section === "hub" ? t("Go back") : t("Back to settings")}
        />
      ) : (
        <header className="sticky top-0 z-20 border-b border-border bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur-xl desk:hidden">
          <div className="grid h-16 grid-cols-[2.75rem_1fr_2.75rem] items-center px-4">
            <button
              type="button"
              onClick={goBack}
              aria-label={section === "hub" ? t("Go back") : t("Back to settings")}
              className="flex size-11 items-center justify-center rounded-full transition hover:bg-foreground/[0.06] active:scale-90"
            >
              <ArrowLeft className="size-6" strokeWidth={1.8} />
            </button>
            <h1 className="text-center font-display text-lg font-semibold">{title}</h1>
            <span aria-hidden="true" />
          </div>
        </header>
      )}

      <main className="mx-auto max-w-6xl px-5 py-5 desk:max-w-none desk:px-3 desk:py-6">
        <div className="grid gap-6 desk:grid-cols-[19rem_minmax(0,1fr)] desk:gap-8">
          <aside className="desk:sticky desk:top-24 desk:self-start">
            {cinema ? (
              // Cinema: search pill, then a scalloped avatar with the name, like Collection.
              <div className={`flex-col items-center py-1 ${section === "hub" ? "flex" : "hidden"}`}>
                <BlobDefs />
                <label className="flex h-14 w-full items-center gap-3 rounded-full px-5 ring-1 ring-white/25 focus-within:ring-white/60 desk:hidden">
                  <Search className="size-5 shrink-0 text-white/70" strokeWidth={1.9} />
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={t("Search settings")}
                    aria-label={t("Search settings")}
                    className="min-w-0 flex-1 bg-transparent text-[17px] text-white outline-none placeholder:text-white/45"
                  />
                </label>
                <span
                  style={{ clipPath: "url(#cinema-blob)" }}
                  className="mt-7 block aspect-square w-[44vw] max-w-[180px] overflow-hidden bg-white/[0.09]"
                >
                  <ProfileAvatar
                    profile={profile}
                    className="size-full scale-110 rounded-none text-5xl"
                  />
                </span>
                <p className="mt-3 max-w-full truncate text-[30px] font-extrabold tracking-tight">
                  {settings?.display_name || profile.name}
                </p>
                <p className="text-[17px] font-light text-white/60">
                  {profile.isKids ? t("Kids session") : t("Standard session")}
                </p>
              </div>
            ) : (
              <div
                className={`card-soft items-center gap-4 rounded-[28px] p-4 desk:rounded-[1.75rem] desk:p-5 ${section === "hub" ? "flex" : "hidden desk:flex"}`}
              >
                <ProfileAvatar
                  profile={profile}
                  className="size-16 rounded-full text-xl ring-2 ring-foreground/10 desk:size-16"
                />
                <div className="min-w-0">
                  <p className="truncate font-display text-lg font-bold">
                    {settings?.display_name || profile.name}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {profile.isKids ? t("Kids session") : t("Standard session")}
                  </p>
                </div>
              </div>
            )}
            <nav className="mt-4 hidden space-y-1 desk:block" aria-label={t("Settings sections")}>
              {navRows.map((row) => {
                const Icon = row.icon;
                const target = row.section!;
                return (
                  <button
                    key={row.label}
                    type="button"
                    onClick={() => openSection(target)}
                    className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-semibold transition ${
                      section === target
                        ? "bg-foreground/[0.12] text-foreground"
                        : "text-foreground/70 hover:bg-foreground/[0.07] hover:text-foreground"
                    }`}
                  >
                    <Icon className="size-5" strokeWidth={1.8} />
                    {t(row.label)}
                  </button>
                );
              })}
            </nav>
          </aside>

          <div className="min-w-0">
            <h1 className="mb-5 hidden font-display text-3xl font-extrabold tracking-tight desk:block desk:text-4xl">
              {title}
            </h1>
            {section === "hub" ? (
              <HubContent
                query={query}
                interface_language={settings.interface_language}
                isAuthenticated={isAuthenticated}
                isKids={profile?.isKids === true}
                signingOut={signingOut}
                openSection={openSection}
                onSwitchProfile={() => {
                  triggerHaptic("medium");
                  void navigate({ to: "/profiles" });
                }}
                onOpenAccount={(to) => {
                  triggerHaptic("light");
                  void navigate({ to });
                }}
                onSignOut={() => void signOut()}
              />
            ) : (
              <SectionContent
                section={section}
                profile={profile}
                settings={settings}
                hasAdultPin={adultPin.hasPin}
                update={update}
                onBack={() => setSection("hub")}
                notify={notify}
                onPin={() => setPinMode(adultPin.hasPin ? "manage" : "set")}
                onToggleKids={() => void toggleKidsMode()}
              />
            )}
          </div>
        </div>
      </main>
      {toast && <Toast message={toast} onClose={() => setToast("")} />}
      {pinMode && (
        <PinModal
          mode={pinMode}
          onClose={() => {
            setPinMode(null);
            setPendingSection(null);
          }}
          onSuccess={onPinSuccess}
        />
      )}
    </div>
  );
}

function HubContent({
  query,
  interface_language,
  isAuthenticated,
  isKids,
  signingOut,
  openSection,
  onSwitchProfile,
  onOpenAccount,
  onSignOut,
}: {
  query: string;
  interface_language: string;
  isAuthenticated: boolean;
  /** Kids profiles don't get the YouTube-powered Videos page. */
  isKids: boolean;
  signingOut: boolean;
  openSection: (section: Section) => void;
  onSwitchProfile: () => void;
  onOpenAccount: (to: "/account" | "/signin" | "/devices" | "/delete-account" | "/videos") => void;
  onSignOut: () => void;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  const headingClass = cinema
    ? "mb-3 px-1 text-[26px] leading-tight tracking-tight"
    : "mb-3 px-1 font-display text-xl font-bold desk:text-2xl";
  const heading = (text: string) => {
    if (!cinema) return text;
    const [first, ...rest] = text.split(" ");
    return (
      <>
        <span className="font-extrabold">{first}</span>
        {rest.length > 0 && <span className="font-light text-white/85"> {rest.join(" ")}</span>}
      </>
    );
  };
  const renderRows = (rows: SettingsRowData[]) =>
    rows.map((row) => (
      <SettingsRow
        key={row.label}
        label={t(row.label)}
        icon={row.icon}
        value={row.showLanguage ? languageLabel(interface_language) : undefined}
        onClick={() => {
          triggerHaptic("light");
          if (row.href) onOpenAccount(row.href);
          else if (row.section) openSection(row.section);
        }}
      />
    ));

  const needle = query.trim().toLowerCase();
  if (needle) {
    const everything = [
      ...generalRows.filter((row) => !(isAuthenticated && row.href === "/signin")),
      ...appRows.filter((row) => !(isKids && row.href === "/videos")),
      ...preferenceRows,
    ].filter((row) => t(row.label).toLowerCase().includes(needle));
    return (
      <div className="space-y-3">
        {everything.length > 0 ? (
          renderRows(everything)
        ) : (
          <p className="px-2 py-10 text-center text-[16px] text-muted-foreground">
            {t("No settings match your search.")}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section>
        <h2 className={headingClass}>{heading(t("General"))}</h2>
        <div className="space-y-3 desk:grid desk:grid-cols-[repeat(auto-fill,minmax(24rem,1fr))] desk:gap-4 desk:space-y-0">
          {renderRows(
            isAuthenticated ? generalRows.filter((row) => row.href !== "/signin") : generalRows,
          )}
        </div>
      </section>
      <section>
        <h2 className={headingClass}>{heading(t("App Settings"))}</h2>
        <div className="space-y-3 desk:grid desk:grid-cols-[repeat(auto-fill,minmax(24rem,1fr))] desk:gap-4 desk:space-y-0">
          {renderRows(isKids ? appRows.filter((row) => row.href !== "/videos") : appRows)}
        </div>
      </section>
      <section>
        <h2 className={headingClass}>{heading(t("Preferences"))}</h2>
        <div className="space-y-3 desk:grid desk:grid-cols-[repeat(auto-fill,minmax(24rem,1fr))] desk:gap-4 desk:space-y-0">
          {renderRows(preferenceRows)}
          <SettingsRow label={t("Switch Profile")} icon={RefreshCw} onClick={onSwitchProfile} />
          {isAuthenticated && (
            <SettingsRow
              label={signingOut ? "Signing out…" : "Sign Out"}
              icon={LogOut}
              danger
              disabled={signingOut}
              onClick={onSignOut}
            />
          )}
          {isAuthenticated && (
            <SettingsRow
              label={t("Delete Account")}
              icon={Trash2}
              danger
              onClick={() => onOpenAccount("/delete-account")}
            />
          )}
        </div>
      </section>
    </div>
  );
}

type SectionContentProps = {
  update: (
    patch: Partial<Omit<ProfileSettings, "id" | "profile_id" | "updated_at">>,
  ) => Promise<void>;
};

function SectionContent({
  section,
  profile,
  settings,
  hasAdultPin,
  update,
  onBack,
  notify,
  onPin,
  onToggleKids,
}: {
  section: Exclude<Section, "hub">;
  profile: StreamProfile;
  settings: ProfileSettings;
  hasAdultPin: boolean;
  update: (
    patch: Partial<Omit<ProfileSettings, "id" | "profile_id" | "updated_at">>,
  ) => Promise<void>;
  onBack: () => void;
  notify: (message?: string) => void;
  onPin: () => void;
  onToggleKids: () => void;
}) {
  const { t } = useTranslation();
  const skin = useSkin();
  switch (section) {
    case "profile":
      return (
        <ProfilePanel
          profile={profile}
          settings={settings}
          update={update}
          onBack={onBack}
          onToggleKids={onToggleKids}
        />
      );
    case "language":
      return <LanguagePanel settings={settings} update={update} onBack={onBack} />;
    case "legal":
      return <LegalPanel onBack={onBack} />;
    case "playback":
      return (
        <Panel
          title={t("Playback")}
          description={t("Tune how titles start and play.")}
          onBack={onBack}
        >
          <Group title={t("Playback behavior")}>
            <Toggle
              label={t("Autoplay next episode")}
              checked={settings.autoplay_next_episode}
              onChange={(value) => void update({ autoplay_next_episode: value })}
            />
            <Toggle
              label={t("Autoplay previews")}
              description={t("Play previews while browsing")}
              checked={settings.autoplay_previews}
              onChange={(value) => void update({ autoplay_previews: value })}
            />
            <Toggle
              label={t("Skip intro")}
              checked={settings.skip_intro}
              onChange={(value) => void update({ skip_intro: value })}
            />
            <Toggle
              label={t("Skip recap")}
              checked={settings.skip_recap}
              onChange={(value) => void update({ skip_recap: value })}
            />
          </Group>
          <Group title={t("Quality & data")}>
            <SelectField
              label={t("Default video quality")}
              value={settings.video_quality}
              options={["auto", "low", "medium", "high"].map((value) => ({
                value,
                label: value.slice(0, 1).toUpperCase() + value.slice(1),
              }))}
              onChange={(value) =>
                void update({ video_quality: value as ProfileSettings["video_quality"] })
              }
            />
            <Toggle
              label={t("Wi-Fi only streaming")}
              checked={settings.wifi_only_streaming}
              onChange={(value) => void update({ wifi_only_streaming: value })}
            />
            <Toggle
              label={t("Data saver")}
              checked={settings.data_saver}
              onChange={(value) => void update({ data_saver: value })}
            />
            <SelectField
              label={t("Default playback speed")}
              value={settings.playback_speed}
              options={[0.75, 1, 1.25, 1.5, 2].map((value) => ({ value, label: `${value}×` }))}
              onChange={(value) => void update({ playback_speed: Number(value) })}
            />
          </Group>
        </Panel>
      );
    case "subtitles":
      return <SubtitlesPanel settings={settings} update={update} onBack={onBack} />;
    case "parental":
      return (
        <ParentalPanel
          settings={settings}
          hasAdultPin={hasAdultPin}
          update={update}
          onBack={onBack}
          onPin={onPin}
        />
      );
    case "appearance":
      return (
        <Panel
          title={t("Appearance")}
          description={t("Make STREAM+ feel like yours.")}
          onBack={onBack}
        >
          <Group title={t("Theme")}>
            {skin === "cinema" ? (
              <p className="px-4 py-3 text-xs text-muted-foreground">
                {t("The Cinema skin is always dark. Switch to Classic to choose a theme.")}
              </p>
            ) : (
              <SelectField
                label={t("Theme")}
                value={settings.theme}
                options={["dark", "light", "system", "spectrum"].map((value) => ({
                  value,
                  label: value.slice(0, 1).toUpperCase() + value.slice(1),
                }))}
                onChange={(value) => void update({ theme: value as ProfileSettings["theme"] })}
              />
            )}
            <SelectField
              label={t("Accent color")}
              value={settings.accent}
              options={["red", "blue", "purple", "green", "orange"].map((value) => ({
                value,
                label: value.slice(0, 1).toUpperCase() + value.slice(1),
              }))}
              onChange={(value) => void update({ accent: value as ProfileSettings["accent"] })}
            />
            <Toggle
              label={t("Reduce motion")}
              checked={settings.reduce_motion}
              onChange={(value) => void update({ reduce_motion: value })}
            />
          </Group>
          <Group title={t("Skin")}>
            <SkinField />
          </Group>
          <Group title={t("Content source")}>
            <NativePlayerFields />
          </Group>
          <Group title={t("Sounds")}>
            <SoundFields />
          </Group>
          <Group title={t("Screen")}>
            <DisplayModeField />
          </Group>
          <Group title={t("Home layout")}>
            <SelectField
              label={t("Grid density")}
              value={settings.grid_density}
              options={[
                { value: "comfortable", label: "Comfortable" },
                { value: "compact", label: "Compact" },
              ]}
              onChange={(value) =>
                void update({ grid_density: value as ProfileSettings["grid_density"] })
              }
            />
          </Group>
        </Panel>
      );
    case "notifications":
      return (
        <Panel
          title={t("Notifications")}
          description={t("Control reminders for this profile.")}
          onBack={onBack}
        >
          <Group>
            <Toggle
              label={t("New releases")}
              checked={settings.notify_new_releases}
              onChange={(value) => void update({ notify_new_releases: value })}
            />
            <Toggle
              label={t("Recommendations")}
              checked={settings.notify_recommendations}
              onChange={(value) => void update({ notify_recommendations: value })}
            />
            <Toggle
              label={t("Continue Watching reminders")}
              checked={settings.notify_continue_watching}
              onChange={(value) => void update({ notify_continue_watching: value })}
            />
          </Group>
        </Panel>
      );
    case "downloads":
      return (
        <Panel
          title={t("Downloads & Storage")}
          description={t("Manage local storage preferences.")}
          onBack={onBack}
        >
          <Group title={t("Storage used")}>
            <div className="p-4">
              <div className="flex items-end justify-between">
                <span className="text-sm font-bold text-foreground">{t("On this device")}</span>
                <span className="text-xs text-muted-foreground">0 MB</span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-foreground/10">
                <div className="h-full w-0 rounded-full bg-primary" />
              </div>
              <Link
                to="/downloads"
                className="mt-3 flex h-11 items-center justify-center rounded-full bg-foreground/10 text-sm font-semibold active:scale-95"
              >
                {t("Open downloads")}
              </Link>
            </div>
          </Group>
          <Group title={t("Download preferences")}>
            <SelectField
              label={t("Download quality")}
              value={settings.download_quality}
              options={[
                { value: "standard", label: "Standard" },
                { value: "high", label: "High" },
              ]}
              onChange={(value) =>
                void update({ download_quality: value as ProfileSettings["download_quality"] })
              }
            />
            <Toggle
              label={t("Download over Wi-Fi only")}
              checked={settings.download_wifi_only}
              onChange={(value) => void update({ download_wifi_only: value })}
            />
            <button
              type="button"
              onClick={() => {
                triggerHaptic("medium");
                try {
                  sessionStorage.clear();
                  notify(t("Application cache cleared (0 MB remaining)"));
                } catch {
                  notify(t("Application cache cleared"));
                }
              }}
              className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-sm font-semibold text-red-300 hover:bg-foreground/[0.05] active:scale-[0.98] transition"
            >
              <Trash2 className="size-4" />
              {t("Clear application cache")}
            </button>
          </Group>
        </Panel>
      );
    case "activity":
      return <ActivityPanel settings={settings} update={update} onBack={onBack} />;
    case "my-list":
      return <MyListPanel onBack={onBack} />;
    case "help":
      return <HelpPanel onBack={onBack} />;
  }
}

function ProfilePanel({
  profile,
  settings,
  update,
  onBack,
  onToggleKids,
}: {
  profile: StreamProfile;
  settings: ProfileSettings;
  update: (
    patch: Partial<Omit<ProfileSettings, "id" | "profile_id" | "updated_at">>,
  ) => Promise<void>;
  onBack: () => void;
  onToggleKids: () => void;
}) {
  const { updateProfile } = useProfiles();
  const { t } = useTranslation();
  const [name, setName] = useState(settings.display_name || profile.name);
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState("");
  const trimmedName = name.trim();
  const shownName = settings.display_name || profile.name;
  // The Standard and Kids sessions are built in and cannot be renamed; real profiles can.
  const renamable = profile.id !== "standard-session" && profile.id !== "kids-session";
  // Also counts as a change when the profile's own name is out of step with the display name (an
  // older save only changed the display name), so one tap on Save brings them back together.
  const unchanged =
    trimmedName === settings.display_name &&
    (!renamable || !trimmedName || trimmedName === profile.name);

  const saveName = async () => {
    if (saving || unchanged) return;
    setNameError("");
    setSaving(true);
    try {
      if (renamable && trimmedName) {
        // Renames the profile itself, so the profile picker and the Home greeting both change.
        const result = await updateProfile(profile.id, { name: trimmedName });
        if (!result.ok) {
          setNameError(t(result.error));
          return;
        }
      }
      await update({ display_name: trimmedName });
    } catch (error) {
      console.error("Could not save the profile name:", error);
      setNameError(t("Could not save your name. Check your connection and try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel
      title={t("Edit Profile")}
      description={t("Your profile name and session.")}
      onBack={onBack}
    >
      <div className="card-soft mb-5 flex items-center gap-4 rounded-3xl p-5">
        <ProfileAvatar profile={profile} className="size-16 rounded-full text-2xl" />
        <div className="min-w-0">
          <p className="truncate font-display text-xl font-bold text-foreground">{shownName}</p>
          <p className="text-sm text-muted-foreground">
            {profile.isKids ? t("Kids session") : t("Standard session")}
          </p>
        </div>
      </div>
      <Group title={t("Display name")}>
        <form
          className="flex gap-2 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void saveName();
          }}
        >
          <input
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setNameError("");
            }}
            maxLength={24}
            placeholder={t("Your name")}
            aria-label={t("Display name")}
            className="h-11 min-w-0 flex-1 rounded-[var(--field-radius,0.75rem)] border border-border bg-background px-4 text-sm outline-none focus:border-primary"
          />
          <button
            type="submit"
            disabled={unchanged || saving}
            className="h-11 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition active:scale-95 disabled:opacity-50"
          >
            {saving ? t("Saving…") : t("Save")}
          </button>
        </form>
        {nameError && (
          <p role="alert" className="px-4 pb-3 text-xs font-semibold text-destructive">
            {nameError}
          </p>
        )}
        <p className="px-4 pb-4 text-xs text-muted-foreground">
          {t(
            "Shown in the Home greeting and on the profile picker. Leave it empty for a generic hello.",
          )}
        </p>
      </Group>
      <Group title={t("Session")}>
        <Toggle
          label={t("Kids Mode")}
          description={t(
            "Only child-friendly titles. Leaving Kids Mode asks for the parental PIN when one is set.",
          )}
          checked={profile.isKids}
          onChange={() => onToggleKids()}
        />
      </Group>
      <p className="px-1 text-xs text-muted-foreground">
        {t("The Standard and Kids sessions have fixed names and pictures.")}
      </p>
    </Panel>
  );
}

const LANGUAGE_NAMES: Record<string, string> = {
  English: "English",
  French: "Français",
  Spanish: "Español",
  Portuguese: "Português",
};

const languageLabel = (value: string) => LANGUAGE_NAMES[value] ?? value;

const LANGUAGES = ["English", "French", "Spanish", "Portuguese"].map((value) => ({
  value,
  label: languageLabel(value),
}));

function LanguagePanel({
  settings,
  update,
  onBack,
}: {
  settings: ProfileSettings;
  update: SectionContentProps["update"];
  onBack: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Panel
      title={t("Language")}
      description={t("Choose your preferred languages.")}
      onBack={onBack}
    >
      <Group>
        <SelectField
          label={t("Interface language")}
          value={settings.interface_language}
          options={LANGUAGES}
          onChange={(value) => void update({ interface_language: value })}
        />
        <SelectField
          label={t("Content language")}
          value={settings.content_language}
          options={LANGUAGES}
          onChange={(value) => void update({ content_language: value })}
        />
      </Group>
    </Panel>
  );
}

function SubtitlesPanel({
  settings,
  update,
  onBack,
}: {
  settings: ProfileSettings;
  update: SectionContentProps["update"];
  onBack: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Panel
      title={t("Subtitles & Audio")}
      description={t("Choose how dialogue appears and sounds.")}
      onBack={onBack}
    >
      <Group title={t("Defaults")}>
        <SelectField
          label={t("Subtitles")}
          value={settings.subtitles}
          options={[
            { value: "off", label: "Off" },
            { value: "auto", label: "Auto" },
            { value: "always", label: "Always on" },
          ]}
          onChange={(value) => void update({ subtitles: value as ProfileSettings["subtitles"] })}
        />
        <SelectField
          label={t("Subtitle language")}
          value={settings.subtitle_language}
          options={LANGUAGES}
          onChange={(value) => void update({ subtitle_language: value })}
        />
        <SelectField
          label={t("Audio language")}
          value={settings.audio_language}
          options={LANGUAGES}
          onChange={(value) => void update({ audio_language: value })}
        />
        <Toggle
          label={t("Audio description")}
          description={t("Narrated descriptions when supported")}
          checked={settings.audio_description}
          onChange={(value) => void update({ audio_description: value })}
        />
      </Group>
      <Group title={t("Subtitle appearance")}>
        <SelectField
          label={t("Text size")}
          value={settings.subtitle_size}
          options={["S", "M", "L", "XL"].map((value) => ({ value, label: value }))}
          onChange={(value) =>
            void update({ subtitle_size: value as ProfileSettings["subtitle_size"] })
          }
        />
        <SelectField
          label={t("Text color")}
          value={settings.subtitle_color}
          options={["white", "yellow", "cyan"].map((value) => ({
            value,
            label: value.slice(0, 1).toUpperCase() + value.slice(1),
          }))}
          onChange={(value) =>
            void update({ subtitle_color: value as ProfileSettings["subtitle_color"] })
          }
        />
        <SelectField
          label={t("Background")}
          value={settings.subtitle_background}
          options={["none", "box", "shadow"].map((value) => ({
            value,
            label: value.slice(0, 1).toUpperCase() + value.slice(1),
          }))}
          onChange={(value) =>
            void update({
              subtitle_background: value as ProfileSettings["subtitle_background"],
            })
          }
        />
        <SelectField
          label={t("Edge style")}
          value={settings.subtitle_edge}
          options={["none", "outline", "raised"].map((value) => ({
            value,
            label: value.slice(0, 1).toUpperCase() + value.slice(1),
          }))}
          onChange={(value) =>
            void update({ subtitle_edge: value as ProfileSettings["subtitle_edge"] })
          }
        />
        <div className="m-4 rounded-xl bg-black/40 p-4 text-center">
          <p className="text-xs text-muted-foreground">{t("Live preview")}</p>
          <p
            className={`mt-3 text-${settings.subtitle_size.toLowerCase()} font-bold ${settings.subtitle_color === "yellow" ? "text-yellow-300" : settings.subtitle_color === "cyan" ? "text-cyan-300" : "text-foreground"}`}
          >
            {t("Hello, welcome back.")}
          </p>
        </div>
      </Group>
    </Panel>
  );
}

function ParentalPanel({
  settings,
  hasAdultPin,
  update,
  onBack,
  onPin,
}: {
  settings: ProfileSettings;
  hasAdultPin: boolean;
  update: SectionContentProps["update"];
  onBack: () => void;
  onPin: () => void;
}) {
  const { t } = useTranslation();
  const blocked = settings.blocked_titles;
  return (
    <Panel
      title={t("Parental Controls")}
      description={t("Set boundaries for this profile.")}
      onBack={onBack}
    >
      <Group title={t("Maturity level")}>
        <Choice
          value={settings.maturity_level}
          options={[
            { value: "kids", label: "Kids" },
            { value: "teens", label: "Teens" },
            { value: "adults", label: "Adults" },
          ]}
          onChange={(value) =>
            void update({ maturity_level: value as ProfileSettings["maturity_level"] })
          }
        />
        <p className="px-4 pb-4 pt-3 text-[11px] text-muted-foreground">
          {t(
            "Content is filtered before it reaches home rails, search results, categories and title links.",
          )}
        </p>
      </Group>
      <Group title={t("PIN protection")}>
        <button
          type="button"
          onClick={onPin}
          className="flex min-h-14 w-full items-center gap-3 border-b border-foreground/[0.06] px-4 text-left"
        >
          <Lock className="size-4 text-primary" />
          <span className="flex-1 text-sm font-semibold text-foreground">
            {hasAdultPin ? t("Change or remove PIN") : t("Set a parental PIN")}
          </span>
          <ChevronRight className="size-4 text-foreground/30" />
        </button>
        <Toggle
          label={t("Require PIN to switch away from Kids")}
          checked={settings.require_pin_to_switch}
          onChange={(value) => void update({ require_pin_to_switch: value })}
        />
        <Toggle
          label={t("Lock this profile")}
          description={t("Require the PIN before opening it")}
          checked={settings.profile_locked}
          onChange={(value) => void update({ profile_locked: value })}
        />
        <Toggle
          label={t("Show 18+ content")}
          description={t("Display mature titles and 18+ section in navigation")}
          checked={settings.mature_content}
          onChange={(value) => void update({ mature_content: value })}
        />
      </Group>
      <Group title={t("Blocked titles")}>
        <BlockedTitlesPicker
          blocked={blocked}
          onChange={(next) => void update({ blocked_titles: next })}
        />
      </Group>
    </Panel>
  );
}

function ActivityPanel({
  settings,
  update,
  onBack,
}: {
  settings: ProfileSettings;
  update: SectionContentProps["update"];
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const [items, setItems] = useState<LibraryEntry[]>([]);
  useEffect(() => {
    void loadHistory().then(setItems);
  }, []);
  const clear = () => {
    void confirmAction({
      title: t("Clear all viewing activity for this profile?"),
      confirmLabel: t("Clear"),
      destructive: true,
    }).then((confirmed) => {
      if (confirmed) void clearHistory().then(() => setItems([]));
    });
  };
  return (
    <Panel
      title={t("Viewing Activity")}
      description={t("Only this profile's history is shown here.")}
      onBack={onBack}
    >
      <div className="mb-3 flex justify-end">
        <button
          type="button"
          onClick={clear}
          disabled={!items.length}
          className="min-h-11 rounded-xl border border-red-400/20 px-3 text-xs font-bold text-red-300 disabled:opacity-40"
        >
          {t("Clear all history")}
        </button>
      </div>
      <Group>
        {items.length ? (
          items.map((item) => (
            <div
              key={`${item.mediaType}-${item.mediaId}`}
              className="flex items-center gap-3 border-b border-foreground/[0.06] p-3 last:border-0"
            >
              <div className="flex size-12 items-center justify-center rounded-lg bg-foreground/[0.06]">
                <Film className="size-4 text-foreground/40" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-foreground">{item.title}</p>
                <p className="mt-1 text-[10px] text-muted-foreground">
                  {item.mediaType === "tv" ? t("Series") : t("Movie")}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  void removeFromHistory(item.mediaId, item.mediaType).then(() =>
                    setItems((current) => current.filter((value) => value !== item)),
                  )
                }
                aria-label={t("Remove {title}", { title: item.title })}
                className="flex size-10 items-center justify-center rounded-xl text-muted-foreground hover:bg-foreground/[0.06] hover:text-red-300"
              >
                <Trash2 className="size-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  void update({
                    hidden_continue_watching: [
                      ...settings.hidden_continue_watching,
                      `${item.mediaType}:${item.mediaId}`,
                    ],
                  })
                }
                aria-label={t("Hide {title} from Continue Watching", { title: item.title })}
                className="flex size-10 items-center justify-center rounded-xl text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
              >
                <Eye className="size-4" />
              </button>
            </div>
          ))
        ) : (
          <div className="p-8 text-center">
            <Clock3 className="mx-auto size-8 text-foreground/20" />
            <p className="mt-3 text-sm font-semibold text-foreground">{t("No viewing activity")}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("Titles you start will appear here.")}
            </p>
          </div>
        )}
      </Group>
      <Group title={t("Continue Watching")}>
        <Toggle
          label={t("Show continue-watching reminders")}
          checked={settings.notify_continue_watching}
          onChange={(value) => void update({ notify_continue_watching: value })}
        />
      </Group>
    </Panel>
  );
}

function MyListPanel({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation();
  const [items, setItems] = useState<LibraryEntry[]>([]);
  const [sort, setSort] = useState("recent");
  useEffect(() => {
    void loadWatchlist().then((result) => setItems(result.status === "ready" ? result.items : []));
  }, []);
  const sorted = useMemo(
    () => [...items].sort((a, b) => (sort === "az" ? a.title.localeCompare(b.title) : 0)),
    [items, sort],
  );
  return (
    <Panel title={t("My List")} description={t("Saved titles for this profile.")} onBack={onBack}>
      <div className="mb-3 flex justify-end">
        <select
          value={sort}
          onChange={(event) => setSort(event.target.value)}
          className="min-h-11 rounded-xl border border-foreground/10 bg-foreground/[0.04] px-3 text-xs font-bold text-foreground"
        >
          <option value="recent">{t("Recently added")}</option>
          <option value="az">{t("A–Z")}</option>
        </select>
      </div>
      {sorted.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {sorted.map((item) => (
            <div
              key={`${item.mediaType}-${item.mediaId}`}
              className="group relative overflow-hidden rounded-2xl border border-foreground/[0.08] bg-foreground/[0.03]"
            >
              <div className="aspect-[2/3] bg-gradient-to-br from-foreground/10 to-foreground/[0.02]">
                {item.posterPath && (
                  <img
                    src={`https://image.tmdb.org/t/p/w342${item.posterPath}`}
                    alt=""
                    className="size-full object-cover"
                  />
                )}
              </div>
              <div className="p-3">
                <p className="truncate text-xs font-bold text-foreground">{item.title}</p>
                <button
                  type="button"
                  onClick={() =>
                    void removeFromWatchlist(item).then(() =>
                      setItems((current) => current.filter((value) => value !== item)),
                    )
                  }
                  className="mt-2 flex min-h-9 items-center gap-1 text-[10px] font-bold text-red-300"
                >
                  <Trash2 className="size-3" />
                  {t("Remove")}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Group>
          <div className="p-10 text-center">
            <BookOpen className="mx-auto size-8 text-foreground/20" />
            <p className="mt-3 text-sm font-semibold text-foreground">{t("Your list is empty")}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("Use the bookmark on any title to save it here.")}
            </p>
          </div>
        </Group>
      )}
    </Panel>
  );
}

function LegalPanel({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation();
  const sections = [
    [
      "What STREAM+ is",
      "STREAM+ is a catalog and player that brings together titles, live channels, sports, videos and music from third-party services. It does not host the media itself.",
    ],
    [
      "Your account and data",
      "Your profiles, preferences, viewing history, My List and the devices signed in to your account are saved to your STREAM+ account so they follow you between devices. Profile PINs are stored as a hash, never as the PIN itself.",
    ],
    [
      "Third-party content",
      "Artwork and listings come from TMDB, videos and music play through their original providers, and streams are embedded from external servers. Each provider's own terms and availability apply, and content can change or disappear without notice.",
    ],
    [
      "Kids profiles and parental controls",
      "Kids profiles filter the catalog and block restricted sections. Filters are a convenience, not a guarantee, so keep the parental PIN private.",
    ],
    [
      "Your choices",
      "You can edit or delete profiles, remove devices from the Devices page, and change your password from Edit Profile. Use Help & Support if you need anything else.",
    ],
  ];
  return (
    <Panel
      title={t("Legal and Policies")}
      description={t("A plain-language summary of how STREAM+ works with your data.")}
      onBack={onBack}
    >
      <Group>
        {sections.map(([heading, text]) => (
          <div key={heading} className="border-b border-foreground/[0.06] px-4 py-4 last:border-0">
            <h3 className="text-sm font-bold text-foreground">{t(heading ?? "")}</h3>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t(text ?? "")}</p>
          </div>
        ))}
      </Group>
    </Panel>
  );
}

function HelpPanel({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<number | null>(null);
  const faqs = [
    [
      "Is my data stored online?",
      "Your profiles, preferences, history and My List are saved to your account, so they follow you to any device you sign in on.",
    ],
    [
      "How do Kids profiles work?",
      "Kids profiles receive a filtered catalog and cannot open restricted sports, mature or blocked titles.",
    ],
    [
      "How do I switch profiles?",
      "Use the profile chip in the header or Switch profile from this screen.",
    ],
  ];
  return (
    <Panel
      title={t("Help & About")}
      description={t("Answers and device information.")}
      onBack={onBack}
    >
      <Group title={t("Frequently asked questions")}>
        {faqs.map(([question, answer], index) => (
          <div key={question} className="border-b border-foreground/[0.06] last:border-0">
            <button
              type="button"
              onClick={() => setOpen(open === index ? null : index)}
              className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-sm font-semibold text-foreground"
            >
              <HelpCircle className="size-4 text-primary" />
              <span className="flex-1">{t(question ?? "")}</span>
              <ChevronRight className={`size-4 transition ${open === index ? "rotate-90" : ""}`} />
            </button>
            {open === index && (
              <p className="px-4 pb-4 pl-11 text-xs leading-relaxed text-muted-foreground">
                {t(answer ?? "")}
              </p>
            )}
          </div>
        ))}
      </Group>
      <Group title={t("About")}>
        <div className="flex items-center gap-3 px-4 py-4">
          <Info className="size-4 text-primary" />
          <span className="flex-1 text-sm font-semibold text-foreground">STREAM+</span>
          <span className="text-xs text-muted-foreground">
            {t("Version {version}", { version: "1.0.0" })}
          </span>
        </div>
        <a
          href="mailto:support@streamplus.app?subject=STREAM%2B%20feedback"
          className="flex min-h-14 items-center gap-3 border-t border-foreground/[0.06] px-4 text-sm font-semibold text-foreground"
        >
          <CircleHelp className="size-4 text-primary" />
          {t("Report a problem")}
          <ChevronRight className="ml-auto size-4 text-foreground/30" />
        </a>
      </Group>
    </Panel>
  );
}
