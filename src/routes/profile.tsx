import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Bell,
  Bookmark,
  Captions,
  Check,
  Clock,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  Film,
  History as HistoryIcon,
  Info,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  MonitorSpeaker,
  Moon,
  Play,
  Plus,
  Shield,
  Sun,
  Trash2,
  TriangleAlert,
  User as UserIcon,
  Unlock,
  Wifi,
  ShoppingCart,
} from "lucide-react";
import { Separator } from "../components/ui/separator";
import { Switch } from "../components/ui/switch";
import { Label } from "../components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "../components/ui/avatar";
import { MobileHeader } from "../components/MobileHeader";
import {
  clearHistory,
  loadHistory,
  loadWatchlist,
  removeFromHistory,
  usesDeviceLibrary,
  useSettings,
  useAdultPinGate,
  type LibraryEntry,
  type MediaKind,
  type NotificationPrefs,
  type AppSettings,
} from "../lib/library";
import { triggerHaptic } from "../lib/haptics";
import { authClient } from "../lib/auth-client";
import { PinGateSheet, type PinGateMode } from "../components/PinGateSheet";
import { useProfiles, type StreamProfile } from "../lib/profiles";

export const Route = createFileRoute("/profile")({
  head: () => ({
    meta: [
      { title: "Profile | STREAM+" },
      { name: "description", content: "Manage watch history, notifications, and app preferences." },
    ],
  }),
  component: ProfilePage,
});

type Tab = "library" | "settings";

type AuthState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "signed-in"; name?: string; email?: string };

function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>({ status: "loading" });
  const onDevice = usesDeviceLibrary();
  useEffect(() => {
    let active = true;
    if (onDevice) {
      setState({ status: "signed-out" });
      return;
    }
    void authClient.getSession().then((result) => {
      if (!active) return;
      if (result.data?.user) {
        setState({
          status: "signed-in",
          name: result.data.user.name ?? undefined,
          email: result.data.user.email ?? undefined,
        });
      } else {
        setState({ status: "signed-out" });
      }
    });
    return () => {
      active = false;
    };
  }, [onDevice]);
  return state;
}

/** Remembers the open section. Scoped to the profile tab bar, deliberately not
 *  `streamplus:settings` — that key belongs to the app preferences themselves. */
const TAB_STORAGE_KEY = "streamplus:profile:tab";

type PlatformPlan = {
  id: string;
  name: string;
  shortName: string;
  description: string;
  price: number;
  accent: string;
};

type PlatformCartItem = PlatformPlan & { months: number };

const platformPlans: PlatformPlan[] = [
  {
    id: "netflix",
    name: "Netflix",
    shortName: "N",
    description: "Movies, series, and originals",
    price: 15.99,
    accent: "bg-[#e50914]",
  },
  {
    id: "prime-video",
    name: "Amazon Prime Video",
    shortName: "P",
    description: "Prime Video entertainment",
    price: 8.99,
    accent: "bg-[#00a8e1]",
  },
  {
    id: "spotify",
    name: "Spotify",
    shortName: "S",
    description: "Music and podcasts",
    price: 11.99,
    accent: "bg-[#1db954]",
  },
  {
    id: "disney-plus",
    name: "Disney+",
    shortName: "D+",
    description: "Disney, Pixar, Marvel, and more",
    price: 13.99,
    accent: "bg-[#113ccf]",
  },
  {
    id: "apple-music",
    name: "Apple Music",
    shortName: "♪",
    description: "Over 100 million songs",
    price: 10.99,
    accent: "bg-[#fa233b]",
  },
  {
    id: "apple-tv",
    name: "Apple TV+",
    shortName: "tv",
    description: "Award-winning Apple Originals",
    price: 9.99,
    accent: "bg-[#353535]",
  },
];

const subscriptionLengths = [1, 3, 6, 12];

