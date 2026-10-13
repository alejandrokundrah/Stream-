import { useEffect, useMemo, useState, type ComponentType } from "react";
import { useNavigate } from "@tanstack/react-router";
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
  LockKeyhole,
  LogOut,
  MessageCircleQuestion,
  Moon,
  Palette,
  Play,
  Plus,
  Shield,
  ShieldCheck,
  Star,
  Sun,
  Trash2,
  Tv,
  UserCog,
  UserRound,
  X,
  RotateCcw,
  AlertCircle,
} from "lucide-react";
import { WatchlistIcon } from "./WatchlistIcon";
import { MobileHeader } from "./MobileHeader";
import { ProfileAvatar } from "./ProfileAvatar";
import { triggerHaptic } from "../lib/haptics";
import { useProfiles, type StreamProfile } from "../lib/profiles";
import { useAppSettings, useProfileSettings } from "../lib/settings";
import {
  clearHistory,
  getAdultPinLockRemaining,
  hasAdultPinSync,
  loadHistory,
  loadWatchlist,
  removeFromHistory,
  removeFromWatchlist,
  setAdultPin,
  verifyAdultPin,
  removeAdultPin,
  type LibraryEntry,
} from "../lib/library";
import type { ProfileSettingsRecord } from "../lib/local-db";
import { checkForUpdate, downloadAndInstall, requestInstallPermission, type UpdateInfo } from "../lib/updater";
import { toast as sonnerToast } from "sonner";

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
  href?: "/account";
  /** Show the current interface language on the right, like the design. */
  showLanguage?: boolean;
};

const generalRows: SettingsRowData[] = [
  { label: "Edit Profile", icon: UserRound, section: "profile" },
  { label: "Change Password", icon: LockKeyhole, href: "/account" },
  { label: "Notifications", icon: Bell, section: "notifications" },
  { label: "Security", icon: ShieldCheck, section: "parental" },
  { label: "Language", icon: Globe, section: "language", showLanguage: true },
];

