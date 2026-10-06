import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Baby,
  Bell,
  Bookmark,
  BookOpen,
  Check,
  ChevronRight,
  CircleHelp,
  Clock3,
  Download,
  Eye,
  Film,
  Gauge,
  Globe2,
  Grid3X3,
  HelpCircle,
  Info,
  Languages,
  Lock,
  Moon,
  Palette,
  Play,
  Plus,
  Save,
  Search,
  Settings2,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  UserRound,
  Users,
  Volume2,
  Wifi,
  X,
  Zap,
} from "lucide-react";
import { MobileHeader } from "./MobileHeader";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { useProfiles, avatarOptions, type StreamProfile } from "../lib/profiles";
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

type Section =
  | "hub"
  | "playback"
  | "subtitles"
  | "parental"
  | "appearance"
  | "notifications"
  | "downloads"
  | "activity"
  | "my-list"
  | "help";

const avatarGradients: Record<string, string> = {
  "avatar-blue": "from-sky-400 to-blue-700",
  "avatar-purple": "from-violet-400 to-purple-700",
  "avatar-coral": "from-orange-300 to-rose-600",
  "avatar-green": "from-emerald-300 to-green-700",
  "avatar-gold": "from-yellow-200 to-amber-600",
  "avatar-kids": "from-pink-300 to-fuchsia-700",
};

const sectionGroups: Array<{
  title: string;
  items: Array<{ id: Section; label: string; description: string; icon: typeof UserRound }>;
}> = [
  {
    title: "Viewing & Protection",
    items: [
      { id: "playback", label: "Playback", description: "Autoplay, quality, data use", icon: Play },
      {
        id: "subtitles",
        label: "Subtitles & Audio",
        description: "Languages and display",
        icon: Languages,
      },
      {
        id: "parental",
        label: "Parental Controls & PIN",
        description: "Maturity levels, access PIN",
        icon: Shield,
      },
    ],
  },
  {
    title: "App experience",
    items: [
      {
        id: "appearance",
        label: "Appearance",
        description: "Theme, color and layout",
        icon: Palette,
      },
      {
        id: "notifications",
        label: "Notifications",
        description: "Choose what this profile sees",
        icon: Bell,
      },
      {
        id: "downloads",
        label: "Downloads & Storage",
        description: "Quality, Wi-Fi and space",
        icon: Download,
      },
    ],
  },
  {
    title: "Your library",
    items: [
      {
        id: "activity",
        label: "Viewing Activity",
        description: "History and Continue Watching",
        icon: Clock3,
      },
      { id: "my-list", label: "My List", description: "Saved titles", icon: Bookmark },
    ],
  },
  {
    title: "Support",
    items: [
      {
        id: "help",
        label: "Help & About",
        description: "FAQ, privacy and feedback",
        icon: CircleHelp,
      },
    ],
  },
];