function ProfilePage() {
  const profiles = useProfiles();
  const profile = profiles.activeProfile;
  const [tab, setTab] = useState<Tab>(() => {
    if (typeof window === "undefined") return "settings";
    return window.localStorage.getItem(TAB_STORAGE_KEY) === "library" ? "library" : "settings";
  });

  useEffect(() => {
    window.localStorage.setItem(TAB_STORAGE_KEY, tab);
  }, [tab]);

  if (profiles.loading || !profile) {
    return <div className="flex min-h-screen items-center justify-center bg-[#090a0f] text-xs text-muted-foreground">Loading profile…</div>;
  }

  return (
    <div className="min-h-screen bg-[#090a0f] pb-28 text-foreground">
      <MobileHeader />

      <main className="px-4 pt-4 sm:px-6">
        <ProfileHeader profile={profile} />

        <nav
          aria-label="Profile sections"
          className="sticky top-0 z-20 -mx-4 mt-5 bg-[#090a0f]/85 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6"
        >
          <div className="grid grid-cols-2 gap-1 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-1">
            <TabButton
              active={tab === "library"}
              onClick={() => {
                triggerHaptic("selection");
                setTab("library");
              }}
              icon={<Bookmark className="size-3.5" />}
            >
              Library
            </TabButton>
            <TabButton
              active={tab === "settings"}
              onClick={() => {
                triggerHaptic("selection");
                setTab("settings");
              }}
              icon={<HistoryIcon className="size-3.5" />}
            >
              Settings
            </TabButton>
          </div>
        </nav>

        <div className="fade-up mt-4">
          {tab === "library" ? (
            <LibraryTab />
          ) : (
            <SettingsTab
              profile={profile}
              onProfileChange={(next) => profiles.updateProfile(profile.id, next)}
            />
          )}
        </div>
      </main>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition active:scale-[0.97] ${
        active
          ? "bg-primary text-white shadow-[0_4px_14px_-4px_rgba(229,9,20,0.6)]"
          : "text-muted-foreground hover:bg-white/[0.06] hover:text-white"
      }`}
    >
      {icon}
      {children}
    </button>
  );
}

/* -------------------------------- Hero -------------------------------------- */

function useLibraryCounts() {
  const [counts, setCounts] = useState({ watchlist: 0, history: 0 });

  useEffect(() => {
    const read = () => {
      void loadWatchlist().then((result) => {
        setCounts({
          watchlist: result.status === "ready" ? result.items.length : 0,
          history: 0,
        });
        void loadHistory().then((history) => setCounts((current) => ({ ...current, history: history.length })));
      });
    };
    read();
    window.addEventListener("streamplus:library-changed", read);
    return () => window.removeEventListener("streamplus:library-changed", read);
  }, []);

  return counts;
}

function ProfileHeader({ profile }: { profile: StreamProfile }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const onDevice = usesDeviceLibrary();
  const counts = useLibraryCounts();
  const gate = useAdultPinGate();
  const app = useSettings().app;

  const displayName = profile.name.trim() || (auth.status === "signed-in" ? auth.name : null);
  const initials =
    (displayName ?? "Guest")
      .split(" ")
      .map((word) => word[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase() || "G";

  async function handleSignOut() {
    triggerHaptic("light");
    if (onDevice) return;
    await authClient.signOut();
    void navigate({ to: "/" });
  }

  const subtitle =
    auth.status === "loading"
      ? "Checking your session…"
      : auth.status === "signed-in" && auth.email
        ? auth.email
        : onDevice
          ? "Saved on this device"
          : "Sign in to sync across devices";

  return (
    <section className="fade-up relative overflow-hidden rounded-3xl border border-white/[0.08] bg-gradient-to-br from-white/[0.07] via-white/[0.02] to-transparent p-5">
      {/* Accent wash, clipped by the card's own overflow-hidden. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-16 size-56 rounded-full bg-primary/20 blur-3xl"
      />

      <div className="relative flex items-start gap-4">
        <div className="relative shrink-0">
          <Avatar className="size-16 rounded-2xl ring-1 ring-white/15">
            {profile.image && <AvatarImage src={profile.image} alt={`${displayName ?? "User"} profile`} />}
            <AvatarFallback className="bg-gradient-to-br from-primary/25 to-primary/5 font-display text-2xl font-extrabold text-primary">
              {initials}
            </AvatarFallback>
          </Avatar>
          <span
            aria-hidden="true"
            className="absolute -right-1 -bottom-1 size-4 rounded-full border-[3px] border-[#0d0e14] bg-emerald-400"
          />
        </div>

        <div className="min-w-0 flex-1 pt-0.5">
          <p className="eyebrow">Your profile</p>
          <h1 className="font-display mt-1 truncate text-xl font-extrabold tracking-tight text-white sm:text-2xl">
            {displayName ?? "Guest profile"}
          </h1>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{subtitle}</p>
        </div>

        {auth.status === "signed-in" ? (
          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Sign out"
            className="flex size-10 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-muted-foreground transition hover:bg-white/[0.08] hover:text-white active:scale-95"
          >
            <LogOut className="size-4" />
          </button>
        ) : auth.status === "signed-out" && !onDevice ? (
          <Link
            to="/account"
            onClick={() => triggerHaptic("light")}
            aria-label="Sign in"
            className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary text-white shadow-[0_0_20px_rgba(229,9,20,0.25)] transition hover:bg-primary/90 active:scale-95"
          >
            <LogIn className="size-4" />
          </Link>
        ) : null}
      </div>

      <dl className="relative mt-5 grid grid-cols-3 gap-2">
        <StatTile label="Saved" value={counts.watchlist} />
        <StatTile label="History" value={counts.history} />
        <StatTile
          label="18+"
          value={app.matureContent && gate.hasPin ? "On" : "Off"}
          tone={app.matureContent && gate.hasPin ? "primary" : "muted"}
        />
      </dl>
    </section>
  );
}

function StatTile({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: number | string;
  tone?: "default" | "primary" | "muted";
}) {
  return (
    <div className="rounded-2xl border border-white/[0.06] bg-black/25 px-2 py-2.5 text-center">
      <dd
        className={`font-display text-lg font-extrabold leading-none ${
          tone === "primary" ? "text-primary" : tone === "muted" ? "text-white/40" : "text-white"
        }`}
      >
        {value}
      </dd>
      <dt className="mt-1.5 text-[9px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
        {label}
      </dt>
    </div>
  );
}

/* -------------------------------- Library ----------------------------------- */

function LibraryTab() {
  const [history, setHistory] = useState<LibraryEntry[]>([]);

  useEffect(() => {
    const read = () => void loadHistory().then(setHistory);
    read();
    window.addEventListener("streamplus:library-changed", read);
    return () => window.removeEventListener("streamplus:library-changed", read);
  }, []);

  function handleRemove(mediaId: string, mediaType: MediaKind) {
    triggerHaptic("light");
    void removeFromHistory(mediaId, mediaType);
  }

  function handleClear() {
    triggerHaptic("light");
    void clearHistory();
  }

  return (
    <section>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold text-white">Continue watching</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {history.length === 0
              ? "Nothing started yet"
              : `${history.length} title${history.length === 1 ? "" : "s"}`}
          </p>
        </div>
        {history.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-muted-foreground transition hover:border-destructive/30 hover:bg-destructive/10 hover:text-destructive active:scale-95"
          >
            <Trash2 className="size-3.5" />
            Clear
          </button>
        )}
      </div>

      {history.length === 0 ? (
        <EmptyPanel
          icon={<Clock className="size-7" />}
          title="No history yet"
          subtitle="Films and series you start watching show up here, ready to pick back up."
          cta="Browse the catalog"
          ctaTo="/"
          className="mt-4"
        />
      ) : (
        <ul className="mt-4 grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-4 md:grid-cols-6">
          {history.map((item) => (
            <li key={`${item.mediaType}-${item.mediaId}`} className="relative">
              <Link
                to="/title/$id/$type"
                params={{ id: item.mediaId, type: item.mediaType }}
                onClick={() => triggerHaptic("light")}
                className="group block"
              >
                <div className="poster-card relative aspect-[2/3] w-full bg-surface">
                  {item.posterPath ? (
                    <img
                      src={`https://image.tmdb.org/t/p/w300${item.posterPath}`}
                      alt=""
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center bg-white/5">
                      <Film className="size-4 text-muted-foreground" />
                    </div>
                  )}

                  <span className="absolute top-1.5 left-1.5 rounded-md bg-black/80 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-white">
                    {item.mediaType === "tv" ? "TV" : "Film"}
                  </span>

                  <span className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition group-hover:opacity-100">
                    <span className="flex size-9 items-center justify-center rounded-full bg-primary text-white">
                      <Play className="size-4 fill-current" />
                    </span>
                  </span>
                </div>
                <p className="mt-1.5 line-clamp-2 text-[11px] font-bold leading-snug text-white/85">
                  {item.title}
                </p>
              </Link>

              {/* Sibling of the link, never nested inside it: an interactive
                  control inside an anchor is invalid and swallows taps. */}
              <button
                type="button"
                onClick={() => handleRemove(item.mediaId, item.mediaType)}
                aria-label={`Remove ${item.title} from history`}
                className="absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-lg bg-black/75 text-white/80 opacity-0 transition hover:bg-destructive hover:text-white focus-visible:opacity-100 active:scale-90 group-hover:opacity-100 sm:opacity-0 [@media(hover:none)]:opacity-100"
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ------------------------------- Settings ----------------------------------- */