const appRows: SettingsRowData[] = [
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
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-sm items-center gap-2 rounded-2xl border border-emerald-300/20 bg-surface px-4 py-3 text-xs font-semibold text-foreground shadow-2xl shadow-black/40"
    >
      <Check className="size-4 text-emerald-400" />
      {message}
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss notification"
        className="ml-auto text-foreground/50"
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
}: {
  label: string;
  icon: SettingsIcon;
  value?: string | undefined;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="card-soft group flex min-h-16 w-full items-center gap-4 px-5 py-3 text-left transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <Icon
        className={`size-6 shrink-0 ${danger ? "text-destructive" : "text-foreground"}`}
        strokeWidth={1.7}
      />
      <span
        className={`min-w-0 flex-1 truncate text-[17px] font-medium ${danger ? "text-destructive" : "text-foreground"}`}
      >
        {label}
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
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-foreground">{label}</span>
        {description && (
          <span className="mt-0.5 block text-[11px] text-muted-foreground">{description}</span>
        )}
      </span>
      <span
        className={`relative h-6 w-11 shrink-0 rounded-full p-1 transition ${checked ? "bg-primary" : "bg-foreground/15"}`}
      >
        <span
          className={`block size-4 rounded-full bg-white shadow transition ${checked ? "translate-x-5" : "translate-x-0"}`}
        />
      </span>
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
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          onClick={() => onChange(option.value)}
          className={`min-h-11 rounded-xl border px-3 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${value === option.value ? "border-primary bg-primary/15 text-foreground" : "border-foreground/10 bg-foreground/[0.03] text-muted-foreground hover:text-foreground"}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function Panel({
  title,
  description,
  onBack,
  children,
}: {
  title: string;
  description: string;
  onBack: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="animate-in fade-in slide-in-from-right-2 duration-200">
      {/* On phones the app bar above carries the back button and the title. */}
      <button
        type="button"
        onClick={onBack}
        className="mb-5 hidden min-h-11 items-center gap-2 text-xs font-bold text-muted-foreground hover:text-foreground desk:flex"
      >
        <ChevronRight className="size-4 rotate-180" />
        All settings
      </button>
      <div className="mb-5">
        <h2 className="font-display hidden text-2xl font-extrabold text-foreground desk:block">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground desk:mt-1">{description}</p>
      </div>
      {children}
    </section>
  );
}

function Group({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="card-soft mb-5 overflow-hidden rounded-3xl">
      {title && (
        <h3 className="border-b border-border px-5 py-3 text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
          {title}
        </h3>
      )}
      {children}
    </div>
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
  return (
    <label className="flex min-h-14 items-center gap-3 border-b border-foreground/[0.06] px-4 py-3 last:border-0">
      <span className="min-w-0 flex-1 text-sm font-semibold text-foreground">{label}</span>
      <select
        value={String(value)}
        onChange={(event) => onChange(event.target.value)}
        className="max-w-[48%] rounded-lg border border-white/10 bg-black/20 px-2 py-2 text-right text-xs font-semibold text-white outline-none focus:border-primary"
      >
        {options.map((option) => (
          <option key={String(option.value)} value={String(option.value)}>
            {option.label}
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
  mode: "set" | "verify" | "remove";
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setError("");
    if (!/^\d{4}$/.test(pin)) return setError("Use exactly 4 digits.");
    if (mode === "set" && pin !== confirm) return setError("PINs do not match.");
    if (getAdultPinLockRemaining() > 0)
      return setError("Too many attempts. Try again in 30 seconds.");
    setBusy(true);
    const result = mode === "set" ? await setAdultPin(pin) : await verifyAdultPin(pin);
    if (!result || (mode !== "set" && !result)) {
      setBusy(false);
      return setError("That PIN is not correct.");
    }
    if (mode === "remove") removeAdultPin();
    setBusy(false);
    onSuccess();
  };
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-sm rounded-3xl border border-foreground/10 bg-surface p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between">
          <div>
            <p className="eyebrow">Parental controls</p>
            <h2 className="font-display mt-1 text-xl font-extrabold text-foreground">
              {mode === "set"
                ? "Create a 4-digit PIN"
                : mode === "remove"
                  ? "Remove PIN"
                  : "Enter your PIN"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex size-10 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground/70"
          >
            <X className="size-4" />
          </button>
        </div>
        <input
          autoFocus
          inputMode="numeric"
          maxLength={4}
          type="password"
          value={pin}
          onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
          placeholder="••••"
          className="mt-6 h-14 w-full rounded-2xl border border-white/10 bg-black/20 text-center text-2xl tracking-[0.5em] text-white outline-none focus:border-primary"
        />
        {mode === "set" && (
          <input
            inputMode="numeric"
            maxLength={4}
            type="password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value.replace(/\D/g, ""))}
            placeholder="Repeat PIN"
            className="mt-3 h-12 w-full rounded-2xl border border-white/10 bg-black/20 px-4 text-center text-sm tracking-[0.35em] text-white outline-none focus:border-primary"
          />
        )}
        {error && <p className="mt-3 text-xs text-red-300">{error}</p>}
        <button
          type="button"
          disabled={busy}
          onClick={() => void submit()}
          className="mt-5 min-h-12 w-full rounded-xl bg-primary text-sm font-bold text-white disabled:opacity-50"
        >
          {busy ? "Checking…" : "Continue"}
        </button>
      </div>
    </div>
  );
}

export function ProfileSettingsHub() {
  const profiles = useProfiles();
  const profile = profiles.activeProfile;
  const navigate = useNavigate();
  const profileSettings = useProfileSettings(profile?.id);
  const appSettings = useAppSettings();
  const settings = profileSettings.settings;
  const [section, setSection] = useState<Section>("hub");
  const [toastMsg, setToastMsg] = useState("");
  const [pinMode, setPinMode] = useState<"set" | "verify" | "remove" | null>(null);
  const [pendingSection, setPendingSection] = useState<Section | null>(null);
  const [pendingExitKidsMode, setPendingExitKidsMode] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const notify = (message = "Saved on this device") => {
    setToastMsg(message);
    window.setTimeout(() => setToastMsg(""), 1800);
  };
  
  const checkForAppUpdate = async (): Promise<UpdateInfo | null> => {
    if (checkingUpdate) return null;
    setCheckingUpdate(true);
    const info = await checkForUpdate();
    setUpdateInfo(info);
    setCheckingUpdate(false);
    return info;
  };

  const installUpdate = async () => {
    if (!updateInfo) return;
    const result = await downloadAndInstall(updateInfo.downloadUrl);
    if (result.needsPermission) {
      const granted = await requestInstallPermission();
      if (granted) {
        await downloadAndInstall(updateInfo.downloadUrl);
      } else {
        sonnerToast('Permission required', { description: 'Please allow installing apps from this source in Settings.' });
      }
    } else if (result.installStarted) {
      sonnerToast('Installing update...', { description: 'The app will restart when complete.' });
    } else if (result.downloadStarted) {
      sonnerToast('Downloading update...', { description: 'You will be prompted to install when ready.' });
    }
  };
  const update = async (patch: Partial<Omit<ProfileSettingsRecord, "profileId" | "updatedAt">>) => {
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

  if (profiles.loading || !profile || profileSettings.loading || !settings)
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
        if (ok) notify("Switched to Standard Session");
      });
    } else {
      notify("Parental controls unlocked");
    }
  };

  const toggleKidsMode = async () => {
    triggerHaptic("medium");
    if (profile.isKids) {
      if (hasAdultPinSync()) {
        setPendingExitKidsMode(true);
        setPinMode("verify");
      } else {
        const ok = await profiles.setKidsMode(false);
        if (ok) notify("Switched to Standard Session");
      }
    } else {
      const ok = await profiles.setKidsMode(true);
      if (ok) notify("Kids Mode activated");
    }
  };

  const goBack = () => {
    triggerHaptic("light");
    if (section !== "hub") setSection("hub");
    else window.history.back();
  };

  const title = section === "hub" ? "Settings" : sectionLabels[section];
  const navRows = [...generalRows, ...appRows, ...preferenceRows].filter((row) => row.section);

  return (
    <div className="app-canvas min-h-screen pb-28 text-foreground desk:pb-12">
      <div className="hidden desk:block">
        <MobileHeader />
      </div>

      {/* Phone app bar: back, centred title */}
      <header className="sticky top-0 z-20 border-b border-border bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur-xl desk:hidden">
        <div className="grid h-16 grid-cols-[2.75rem_1fr_2.75rem] items-center px-4">
          <button
            type="button"
            onClick={goBack}
            aria-label={section === "hub" ? "Go back" : "Back to settings"}
            className="flex size-11 items-center justify-center rounded-full transition hover:bg-foreground/[0.06] active:scale-90"
          >
            <ArrowLeft className="size-6" strokeWidth={1.8} />
          </button>
          <h1 className="text-center font-display text-lg font-semibold">{title}</h1>
          <span aria-hidden="true" />
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-5 desk:px-6 desk:py-8 desk:lg:px-8">
        <div className="grid gap-6 desk:grid-cols-[260px_minmax(0,1fr)]">
          <aside className="desk:sticky desk:top-24 desk:self-start">
            <div
              className={`card-soft items-center gap-4 p-4 ${section === "hub" ? "flex" : "hidden desk:flex"}`}
            >
              <ProfileAvatar profile={profile} className="size-14 rounded-full text-xl" />
              <div className="min-w-0">
                <p className="truncate font-display text-lg font-bold">{profile.name}</p>
                <p className="text-sm text-muted-foreground">
                  {profile.isKids ? "Kids session" : "Standard session"}
                </p>
              </div>
            </div>
            <nav className="mt-4 hidden space-y-1 desk:block" aria-label="Settings sections">
              {navRows.map((row) => {
                const Icon = row.icon;
                const target = row.section!;
                return (
                  <button
                    key={row.label}
                    type="button"
                    onClick={() => openSection(target)}
                    className={`flex min-h-11 w-full items-center gap-3 rounded-2xl px-3 text-left text-sm font-medium transition ${
                      section === target
                        ? "bg-primary/10 text-primary"
                        : "text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground"
                    }`}
                  >
                    <Icon className="size-4" strokeWidth={1.8} />
                    {row.label}
                  </button>
                );
              })}
            </nav>
          </aside>

          <div className="min-w-0">
            <h1 className="mb-5 hidden font-display text-3xl font-extrabold tracking-tight desk:block">
              {title}
            </h1>
            {section === "hub" ? (
              <HubContent
                interfaceLanguage={settings.interfaceLanguage}
                openSection={openSection}
                onSwitchProfile={() => {
                  triggerHaptic("medium");
                  void navigate({ to: "/profiles" });
                }}
                onOpenAccount={() => {
                  triggerHaptic("light");
                  void navigate({ to: "/account" });
                }}
              />
            ) : (
              <SectionContent
                section={section}
                profile={profile}
                settings={settings}
                update={update}
                onBack={() => setSection("hub")}
                notify={notify}
                onPin={() => setPinMode(hasAdultPinSync() ? "verify" : "set")}
                onToggleKids={() => void toggleKidsMode()}
                updateInfo={updateInfo}
                checkingUpdate={checkingUpdate}
                checkForAppUpdate={checkForAppUpdate}
                installUpdate={installUpdate}
              />
            )}
          </div>
        </div>
      </main>
      {toastMsg && <Toast message={toastMsg} onClose={() => setToastMsg("")} />}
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
  interfaceLanguage,
  openSection,
  onSwitchProfile,
  onOpenAccount,
}: {
  interfaceLanguage: string;
  openSection: (section: Section) => void;
  onSwitchProfile: () => void;
  onOpenAccount: () => void;
}) {
  const renderRows = (rows: SettingsRowData[]) =>
    rows.map((row) => (
      <SettingsRow
        key={row.label}
        label={row.label}
        icon={row.icon}
        value={row.showLanguage ? interfaceLanguage : undefined}
        onClick={() => {
          triggerHaptic("light");
          if (row.href) onOpenAccount();
          else if (row.section) openSection(row.section);
        }}
      />
    ));

  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-3 font-display text-xl font-bold">General</h2>
        <div className="space-y-3">{renderRows(generalRows)}</div>
      </section>
      <section>
        <h2 className="mb-3 font-display text-xl font-bold">App Settings</h2>
        <div className="space-y-3">{renderRows(appRows)}</div>
      </section>
      <section>
        <h2 className="mb-3 font-display text-xl font-bold">Preferences</h2>
        <div className="space-y-3">
          {renderRows(preferenceRows)}
          <SettingsRow label="Switch Profile" icon={LogOut} danger onClick={onSwitchProfile} />
        </div>
      </section>
    </div>
  );
}

function SectionContent({
  section,
  profile,
  settings,
  update,
  onBack,
  notify,
  onPin,
  onToggleKids,
  updateInfo,
  checkingUpdate,
  checkForAppUpdate,
  installUpdate,
}: {
  section: Exclude<Section, "hub">;
  profile: StreamProfile;
  settings: ProfileSettingsRecord;
  update: (patch: Partial<Omit<ProfileSettingsRecord, "profileId" | "updatedAt">>) => Promise<void>;
  onBack: () => void;
  notify: (message?: string) => void;
  onPin: () => void;
  onToggleKids: () => void;
  updateInfo: UpdateInfo | null;
  checkingUpdate: boolean;
  checkForAppUpdate: () => Promise<UpdateInfo | null>;
  installUpdate: () => Promise<void>;
}) {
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
        <Panel title="Playback" description="Tune how titles start and play." onBack={onBack}>
          <Group title="Playback behavior">
            <Toggle
              label="Autoplay next episode"
              checked={settings.autoplayNextEpisode}
              onChange={(value) => void update({ autoplayNextEpisode: value })}
            />
            <Toggle
              label="Autoplay previews"
              description="Play previews while browsing"
              checked={settings.autoplayPreviews}
              onChange={(value) => void update({ autoplayPreviews: value })}
            />
            <Toggle
              label="Skip intro"
              checked={settings.skipIntro}
              onChange={(value) => void update({ skipIntro: value })}
            />
            <Toggle
              label="Skip recap"
              checked={settings.skipRecap}
              onChange={(value) => void update({ skipRecap: value })}
            />
          </Group>
          <Group title="Quality & data">
            <SelectField
              label="Default video quality"
              value={settings.videoQuality}
              options={["auto", "low", "medium", "high"].map((value) => ({
                value,
                label: value.slice(0, 1).toUpperCase() + value.slice(1),
              }))}
              onChange={(value) =>
                void update({ videoQuality: value as ProfileSettingsRecord["videoQuality"] })
              }
            />
            <Toggle
              label="Wi-Fi only streaming"
              checked={settings.wifiOnlyStreaming}
              onChange={(value) => void update({ wifiOnlyStreaming: value })}
            />
            <Toggle
              label="Data saver"
              checked={settings.dataSaver}
              onChange={(value) => void update({ dataSaver: value })}
            />
            <SelectField
              label="Default playback speed"
              value={settings.playbackSpeed}
              options={[0.75, 1, 1.25, 1.5, 2].map((value) => ({ value, label: `${value}×` }))}
              onChange={(value) => void update({ playbackSpeed: Number(value) })}
            />
          </Group>
        </Panel>
      );
    case "subtitles":
      return <SubtitlesPanel settings={settings} update={update} onBack={onBack} />;
    case "parental":
      return <ParentalPanel settings={settings} update={update} onBack={onBack} onPin={onPin} />;
    case "appearance":
      return (
        <Panel title="Appearance" description="Make STREAM+ feel like yours." onBack={onBack}>
          <Group title="Theme">
            <SelectField
              label="Theme"
              value={settings.theme}
              options={["dark", "light", "system"].map((value) => ({
                value,
                label: value.slice(0, 1).toUpperCase() + value.slice(1),
              }))}
              onChange={(value) => void update({ theme: value as ProfileSettingsRecord["theme"] })}
            />
            <SelectField
              label="Accent color"
              value={settings.accent}
              options={["red", "blue", "purple", "green", "orange"].map((value) => ({
                value,
                label: value.slice(0, 1).toUpperCase() + value.slice(1),
              }))}
              onChange={(value) =>
                void update({ accent: value as ProfileSettingsRecord["accent"] })
              }
            />
            <Toggle
              label="Reduce motion"
              checked={settings.reduceMotion}
              onChange={(value) => void update({ reduceMotion: value })}
            />
          </Group>
          <Group title="Home layout">
            <SelectField
              label="Grid density"
              value={settings.gridDensity}
              options={[
                { value: "comfortable", label: "Comfortable" },
                { value: "compact", label: "Compact" },
              ]}
              onChange={(value) =>
                void update({ gridDensity: value as ProfileSettingsRecord["gridDensity"] })
              }
            />
          </Group>
        </Panel>
      );
    case "notifications":
      return (
        <Panel
          title="Notifications"
          description="Control reminders for this profile."
          onBack={onBack}
        >
          <Group>
            <Toggle
              label="New releases"
              checked={settings.notifyNewReleases}
              onChange={(value) => void update({ notifyNewReleases: value })}
            />
            <Toggle
              label="Recommendations"
              checked={settings.notifyRecommendations}
              onChange={(value) => void update({ notifyRecommendations: value })}
            />
            <Toggle
              label="Continue Watching reminders"
              checked={settings.notifyContinueWatching}
              onChange={(value) => void update({ notifyContinueWatching: value })}
            />
          </Group>
        </Panel>
      );
    case "downloads":
      return (
        <Panel
          title="Downloads & Storage"
          description="Manage local storage preferences."
          onBack={onBack}
        >
          <Group title="Storage used">
            <div className="p-4">
              <div className="flex items-end justify-between">
                <span className="text-sm font-bold text-foreground">On this device</span>
                <span className="text-xs text-muted-foreground">0 MB</span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-foreground/10">
                <div className="h-full w-0 rounded-full bg-primary" />
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                Downloads and cache will appear here when offline playback is enabled.
              </p>
            </div>
          </Group>
          <Group title="Download preferences">
            <SelectField
              label="Download quality"
              value={settings.downloadQuality}
              options={[
                { value: "standard", label: "Standard" },
                { value: "high", label: "High" },
              ]}
              onChange={(value) =>
                void update({ downloadQuality: value as ProfileSettingsRecord["downloadQuality"] })
              }
            />
            <Toggle
              label="Download over Wi-Fi only"
              checked={settings.downloadWifiOnly}
              onChange={(value) => void update({ downloadWifiOnly: value })}
            />
            <button
              type="button"
              onClick={() => {
                triggerHaptic("medium");
                try {
                  sessionStorage.clear();
                  notify("Application cache cleared (0 MB remaining)");
                } catch {
                  notify("Application cache cleared");
                }
              }}
              className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-sm font-semibold text-red-300 hover:bg-foreground/[0.05] active:scale-[0.98] transition"
            >
              <Trash2 className="size-4" />
              Clear application cache
            </button>
          </Group>
          <Group title="App Updates">
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-foreground">Check for updates</p>
                  <p className="text-xs text-muted-foreground">
                    Download and install the latest version from GitHub
                  </p>
                </div>
                <button
                  type="button"
                  disabled={checkingUpdate}
                  onClick={checkForAppUpdate}
                  className={`min-h-10 rounded-xl px-4 text-xs font-bold transition ${checkingUpdate ? "bg-foreground/10 text-muted-foreground" : "bg-primary text-primary-foreground hover:opacity-90"}`}
                >
                  {checkingUpdate ? (
                    <>
                      <RotateCcw className="size-4 mr-2 animate-spin" /> Checking...
                    </>
                  ) : (
                    "Check now"
                  )}
                </button>
              </div>
              {updateInfo && updateInfo.hasUpdate && (
                <div className="rounded-xl border border-primary/30 bg-primary/10 p-3">
                  <p className="text-sm font-semibold text-primary">Update available!</p>
                  <p className="mt-1 text-xs text-foreground/80">
                    Version {updateInfo.latestVersion} ({updateInfo.tagName})
                  </p>
                  {updateInfo.releaseNotes && (
                    <p className="mt-2 text-[10px] text-foreground/70 line-clamp-2">
                      {updateInfo.releaseNotes.split('\n').slice(0, 3).join('\n')}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={installUpdate}
                    className="mt-3 min-h-10 w-full rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground"
                  >
                    Download and Install
                  </button>
                </div>
              )}
              {updateInfo && !updateInfo.hasUpdate && !checkingUpdate && (
                <p className="text-xs text-muted-foreground text-center">
                  You are on the latest version ({updateInfo.currentVersion})
                </p>
              )}
            </div>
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
  settings: ProfileSettingsRecord;
  update: (patch: Partial<Omit<ProfileSettingsRecord, "profileId" | "updatedAt">>) => Promise<void>;
  onBack: () => void;
  onToggleKids: () => void;
}) {
  const [name, setName] = useState(settings.displayName);
  const trimmedName = name.trim();
  const shownName = settings.displayName || profile.name;

  return (
    <Panel title="Edit Profile" description="Your profile on this device." onBack={onBack}>
      <div className="card-soft mb-5 flex items-center gap-4 rounded-3xl p-5">
        <ProfileAvatar profile={profile} className="size-16 rounded-full text-2xl" />
        <div className="min-w-0">
          <p className="truncate font-display text-xl font-bold text-foreground">{shownName}</p>
          <p className="text-sm text-muted-foreground">
            {profile.isKids ? "Kids session" : "Standard session"}
          </p>
        </div>
      </div>
      <Group title="Display name">
        <form
          className="flex gap-2 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (trimmedName !== settings.displayName) void update({ displayName: trimmedName });
          }}
        >
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={24}
            placeholder="Your name"
            aria-label="Display name"
            className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
          />
          <button
            type="submit"
            disabled={trimmedName === settings.displayName}
            className="h-11 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition active:scale-95 disabled:opacity-50"
          >
            Save
          </button>
        </form>
        <p className="px-4 pb-4 text-xs text-muted-foreground">
          Shown in the Home greeting. Leave it empty for a generic hello.
        </p>
      </Group>
      <Group title="Session">
        <Toggle
          label="Kids Mode"
          description="Only child-friendly titles. Leaving Kids Mode asks for the parental PIN when one is set."
          checked={profile.isKids}
          onChange={() => onToggleKids()}
        />
      </Group>
      <p className="px-1 text-xs text-muted-foreground">
        The Standard and Kids profiles have fixed names and pictures on this device.
      </p>
    </Panel>
  );
}

const LANGUAGES = ["English", "French", "Spanish", "Portuguese"].map((value) => ({
  value,
  label: value,
}));

function LanguagePanel({
  settings,
  update,
  onBack,
}: {
  settings: ProfileSettingsRecord;
  update: SectionContentProps["update"];
  onBack: () => void;
}) {
  return (
    <Panel title="Language" description="Choose your preferred languages." onBack={onBack}>
      <Group>
        <SelectField
          label="Interface language"
          value={settings.interfaceLanguage}
          options={LANGUAGES}
          onChange={(value) => void update({ interfaceLanguage: value })}
        />
        <SelectField
          label="Content language"
          value={settings.contentLanguage}
          options={LANGUAGES}
          onChange={(value) => void update({ contentLanguage: value })}
        />
      </Group>
    </Panel>
  );
}

function LegalPanel({ onBack }: { onBack: () => void }) {
  return (
    <Panel title="Legal and Policies" description="How STREAM+ handles your data." onBack={onBack}>
      <Group title="Privacy">
        <div className="flex items-start gap-3 px-5 py-4">
          <FileText className="mt-0.5 size-5 shrink-0 text-primary" />
          <p className="text-sm leading-relaxed text-foreground/80">
            Profiles, preferences, history and My List stay in this device&apos;s local storage.
          </p>
        </div>
      </Group>
      <Group>
        <a
          href="mailto:support@streamplus.app?subject=STREAM%2B%20legal%20question"
          className="flex min-h-14 items-center gap-3 px-5 text-sm font-semibold text-foreground"
        >
          <CircleHelp className="size-5 text-primary" />
          Contact us about terms or privacy
          <ChevronRight className="ml-auto size-4 text-foreground/35" />
        </a>
      </Group>
    </Panel>
  );
}

type SectionContentProps = {
  update: (patch: Partial<Omit<ProfileSettingsRecord, "profileId" | "updatedAt">>) => Promise<void>;
};

function SubtitlesPanel({
  settings,
  update,
  onBack,
}: {
  settings: ProfileSettingsRecord;
  update: SectionContentProps["update"];
  onBack: () => void;
}) {
  return (
    <Panel
      title="Subtitles & Audio"
      description="Choose how dialogue appears and sounds."
      onBack={onBack}
    >
      <Group title="Defaults">
        <SelectField
          label="Subtitles"
          value={settings.subtitles}
          options={[
            { value: "off", label: "Off" },
            { value: "auto", label: "Auto" },
            { value: "always", label: "Always on" },
          ]}
          onChange={(value) =>
            void update({ subtitles: value as ProfileSettingsRecord["subtitles"] })
          }
        />
        <SelectField
          label="Subtitle language"
          value={settings.subtitleLanguage}
          options={["English", "French", "Spanish", "Portuguese"].map((value) => ({
            value,
            label: value,
          }))}
          onChange={(value) => void update({ subtitleLanguage: value })}
        />
        <SelectField
          label="Audio language"
          value={settings.audioLanguage}
          options={["English", "French", "Spanish", "Portuguese"].map((value) => ({
            value,
            label: value,
          }))}
          onChange={(value) => void update({ audioLanguage: value })}
        />
        <Toggle
          label="Audio description"
          description="Narrated descriptions when supported"
          checked={settings.audioDescription}
          onChange={(value) => void update({ audioDescription: value })}
        />
      </Group>
      <Group title="Subtitle appearance">
        <SelectField
          label="Text size"
          value={settings.subtitleSize}
          options={["S", "M", "L", "XL"].map((value) => ({ value, label: value }))}
          onChange={(value) =>
            void update({ subtitleSize: value as ProfileSettingsRecord["subtitleSize"] })
          }
        />
        <SelectField
          label="Text color"
          value={settings.subtitleColor}
          options={["white", "yellow", "cyan"].map((value) => ({
            value,
            label: value.slice(0, 1).toUpperCase() + value.slice(1),
          }))}
          onChange={(value) =>
            void update({ subtitleColor: value as ProfileSettingsRecord["subtitleColor"] })
          }
        />
        <SelectField
          label="Background"
          value={settings.subtitleBackground}
          options={["none", "box", "shadow"].map((value) => ({
            value,
            label: value.slice(0, 1).toUpperCase() + value.slice(1),
          }))}
          onChange={(value) =>
            void update({
              subtitleBackground: value as ProfileSettingsRecord["subtitleBackground"],
            })
          }
        />
        <SelectField
          label="Edge style"
          value={settings.subtitleEdge}
          options={["none", "outline", "raised"].map((value) => ({
            value,
            label: value.slice(0, 1).toUpperCase() + value.slice(1),
          }))}
          onChange={(value) =>
            void update({ subtitleEdge: value as ProfileSettingsRecord["subtitleEdge"] })
          }
        />
        <div className="m-4 rounded-xl bg-black/40 p-4 text-center">
          <p className="text-xs text-muted-foreground">Live preview</p>
          <p
            className={`mt-3 text-${settings.subtitleSize.toLowerCase()} font-bold ${settings.subtitleColor === "yellow" ? "text-yellow-300" : settings.subtitleColor === "cyan" ? "text-cyan-300" : "text-foreground"}`}
          >
            Hello, welcome back.
          </p>
        </div>
      </Group>
    </Panel>
  );
}

function ParentalPanel({
  settings,
  update,
  onBack,
  onPin,
}: {
  settings: ProfileSettingsRecord;
  update: SectionContentProps["update"];
  onBack: () => void;
  onPin: () => void;
}) {
  const [titleId, setTitleId] = useState("");
  const blocked = settings.blockedTitles;
  return (
    <Panel title="Parental Controls" description="Set boundaries for this profile." onBack={onBack}>
      <Group title="Maturity level">
        <Choice
          value={settings.maturityLevel}
          options={[
            { value: "kids", label: "Kids" },
            { value: "teens", label: "Teens" },
            { value: "adults", label: "Adults" },
          ]}
          onChange={(value) =>
            void update({ maturityLevel: value as ProfileSettingsRecord["maturityLevel"] })
          }
        />
        <p className="px-4 pb-4 pt-3 text-[11px] text-muted-foreground">
          Content is filtered before it reaches home rails, search results, categories and title
          links.
        </p>
      </Group>
      <Group title="PIN protection">
        <button
          type="button"
          onClick={onPin}
          className="flex min-h-14 w-full items-center gap-3 border-b border-foreground/[0.06] px-4 text-left"
        >
          <Lock className="size-4 text-primary" />
          <span className="flex-1 text-sm font-semibold text-foreground">
            {hasAdultPinSync() ? "Change or remove PIN" : "Set a parental PIN"}
          </span>
          <ChevronRight className="size-4 text-foreground/30" />
        </button>
        <Toggle
          label="Require PIN to switch away from Kids"
          checked={settings.requirePinToSwitch}
          onChange={(value) => void update({ requirePinToSwitch: value })}
        />
        <Toggle
          label="Lock this profile"
          description="Require the PIN before opening it"
          checked={settings.profileLocked}
          onChange={(value) => void update({ profileLocked: value })}
        />
        <Toggle
          label="Show 18+ content"
          description="Display mature titles and 18+ section in navigation"
          checked={settings.matureContent}
          onChange={(value) => void update({ matureContent: value })}
        />
      </Group>
      <Group title="Blocked titles">
        <div className="p-4">
          <p className="text-xs text-muted-foreground">
            Add a movie or series ID to block it for this profile.
          </p>
          <div className="mt-3 flex gap-2">
            <input
              value={titleId}
              onChange={(event) => setTitleId(event.target.value)}
              placeholder="TMDB title ID"
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 px-3 text-sm text-white outline-none focus:border-primary"
            />
            <button
              type="button"
              onClick={() => {
                if (!titleId.trim() || blocked.includes(titleId.trim())) return;
                void update({ blockedTitles: [...blocked, titleId.trim()] });
                setTitleId("");
              }}
              className="rounded-xl bg-foreground/10 px-3 text-xs font-bold text-foreground"
            >
              Block
            </button>
          </div>
          {blocked.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {blocked.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    void update({ blockedTitles: blocked.filter((item) => item !== id) })
                  }
                  className="rounded-full bg-red-400/10 px-3 py-1 text-[11px] text-red-200"
                >
                  {id} ×
                </button>
              ))}
            </div>
          )}
        </div>
      </Group>
    </Panel>
  );
}

function ActivityPanel({
  settings,
  update,
  onBack,
}: {
  settings: ProfileSettingsRecord;
  update: SectionContentProps["update"];
  onBack: () => void;
}) {
  const [items, setItems] = useState<LibraryEntry[]>([]);
  useEffect(() => {
    void loadHistory().then(setItems);
  }, []);
  const clear = () => {
    if (window.confirm("Clear all viewing activity for this profile?"))
      void clearHistory().then(() => setItems([]));
  };
  return (
    <Panel
      title="Viewing Activity"
      description="Only this profile's history is shown here."
      onBack={onBack}
    >
      <div className="mb-3 flex justify-end">
        <button
          type="button"
          onClick={clear}
          disabled={!items.length}
          className="min-h-11 rounded-xl border border-red-400/20 px-3 text-xs font-bold text-red-300 disabled:opacity-40"
        >
          Clear all history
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
                  {item.mediaType === "tv" ? "Series" : "Movie"}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  void removeFromHistory(item.mediaId, item.mediaType).then(() =>
                    setItems((current) => current.filter((value) => value !== item)),
                  )
                }
                aria-label={`Remove ${item.title}`}
                className="flex size-10 items-center justify-center rounded-xl text-muted-foreground hover:bg-foreground/[0.06] hover:text-red-300"
              >
                <Trash2 className="size-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  void update({
                    hiddenContinueWatching: [
                      ...settings.hiddenContinueWatching,
                      `${item.mediaType}:${item.mediaId}`,
                    ],
                  })
                }
                aria-label={`Hide ${item.title} from Continue Watching`}
                className="flex size-10 items-center justify-center rounded-xl text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
              >
                <Eye className="size-4" />
              </button>
            </div>
          ))
        ) : (
          <div className="p-8 text-center">
            <Clock3 className="mx-auto size-8 text-foreground/20" />
            <p className="mt-3 text-sm font-semibold text-foreground">No viewing activity</p>
            <p className="mt-1 text-xs text-muted-foreground">Titles you start will appear here.</p>
          </div>
        )}
      </Group>
      <Group title="Continue Watching">
        <Toggle
          label="Show continue-watching reminders"
          checked={settings.notifyContinueWatching}
          onChange={(value) => void update({ notifyContinueWatching: value })}
        />
      </Group>
    </Panel>
  );
}

function MyListPanel({ onBack }: { onBack: () => void }) {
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
    <Panel title="My List" description="Saved titles for this profile." onBack={onBack}>
      <div className="mb-3 flex justify-end">
        <select
          value={sort}
          onChange={(event) => setSort(event.target.value)}
          className="min-h-11 rounded-xl border border-foreground/10 bg-foreground/[0.04] px-3 text-xs font-bold text-foreground"
        >
          <option value="recent">Recently added</option>
          <option value="az">A–Z</option>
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
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Group>
          <div className="p-10 text-center">
            <BookOpen className="mx-auto size-8 text-foreground/20" />
            <p className="mt-3 text-sm font-semibold text-foreground">Your list is empty</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Use the bookmark on any title to save it here.
            </p>
          </div>
        </Group>
      )}
    </Panel>
  );
}

function HelpPanel({ onBack }: { onBack: () => void }) {
  const [open, setOpen] = useState<number | null>(null);
  const faqs = [
    [
      "Is my data stored online?",
      "No. Profiles, preferences, history and My List stay in this device's local storage.",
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
    <Panel title="Help & About" description="Answers and device information." onBack={onBack}>
      <Group title="Frequently asked questions">
        {faqs.map(([question, answer], index) => (
          <div key={question} className="border-b border-foreground/[0.06] last:border-0">
            <button
              type="button"
              onClick={() => setOpen(open === index ? null : index)}
              className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-sm font-semibold text-foreground"
            >
              <HelpCircle className="size-4 text-primary" />
              <span className="flex-1">{question}</span>
              <ChevronRight className={`size-4 transition ${open === index ? "rotate-90" : ""}`} />
            </button>
            {open === index && (
              <p className="px-4 pb-4 pl-11 text-xs leading-relaxed text-muted-foreground">
                {answer}
              </p>
            )}
          </div>
        ))}
      </Group>
      <Group title="About">
        <div className="flex items-center gap-3 px-4 py-4">
          <Info className="size-4 text-primary" />
          <span className="flex-1 text-sm font-semibold text-foreground">STREAM+</span>
          <span className="text-xs text-muted-foreground">Version 1.0.0</span>
        </div>
        <a
          href="mailto:support@streamplus.app?subject=STREAM%2B%20feedback"
          className="flex min-h-14 items-center gap-3 border-t border-foreground/[0.06] px-4 text-sm font-semibold text-foreground"
        >
          <CircleHelp className="size-4 text-primary" />
          Report a problem
          <ChevronRight className="ml-auto size-4 text-foreground/30" />
        </a>
      </Group>
    </Panel>
  );
}