function AvatarBadge({ profile, size = "size-14" }: { profile: StreamProfile; size?: string }) {
  const isImage = profile.image.startsWith("data:") || profile.image.startsWith("http");
  return (
    <Avatar className={`${size} rounded-2xl ring-1 ring-white/15`}>
      {isImage && <AvatarImage src={profile.image} alt={`${profile.name} avatar`} />}
      <AvatarFallback
        className={`bg-gradient-to-br ${avatarGradients[profile.image] ?? avatarGradients["avatar-blue"]} text-xl font-black text-white`}
      >
        {profile.isKids ? "★" : profile.name.slice(0, 1).toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
}

function Toast({ message, onClose }: { message: string; onClose: () => void }) {
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-sm items-center gap-2 rounded-2xl border border-emerald-300/20 bg-[#151820] px-4 py-3 text-xs font-semibold text-white shadow-2xl shadow-black/40"
    >
      <Check className="size-4 text-emerald-400" />
      {message}
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss notification"
        className="ml-auto text-white/50"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}

function SettingsRow({
  label,
  description,
  icon: Icon,
  onClick,
  danger = false,
}: {
  label: string;
  description: string;
  icon: typeof UserRound;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${danger ? "text-red-300" : "text-white"}`}
    >
      <span
        className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${danger ? "bg-red-500/10 text-red-300" : "bg-white/[0.06] text-primary"}`}
      >
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{label}</span>
        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
          {description}
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-white/30 transition group-hover:translate-x-0.5 group-hover:text-white" />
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
        <span className="block text-sm font-semibold text-white">{label}</span>
        {description && (
          <span className="mt-0.5 block text-[11px] text-muted-foreground">{description}</span>
        )}
      </span>
      <span
        className={`relative h-6 w-11 shrink-0 rounded-full p-1 transition ${checked ? "bg-primary" : "bg-white/15"}`}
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
          className={`min-h-11 rounded-xl border px-3 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${value === option.value ? "border-primary bg-primary/15 text-white" : "border-white/10 bg-white/[0.03] text-muted-foreground hover:text-white"}`}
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
      <button
        type="button"
        onClick={onBack}
        className="mb-5 flex min-h-11 items-center gap-2 text-xs font-bold text-muted-foreground hover:text-white"
      >
        <ChevronRight className="size-4 rotate-180" />
        All settings
      </button>
      <div className="mb-5">
        <p className="eyebrow">Profile settings</p>
        <h2 className="font-display mt-1 text-2xl font-extrabold text-white">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

function Group({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="mb-5 overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.025]">
      {title && (
        <h3 className="border-b border-white/[0.06] px-4 py-3 text-[10px] font-black uppercase tracking-[0.16em] text-muted-foreground">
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
    <label className="flex min-h-14 items-center gap-3 border-b border-white/[0.06] px-4 py-3 last:border-0">
      <span className="min-w-0 flex-1 text-sm font-semibold text-white">{label}</span>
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
        className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#12151d] p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between">
          <div>
            <p className="eyebrow">Parental controls</p>
            <h2 className="font-display mt-1 text-xl font-extrabold text-white">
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
            className="flex size-10 items-center justify-center rounded-full bg-white/[0.06] text-white/70"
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
  const [manage, setManage] = useState(false);
  const [toast, setToast] = useState("");
  const [pinMode, setPinMode] = useState<"set" | "verify" | "remove" | null>(null);
  const [pendingSection, setPendingSection] = useState<Section | null>(null);
  useEffect(() => {
    if (!settings || typeof document === "undefined") return;
    const prefersLight =
      settings.theme === "light" ||
      (settings.theme === "system" && window.matchMedia("(prefers-color-scheme: light)").matches);
    document.documentElement.classList.toggle("light", prefersLight);
    document.documentElement.classList.toggle("dark", !prefersLight);
    document.documentElement.classList.toggle("reduce-motion", settings.reduceMotion);
    document.documentElement.dataset["streamAccent"] = settings.accent;
  }, [settings]);
  const notify = (message = "Saved on this device") => {
    setToast(message);
    window.setTimeout(() => setToast(""), 1800);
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
      <div className="min-h-screen bg-[#090a0f] text-white">
        <MobileHeader />
        <div className="mx-auto max-w-5xl space-y-4 px-4 py-8">
          <div className="h-28 animate-pulse rounded-3xl bg-white/[0.06]" />
          <div className="h-16 animate-pulse rounded-2xl bg-white/[0.06]" />
          <div className="h-16 animate-pulse rounded-2xl bg-white/[0.06]" />
        </div>
      </div>
    );

  const onPinSuccess = () => {
    const target = pendingSection;
    setPinMode(null);
    setPendingSection(null);
    if (target) setSection(target);
    notify("Parental controls unlocked");
  };
  return (
    <div className="min-h-screen bg-[#090a0f] pb-28 text-foreground">
      <MobileHeader />
      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 lg:px-8">
        <div className="grid gap-6 md:grid-cols-[250px_minmax(0,1fr)]">
          <aside className="md:sticky md:top-24 md:self-start">
            <div className="rounded-3xl border border-white/[0.08] bg-gradient-to-br from-white/[0.08] to-white/[0.02] p-5">
              <div className="flex items-center gap-3">
                <AvatarBadge profile={profile} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-white">{profile.name}</p>
                  {profile.isKids && (
                    <span className="mt-1 inline-flex rounded-full bg-pink-400/15 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-pink-300">
                      Kids
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  triggerHaptic("medium");
                  if (profile.isKids) {
                    const ok = await profiles.setKidsMode(false);
                    if (ok) notify("Switched to Standard Session");
                  } else {
                    const ok = await profiles.setKidsMode(true);
                    if (ok) notify("Kids Mode activated");
                  }
                }}
                className={`mt-5 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border text-xs font-bold transition active:scale-95 ${
                  profile.isKids
                    ? "border-amber-400/40 bg-amber-400/10 text-amber-300 hover:bg-amber-400/20"
                    : "border-white/10 bg-white/[0.04] text-white hover:bg-white/[0.08]"
                }`}
              >
                {profile.isKids ? <Shield className="size-3.5" /> : <Baby className="size-3.5" />}
                {profile.isKids ? "Exit Kids Mode" : "Switch to Kids Mode"}
              </button>
            </div>
            <nav className="mt-4 hidden space-y-1 md:block">
              {sectionGroups
                .flatMap((group) => group.items)
                .map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openSection(item.id)}
                    className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-xs font-bold transition ${section === item.id ? "bg-primary/15 text-white" : "text-muted-foreground hover:bg-white/[0.05] hover:text-white"}`}
                  >
                    <item.icon className="size-3.5" />
                    {item.label}
                  </button>
                ))}
            </nav>
          </aside>
          <div className="min-w-0">
            <div className="mb-5 flex items-end justify-between gap-3">
              <div>
                <p className="eyebrow">Device Session</p>
                <h1 className="font-display mt-1 text-3xl font-extrabold tracking-tight text-white">
                  {section === "hub"
                    ? "Session & Settings"
                    : sectionGroups
                        .flatMap((group) => group.items)
                        .find((item) => item.id === section)?.label}
                </h1>
              </div>
            </div>
            {section === "hub" ? (
              <HubContent profiles={profiles} openSection={openSection} notify={notify} />
            ) : (
              <SectionContent
                section={section}
                profile={profile}
                settings={settings}
                update={update}
                onBack={() => setSection("hub")}
                notify={notify}
                onPin={() => setPinMode(hasAdultPinSync() ? "verify" : "set")}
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
  profiles,
  openSection,
  notify,
}: {
  profiles: ReturnType<typeof useProfiles>;
  openSection: (section: Section) => void;
  notify: (msg?: string) => void;
}) {
  const isKids = profiles.isKids;

  const handleToggle = async () => {
    triggerHaptic("medium");
    if (isKids) {
      const ok = await profiles.setKidsMode(false);
      if (ok) notify("Switched to Standard Session");
    } else {
      const ok = await profiles.setKidsMode(true);
      if (ok) notify("Kids Mode activated");
    }
  };

  return (
    <>
      <div className="mb-6 rounded-3xl border border-white/[0.08] bg-gradient-to-br from-primary/[0.18] via-white/[0.04] to-transparent p-5 sm:p-6 shadow-xl">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                  isKids
                    ? "bg-amber-400/20 text-amber-300 border border-amber-400/30"
                    : "bg-primary/20 text-primary border border-primary/30"
                }`}
              >
                {isKids ? <Baby className="size-3" /> : <Shield className="size-3" />}
                {isKids ? "Kids Mode Active" : "Standard Cinema Session"}
              </span>
            </div>
            <h2 className="font-display mt-2 text-xl font-extrabold text-white sm:text-2xl">
              {isKids ? "Child-Friendly Catalog" : "Full Catalog & Cinema Mode"}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
              {isKids
                ? "Restricted to cartoons, animation, and family-approved titles. Mature content and sports are blocked."
                : "Full access to 4K releases, live sports desk, series, and customizable playback controls."}
            </p>
          </div>

          <button
            type="button"
            onClick={handleToggle}
            className={`shrink-0 flex items-center justify-center gap-2 rounded-2xl py-3 px-5 text-xs font-black shadow-lg transition active:scale-95 ${
              isKids
                ? "bg-amber-400 text-black hover:bg-amber-300 shadow-amber-400/20"
                : "bg-primary text-white hover:bg-primary/90 shadow-primary/25"
            }`}
          >
            {isKids ? <Shield className="size-4" /> : <Baby className="size-4" />}
            <span>{isKids ? "Switch to Standard" : "Switch to Kids Mode"}</span>
          </button>
        </div>
      </div>
      <div className="space-y-5 md:hidden">
        {sectionGroups.map((group) => (
          <div key={group.title}>
            <h2 className="mb-2 px-1 text-[10px] font-black uppercase tracking-[0.18em] text-muted-foreground">
              {group.title}
            </h2>
            <Group>
              {group.items.map((item) => (
                <SettingsRow key={item.id} {...item} onClick={() => openSection(item.id)} />
              ))}
            </Group>
          </div>
        ))}
      </div>
      <div className="hidden md:block">
        <h2 className="mb-2 px-1 text-[10px] font-black uppercase tracking-[0.18em] text-muted-foreground">
          Settings
        </h2>
        <Group>
          {sectionGroups
            .flatMap((group) => group.items)
            .map((item) => (
              <SettingsRow key={item.id} {...item} onClick={() => openSection(item.id)} />
            ))}
        </Group>
      </div>
    </>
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
}: {
  section: Exclude<Section, "hub">;
  profile: StreamProfile;
  settings: ProfileSettingsRecord;
  update: (patch: Partial<Omit<ProfileSettingsRecord, "profileId" | "updatedAt">>) => Promise<void>;
  onBack: () => void;
  notify: (message?: string) => void;
  onPin: () => void;
}) {
  switch (section) {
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
                <span className="text-sm font-bold text-white">On this device</span>
                <span className="text-xs text-muted-foreground">0 MB</span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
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
              className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-sm font-semibold text-red-300 hover:bg-white/[0.05] active:scale-[0.98] transition"
            >
              <Trash2 className="size-4" />
              Clear application cache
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

function EditProfile({
  profile,
  settings,
  update,
  onBack,
  notify,
}: {
  profile: StreamProfile;
  settings: ProfileSettingsRecord;
  update: SectionContentProps["update"];
  onBack: () => void;
  notify: (message?: string) => void;
}) {
  const profiles = useProfiles();
  const [name, setName] = useState(profile.name);
  const [avatar, setAvatar] = useState(profile.image);
  const [isKids, setIsKids] = useState(profile.isKids);
  const [error, setError] = useState("");
  const save = async () => {
    const ok = await profiles.updateProfile(profile.id, { name, image: avatar, isKids });
    if (!ok) return setError("Name is required and must be unique (maximum 20 characters).");
    notify("Profile updated");
  };
  return (
    <Panel
      title="Edit profile"
      description="Personalize this profile for its viewer."
      onBack={onBack}
    >
      <Group title="Identity">
        <label className="block px-4 py-3 text-xs font-bold text-muted-foreground">
          Name
          <input
            value={name}
            maxLength={20}
            onChange={(event) => setName(event.target.value.slice(0, 20))}
            className="mt-2 h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3 text-sm text-white outline-none focus:border-primary"
          />
        </label>
        <div className="border-t border-white/[0.06] p-4">
          <p className="text-xs font-bold text-muted-foreground">Avatar</p>
          <div className="mt-3 grid grid-cols-6 gap-2">
            {avatarOptions.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setAvatar(option)}
                className={`flex size-11 items-center justify-center rounded-xl bg-gradient-to-br ${avatarGradients[option]} text-white ${avatar === option ? "ring-2 ring-white ring-offset-2 ring-offset-[#11141b]" : "opacity-70 hover:opacity-100"}`}
              >
                {option === "avatar-kids" ? "★" : option.slice(-1).toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-3 border-t border-white/[0.06] px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-white">Kids profile</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Only child-friendly titles will be shown.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isKids}
            onClick={() => setIsKids((value) => !value)}
            className={`relative h-6 w-11 rounded-full p-1 transition ${isKids ? "bg-primary" : "bg-white/15"}`}
          >
            <span
              className={`block size-4 rounded-full bg-white transition ${isKids ? "translate-x-5" : ""}`}
            />
          </button>
        </div>
        {error && <p className="px-4 pb-3 text-xs text-red-300">{error}</p>}
        <button
          type="button"
          onClick={() => void save()}
          className="mx-4 mb-4 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-white"
        >
          <Save className="size-3.5" />
          Save profile
        </button>
      </Group>
      <Group title="Languages">
        <SelectField
          label="Interface language"
          value={settings.interfaceLanguage}
          options={["English", "French", "Spanish", "Portuguese"].map((value) => ({
            value,
            label: value,
          }))}
          onChange={(value) => void update({ interfaceLanguage: value })}
        />
        <SelectField
          label="Content language"
          value={settings.contentLanguage}
          options={["English", "French", "Spanish", "Portuguese"].map((value) => ({
            value,
            label: value,
          }))}
          onChange={(value) => void update({ contentLanguage: value })}
        />
      </Group>
      <Group>
        <button
          type="button"
          onClick={() => {
            if (
              profiles.profiles.length > 1 &&
              window.confirm(
                "Delete this profile? Its history, My List and settings will be erased.",
              )
            )
              void profiles.deleteProfile(profile.id);
          }}
          disabled={profiles.profiles.length <= 1}
          className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-sm font-semibold text-red-300 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Trash2 className="size-4" />
          Delete Profile
          <span className="ml-auto text-[10px] text-muted-foreground">
            {profiles.profiles.length <= 1 ? "Last profile" : "Permanent"}
          </span>
        </button>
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
            className={`mt-3 text-${settings.subtitleSize.toLowerCase()} font-bold ${settings.subtitleColor === "yellow" ? "text-yellow-300" : settings.subtitleColor === "cyan" ? "text-cyan-300" : "text-white"}`}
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
          className="flex min-h-14 w-full items-center gap-3 border-b border-white/[0.06] px-4 text-left"
        >
          <Lock className="size-4 text-primary" />
          <span className="flex-1 text-sm font-semibold text-white">
            {hasAdultPinSync() ? "Change or remove PIN" : "Set a parental PIN"}
          </span>
          <ChevronRight className="size-4 text-white/30" />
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
              className="rounded-xl bg-white/10 px-3 text-xs font-bold text-white"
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
              className="flex items-center gap-3 border-b border-white/[0.06] p-3 last:border-0"
            >
              <div className="flex size-12 items-center justify-center rounded-lg bg-white/[0.06]">
                <Film className="size-4 text-white/40" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">{item.title}</p>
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
                className="flex size-10 items-center justify-center rounded-xl text-muted-foreground hover:bg-white/[0.06] hover:text-red-300"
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
                className="flex size-10 items-center justify-center rounded-xl text-muted-foreground hover:bg-white/[0.06] hover:text-white"
              >
                <Eye className="size-4" />
              </button>
            </div>
          ))
        ) : (
          <div className="p-8 text-center">
            <Clock3 className="mx-auto size-8 text-white/20" />
            <p className="mt-3 text-sm font-semibold text-white">No viewing activity</p>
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
          className="min-h-11 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-bold text-white"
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
              className="group relative overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.03]"
            >
              <div className="aspect-[2/3] bg-gradient-to-br from-white/10 to-white/[0.02]">
                {item.posterPath && (
                  <img
                    src={`https://image.tmdb.org/t/p/w342${item.posterPath}`}
                    alt=""
                    className="size-full object-cover"
                  />
                )}
              </div>
              <div className="p-3">
                <p className="truncate text-xs font-bold text-white">{item.title}</p>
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
            <BookOpen className="mx-auto size-8 text-white/20" />
            <p className="mt-3 text-sm font-semibold text-white">Your list is empty</p>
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
          <div key={question} className="border-b border-white/[0.06] last:border-0">
            <button
              type="button"
              onClick={() => setOpen(open === index ? null : index)}
              className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-sm font-semibold text-white"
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
          <span className="flex-1 text-sm font-semibold text-white">STREAM+</span>
          <span className="text-xs text-muted-foreground">Version 1.0.0</span>
        </div>
        <a
          href="mailto:support@streamplus.app?subject=STREAM%2B%20feedback"
          className="flex min-h-14 items-center gap-3 border-t border-white/[0.06] px-4 text-sm font-semibold text-white"
        >
          <CircleHelp className="size-4 text-primary" />
          Report a problem
          <ChevronRight className="ml-auto size-4 text-white/30" />
        </a>
      </Group>
    </Panel>
  );
}