function ProfilesSection() {
  const profiles = useProfiles();

  return (
    <Section title="Profiles" subtitle={`${profiles.profiles.length}/5 profiles`}>
      <GroupCard>
        <div className="space-y-1 p-2">
          {profiles.profiles.map((profile) => {
            const active = profile.id === profiles.activeId;
            return (
              <button
                key={profile.id}
                type="button"
                onClick={() => {
                  triggerHaptic("selection");
                  profiles.setActiveProfile(profile.id);
                }}
                className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                  active ? "bg-primary/15 ring-1 ring-primary/40" : "hover:bg-white/[0.05]"
                }`}
              >
                <Avatar className="size-10 rounded-xl ring-1 ring-white/10">
                  {profile.image && <AvatarImage src={profile.image} alt="" />}
                  <AvatarFallback className="bg-white/[0.08] text-xs font-black text-white">
                    {(profile.name[0] || "P").toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-white">{profile.name}</span>
                  <span className="block text-[10px] text-muted-foreground">
                    {profile.isKids ? "Kids profile · family content only" : "Standard profile"}
                  </span>
                </span>
                {active && <Check className="size-4 shrink-0 text-primary" />}
              </button>
            );
          })}
        </div>
        <GroupSeparator />
        <div className="flex flex-wrap gap-2 px-4 py-3.5">
          <Link
            to="/profiles"
            className="rounded-xl bg-primary px-3 py-2 text-[11px] font-bold text-white transition hover:bg-primary/90"
          >
            Switch profile
          </Link>
          <button
            type="button"
            disabled={!profiles.canAddProfile}
            onClick={() => {
              triggerHaptic("light");
              profiles.addProfile(false);
            }}
            className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px] font-bold text-white transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Add profile {profiles.profiles.length}/5
          </button>
          <button
            type="button"
            disabled={!profiles.canAddProfile || profiles.hasKidsProfile}
            onClick={() => {
              triggerHaptic("light");
              profiles.addProfile(true);
            }}
            className="rounded-xl border border-amber-400/20 bg-amber-400/[0.08] px-3 py-2 text-[11px] font-bold text-amber-100 transition hover:bg-amber-400/[0.14] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Add Kids profile {profiles.hasKidsProfile ? "✓" : ""}
          </button>
        </div>
        <p className="px-4 pb-3 text-[10px] leading-relaxed text-muted-foreground">
          You can create up to five profiles total. Switching profiles changes the content shown throughout the app.
        </p>
      </GroupCard>
    </Section>
  );
}

function PlatformStore() {
  const [selectedPlatform, setSelectedPlatform] = useState(platformPlans[0].id);
  const [months, setMonths] = useState(1);
  const [cart, setCart] = useState<PlatformCartItem[]>([]);
  const [checkoutNotice, setCheckoutNotice] = useState(false);

  const selected = platformPlans.find((platform) => platform.id === selectedPlatform) ?? platformPlans[0];
  const total = cart.reduce((sum, item) => sum + item.price * item.months, 0);

  function addToCart() {
    triggerHaptic("medium");
    setCheckoutNotice(false);
    setCart((current) => {
      const existing = current.find((item) => item.id === selected.id);
      if (existing) {
        return current.map((item) =>
          item.id === selected.id ? { ...item, months: item.months + months } : item,
        );
      }
      return [...current, { ...selected, months }];
    });
  }

  function removeFromCart(id: string) {
    triggerHaptic("light");
    setCart((current) => current.filter((item) => item.id !== id));
  }

  return (
    <Section title="Platforms" subtitle="Subscriptions">
      <div className="rounded-3xl border border-white/[0.08] bg-gradient-to-br from-primary/[0.14] via-white/[0.04] to-white/[0.02] p-4 shadow-xl shadow-black/10">
        <div className="flex items-start gap-3">
          <IconTile tone="primary">
            <ShoppingCart className="size-4" />
          </IconTile>
          <div className="min-w-0">
            <p className="text-sm font-bold text-white">Choose your entertainment</p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              Select a service and subscription length. Checkout will be connected to Stripe later.
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {platformPlans.map((platform) => {
            const active = platform.id === selectedPlatform;
            return (
              <button
                key={platform.id}
                type="button"
                onClick={() => {
                  triggerHaptic("selection");
                  setSelectedPlatform(platform.id);
                  setCheckoutNotice(false);
                }}
                className={`rounded-2xl border p-3 text-left transition active:scale-[0.98] ${
                  active
                    ? "border-primary bg-primary/[0.12] ring-1 ring-primary/50"
                    : "border-white/[0.08] bg-black/10 hover:border-white/20 hover:bg-white/[0.05]"
                }`}
              >
                <span className={`flex size-9 items-center justify-center rounded-xl text-sm font-black text-white ${platform.accent}`}>
                  {platform.shortName}
                </span>
                <span className="mt-2 block truncate text-xs font-bold text-white">{platform.name}</span>
                <span className="mt-0.5 block truncate text-[10px] text-muted-foreground">
                  {platform.description}
                </span>
                {active && <Check className="mt-2 size-3.5 text-primary" />}
              </button>
            );
          })}
        </div>

        <div className="mt-4">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
            Subscription length
          </p>
          <div className="grid grid-cols-4 gap-1.5 rounded-2xl border border-white/[0.08] bg-black/10 p-1">
            {subscriptionLengths.map((length) => (
              <button
                key={length}
                type="button"
                onClick={() => {
                  triggerHaptic("selection");
                  setMonths(length);
                }}
                className={`rounded-xl px-2 py-2 text-xs font-bold transition ${
                  months === length ? "bg-white text-black" : "text-white/60 hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                {length} {length === 1 ? "month" : "months"}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-black/15 px-3.5 py-3">
          <div>
            <p className="text-xs font-bold text-white">{selected.name}</p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              ${selected.price.toFixed(2)} per month · {months} {months === 1 ? "month" : "months"}
            </p>
          </div>
          <button
            type="button"
            onClick={addToCart}
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2.5 text-xs font-black text-white shadow-lg shadow-primary/20 transition hover:bg-primary/90 active:scale-95"
          >
            <Plus className="size-3.5" /> Add to cart
          </button>
        </div>

        {cart.length > 0 && (
          <div className="mt-4 border-t border-white/[0.08] pt-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                Cart ({cart.length})
              </p>
              <p className="text-sm font-black text-white">${total.toFixed(2)}</p>
            </div>
            <div className="space-y-2">
              {cart.map((item) => (
                <div key={item.id} className="flex items-center gap-3 rounded-xl bg-white/[0.04] px-3 py-2.5">
                  <span className={`flex size-7 items-center justify-center rounded-lg text-[10px] font-black text-white ${item.accent}`}>
                    {item.shortName}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-white">{item.name}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {item.months} {item.months === 1 ? "month" : "months"}
                    </p>
                  </div>
                  <p className="text-xs font-bold text-white">${(item.price * item.months).toFixed(2)}</p>
                  <button
                    type="button"
                    onClick={() => removeFromCart(item.id)}
                    className="rounded-lg p-1.5 text-muted-foreground transition hover:bg-white/[0.08] hover:text-white"
                    aria-label={`Remove ${item.name} from cart`}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic("medium");
                setCheckoutNotice(true);
              }}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary/10 py-3 text-xs font-black text-white transition hover:bg-primary/20 active:scale-[0.98]"
            >
              <CreditCard className="size-4" /> Continue to checkout
            </button>
            {checkoutNotice && (
              <p className="mt-2 rounded-xl border border-amber-400/20 bg-amber-400/[0.07] px-3 py-2 text-center text-[10px] leading-relaxed text-amber-200">
                Stripe checkout will be available here in a future update. Your cart is saved for this session.
              </p>
            )}
          </div>
        )}
      </div>
    </Section>
  );
}

function SettingsTab({
  profile,
  onProfileChange,
}: {
  profile: StreamProfile;
  onProfileChange: (profile: Pick<StreamProfile, "name" | "image">) => void;
}) {
  const settings = useSettings();
  const app = settings.app;
  const navigate = useNavigate();
  const onDevice = usesDeviceLibrary();
  const gate = useAdultPinGate();
  const [pinSheetOpen, setPinSheetOpen] = useState(false);
  const [pinSheetMode, setPinSheetMode] = useState<PinGateMode>("create");
  /**
   * After the PinGateSheet succeeds we run this callback.
   * It carries the user's requested mature toggle state,
   * or else is just no-op (create/change/remove flows).
   */
  const [pendingMatureValue, setPendingMatureValue] = useState<boolean | null>(null);
  const [profileName, setProfileName] = useState(profile.name);
  const [profileImage, setProfileImage] = useState(profile.image);
  const [profileNotice, setProfileNotice] = useState("");

  useEffect(() => {
    setProfileName(profile.name);
    setProfileImage(profile.image);
    setProfileNotice("");
  }, [profile.id]);

  const update = <K extends keyof AppSettings>(k: K, v: AppSettings[K]) =>
    settings.setAppSetting(k, v);

  function openPinSheet(mode: PinGateMode, pendingMature?: boolean) {
    triggerHaptic("light");
    setPinSheetMode(mode);
    setPendingMatureValue(pendingMature ?? null);
    setPinSheetOpen(true);
  }

  function handlePinSuccess() {
    setPinSheetOpen(false);
    if (pendingMatureValue !== null) {
      // If no PIN was configured yet (user just created one to enable mature)
      // we still want mature to be enabled right now. We also just gave them
      // bypass by virtue of create/verify.
      settings.setAppSetting("matureContent", pendingMatureValue);
    }
    setPendingMatureValue(null);
  }

  function handleMatureToggle(next: boolean) {
    triggerHaptic("light");
    // Turning OFF never requires the PIN (parent override is always easy;
    // turning it on again re-gates).
    if (!next) {
      update("matureContent", false);
      return;
    }
    if (!gate.hasPin) {
      // First time: force-create a PIN before toggling on.
      openPinSheet("create", true);
      return;
    }
    if (gate.bypassed) {
      // Already unlocked this session: flip the switch immediately.
      update("matureContent", true);
      return;
    }
    openPinSheet("verify", true);
  }

  const matureOn = app.matureContent && gate.hasPin;

  return (
    <div className="space-y-6">
      <ProfilesSection />

      {!(profile.name.trim() && profile.image) && (
        <Section title="Profile" subtitle="Stored on this device">
        <GroupCard>
          <div className="flex items-center gap-3 px-4 py-4">
            <Avatar className="size-14 rounded-2xl ring-1 ring-white/15">
              {profileImage && <AvatarImage src={profileImage} alt="Profile preview" />}
              <AvatarFallback className="bg-gradient-to-br from-primary/25 to-primary/5 font-display text-xl font-extrabold text-primary">
                {(profileName.trim()[0] || "G").toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white">Personalize your profile</p>
              <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                Add a name and picture for this device.
              </p>
            </div>
            <label className="shrink-0 cursor-pointer rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-[11px] font-bold text-white transition hover:bg-white/10">
              {profileImage ? "Change photo" : "Add photo"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  if (file.size > 2 * 1024 * 1024) {
                    setProfileNotice("Choose an image smaller than 2 MB.");
                    event.target.value = "";
                    return;
                  }
                  const reader = new FileReader();
                  reader.onload = () => {
                    setProfileImage(String(reader.result));
                    setProfileNotice("");
                  };
                  reader.readAsDataURL(file);
                }}
              />
            </label>
          </div>
          <GroupSeparator />
          <div className="px-4 py-3.5">
            <label htmlFor="profile-name" className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
              Display name
            </label>
            <input
              id="profile-name"
              value={profileName}
              onChange={(event) => setProfileName(event.target.value)}
              maxLength={40}
              placeholder="Enter your name"
              className="mt-2 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-white outline-none placeholder:text-muted-foreground focus:border-primary/60 focus:ring-1 focus:ring-primary/40"
            />
            {profileImage && (
              <button
                type="button"
                onClick={() => setProfileImage("")}
                className="mt-2 text-[11px] font-semibold text-muted-foreground hover:text-white"
              >
                Remove profile picture
              </button>
            )}
            <div className="mt-3 flex items-center justify-between gap-3">
              <p className="text-[10px] text-muted-foreground">{profileNotice || "Your profile is saved on this device."}</p>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("light");
                  onProfileChange({ name: profileName.trim(), image: profileImage });
                  setProfileNotice("Profile saved.");
                }}
                className="shrink-0 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white transition hover:bg-primary/90 active:scale-95"
              >
                Save profile
              </button>
            </div>
          </div>
        </GroupCard>
        </Section>
      )}

      {/* 18+ access leads: it gates what the rest of the app can show. */}
      <Section title="Parental controls" subtitle="18+ section">
        <GroupCard>
          <button
            type="button"
            onClick={() => openPinSheet(gate.hasPin ? "change" : "create")}
            className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-white/[0.04]"
          >
            <IconTile tone={gate.hasPin ? "primary" : "muted"}>
              <KeyRound className="size-4" />
            </IconTile>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white">
                {gate.hasPin ? "Change access PIN" : "Create access PIN"}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                {gate.hasPin
                  ? "Update the 4–8 digit code that unlocks mature content"
                  : "Require a code before the 18+ section opens"}
              </p>
            </div>
            <StatusPill on={gate.hasPin} />
          </button>

          {gate.hasPin && (
            <>
              <GroupSeparator />
              <button
                type="button"
                onClick={() => {
                  if (gate.bypassed) {
                    triggerHaptic("light");
                    gate.lock();
                    return;
                  }
                  openPinSheet("verify");
                }}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-white/[0.04]"
              >
                <IconTile tone={gate.bypassed ? "emerald" : "muted"}>
                  {gate.bypassed ? <Unlock className="size-4" /> : <Lock className="size-4" />}
                </IconTile>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white">
                    {gate.bypassed ? "Lock this session" : "Unlock now"}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                    {gate.bypassed
                      ? "Re-lock the 18+ section immediately"
                      : "Unlocks the 18+ section for 15 minutes"}
                  </p>
                </div>
                {gate.bypassed && (
                  <span className="shrink-0 rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-400">
                    15m
                  </span>
                )}
              </button>
              <GroupSeparator />
              <button
                type="button"
                onClick={() => openPinSheet("remove")}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-destructive/[0.07]"
              >
                <IconTile tone="muted">
                  <Shield className="size-4" />
                </IconTile>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-destructive">Remove PIN protection</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                    Needs your current PIN to confirm
                  </p>
                </div>
              </button>
            </>
          )}
        </GroupCard>

        <GroupCard className="mt-2.5">
          <ToggleRow
            tone={matureOn ? "rose" : "muted"}
            label="Show mature content"
            description={
              gate.hasPin
                ? "Reveal flagged titles in the catalog"
                : "You'll create an access PIN before this can turn on"
            }
            checked={matureOn}
            onChange={handleMatureToggle}
            icon={matureOn ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
          />
        </GroupCard>

        {matureOn && (
          <p className="mt-2.5 flex items-start gap-2 rounded-2xl border border-primary/20 bg-primary/[0.06] px-3.5 py-2.5">
            <TriangleAlert className="mt-px size-3.5 shrink-0 text-primary" />
            <span className="text-[11px] leading-snug text-muted-foreground">
              The 18+ catalog is visible. Your PIN is still required to open it.
            </span>
          </p>
        )}
      </Section>

      <Section title="Playback">
        <GroupCard>
          <ToggleRow
            tone="pink"
            label="Auto-play next episode"
            description="Start the next episode automatically"
            checked={app.autoPlay}
            onChange={(v) => update("autoPlay", v)}
            icon={<Play className="size-4" />}
          />
          <GroupSeparator />
          <ToggleRow
            tone="teal"
            label="HD streaming"
            description="Prefer 1080p when bandwidth allows"
            checked={app.hdQuality}
            onChange={(v) => update("hdQuality", v)}
            icon={<MonitorSpeaker className="size-4" />}
          />
          <GroupSeparator />
          <ToggleRow
            tone="sky"
            label="Wi-Fi only downloads"
            description="Keep downloads off mobile data"
            checked={app.wifiOnlyDownloads}
            onChange={(v) => update("wifiOnlyDownloads", v)}
            icon={<Wifi className="size-4" />}
          />
          <GroupSeparator />
          <ToggleRow
            tone="amber"
            label="Subtitles by default"
            description={app.subtitlesOn ? "On for every title" : "Off unless you enable them"}
            checked={app.subtitlesOn}
            onChange={(v) => update("subtitlesOn", v)}
            icon={<Captions className="size-4" />}
          />
        </GroupCard>
      </Section>

      <Section title="Appearance">
        <GroupCard>
          <ToggleRow
            tone="indigo"
            label="Dark mode"
            description={app.darkMode ? "Cinematic dark palette" : "Switch to the light palette"}
            checked={app.darkMode}
            onChange={(v) => update("darkMode", v)}
            icon={app.darkMode ? <Moon className="size-4" /> : <Sun className="size-4" />}
          />
        </GroupCard>
      </Section>

      <Section title="Alerts" subtitle="Stored on this device">
        <GroupCard>
          <ToggleRow
            tone="amber"
            label="New releases"
            description="Notify me about new films and episodes"
            checked={settings.notifications.newReleases}
            onChange={(v) => settings.setNotification("newReleases", v)}
          />
          <GroupSeparator />
          <ToggleRow
            tone="emerald"
            label="Watchlist updates"
            description="Changes to titles on my list"
            checked={settings.notifications.watchlistUpdates}
            onChange={(v) => settings.setNotification("watchlistUpdates", v)}
          />
          <GroupSeparator />
          <ToggleRow
            tone="sky"
            label="Recommendations"
            description="Weekly picks picked for you"
            checked={settings.notifications.recommendations}
            onChange={(v) => settings.setNotification("recommendations", v)}
          />
          <GroupSeparator />
          <ToggleRow
            tone="violet"
            label="Offers and promos"
            description="Trials, bundles and partner perks"
            checked={settings.notifications.promotional}
            onChange={(v) => settings.setNotification("promotional", v)}
          />
          <GroupSeparator />
          <ToggleRow
            tone="rose"
            label="Email digests"
            description="Newsletters and summaries"
            checked={settings.notifications.marketingEmails}
            onChange={(v) => settings.setNotification("marketingEmails", v)}
          />
        </GroupCard>

        <p className="mt-2.5 px-1 text-[10px] leading-relaxed text-muted-foreground">
          Your choices are saved on this device only. Delivery isn't wired up yet, so nothing is
          sent from these switches today.
        </p>
      </Section>

      <Section title="Account">
        <GroupCard>
          <RowLink
            to="/platforms"
            icon={<ShoppingCart className="size-4" />}
            tone="primary"
            label="Platforms"
            description="Browse subscription services"
          />
          <GroupSeparator />
          <RowLink
            to="/account"
            icon={<UserIcon className="size-4" />}
            tone="primary"
            label={onDevice ? "Sign in and sync" : "Account and billing"}
            description={onDevice ? "Carry your library across devices" : "Subscription and email"}
          />
          <GroupSeparator />
          <InfoRow icon={<Bookmark className="size-4" />} label="My list" value="This device" />
          <GroupSeparator />
          <InfoRow
            icon={<Shield className="size-4" />}
            label="Privacy"
            value="Protected"
            tone="emerald"
          />
          <GroupSeparator />
          <InfoRow icon={<Info className="size-4" />} label="Version" value="1.0.0" />
        </GroupCard>
      </Section>

      <p className="pb-2 text-center text-[10px] text-muted-foreground">
        © {new Date().getFullYear()} STREAM+
      </p>

      <PinGateSheet
        open={pinSheetOpen}
        mode={pinSheetMode}
        onOpenChange={setPinSheetOpen}
        onSuccess={handlePinSuccess}
      />
    </div>
  );
}

/* --------------------------- Shared primitives ------------------------------ */

function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
          {title}
        </h3>
        {subtitle && <p className="shrink-0 text-[10px] text-muted-foreground">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

function GroupCard({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02] ${className}`}
    >
      {children}
    </div>
  );
}

const toneMap: Record<string, string> = {
  amber: "bg-amber-400/15 text-amber-400",
  emerald: "bg-emerald-400/15 text-emerald-400",
  rose: "bg-rose-400/15 text-rose-400",
  sky: "bg-sky-400/15 text-sky-400",
  violet: "bg-violet-400/15 text-violet-400",
  indigo: "bg-indigo-400/15 text-indigo-400",
  pink: "bg-pink-400/15 text-pink-400",
  teal: "bg-teal-400/15 text-teal-400",
  primary: "bg-primary/15 text-primary",
  muted: "bg-white/[0.06] text-muted-foreground",
};

type Tone = keyof typeof toneMap;

function IconTile({ tone = "primary", children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <div
      className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${toneMap[tone] ?? toneMap["primary"]}`}
    >
      {children}
    </div>
  );
}

function StatusPill({ on }: { on: boolean }) {
  return (
    <span
      className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${
        on ? "bg-primary/15 text-primary" : "bg-white/[0.06] text-muted-foreground"
      }`}
    >
      {on ? <Lock className="size-3" /> : <Unlock className="size-3" />}
      {on ? "On" : "Off"}
    </span>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
  icon,
  tone = "primary",
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  icon?: React.ReactNode;
  tone?: Tone;
}) {
  const id = `tr-${label
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()}`;
  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <IconTile tone={tone}>{icon ?? <Bell className="size-4" />}</IconTile>
      <div className="min-w-0 flex-1">
        <Label htmlFor={id} className="cursor-pointer text-sm font-semibold text-white">
          {label}
        </Label>
        {description && (
          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{description}</p>
        )}
      </div>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={(v) => {
          triggerHaptic("selection");
          onChange(v);
        }}
      />
    </div>
  );
}

function RowLink({
  to,
  label,
  description,
  icon,
  tone = "primary",
}: {
  to: string;
  label: string;
  description?: string;
  icon: React.ReactNode;
  tone?: Tone;
}) {
  return (
    <Link
      to={to}
      onClick={() => triggerHaptic("light")}
      className="flex items-center gap-3 px-4 py-3.5 transition hover:bg-white/[0.04]"
    >
      <IconTile tone={tone}>{icon}</IconTile>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-white">{label}</p>
        {description && <p className="mt-0.5 text-[11px] text-muted-foreground">{description}</p>}
      </div>
    </Link>
  );
}

function InfoRow({
  label,
  value,
  icon,
  tone = "primary",
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  tone?: Tone;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <IconTile tone={tone}>{icon}</IconTile>
      <p className="min-w-0 flex-1 text-sm font-semibold text-white">{label}</p>
      <span className="shrink-0 text-xs font-medium text-muted-foreground">{value}</span>
    </div>
  );
}

function GroupSeparator() {
  return <Separator className="bg-white/[0.06]" />;
}

function EmptyPanel({
  icon,
  title,
  subtitle,
  cta,
  ctaTo,
  className = "",
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  cta: string;
  ctaTo: string;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.02] px-6 py-12 text-center ${className}`}
    >
      <div className="flex size-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-muted-foreground">
        {icon}
      </div>
      <h3 className="font-display mt-3 text-sm font-bold text-white">{title}</h3>
      <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">{subtitle}</p>
      <Link
        to={ctaTo}
        onClick={() => triggerHaptic("light")}
        className="mt-4 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-primary/25 transition active:scale-95"
      >
        {cta}
      </Link>
    </div>
  );
}
