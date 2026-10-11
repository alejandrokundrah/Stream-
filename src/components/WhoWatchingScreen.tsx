import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { avatarOptions, MAX_PROFILES, useProfiles } from "../lib/profiles";
import { getProfileSettings } from "../lib/settings";
import {
  getAdultPinLockRemaining,
  hasAdultPinSync,
  setAdultPin,
  verifyAdultPin,
} from "../lib/library";

const avatarColors: Record<string, string> = {
  "avatar-blue": "from-sky-400 to-blue-700",
  "avatar-purple": "from-violet-400 to-purple-700",
  "avatar-coral": "from-orange-300 to-rose-600",
  "avatar-green": "from-emerald-300 to-green-700",
  "avatar-gold": "from-yellow-200 to-amber-600",
  "avatar-kids": "from-pink-300 to-fuchsia-700",
};

function AvatarTile({
  avatar,
  name,
  selected = false,
  onClick,
}: {
  avatar: string;
  name?: string;
  selected?: boolean;
  onClick?: () => void;
}) {
  const displayInitial = name?.trim()
    ? name.trim().slice(0, 1).toUpperCase()
    : avatar === "avatar-kids"
      ? "★"
      : "✦";

  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex size-20 items-center justify-center rounded-2xl bg-gradient-to-br ${avatarColors[avatar] ?? avatarColors["avatar-blue"]} shadow-lg transition active:scale-95 ${selected ? "ring-2 ring-foreground ring-offset-2 ring-offset-background" : "hover:scale-105"}`}
    >
      <span className="font-display text-2xl font-black text-foreground/90">{displayInitial}</span>
      {selected && (
        <span className="absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full bg-primary text-white">
          <Check className="size-3" />
        </span>
      )}
    </button>
  );
}

export function WhoWatchingScreen() {
  const navigate = useNavigate();
  const profiles = useProfiles();
  const [showForm, setShowForm] = useState(profiles.profiles.length === 0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState(avatarOptions[0] ?? "avatar-blue");
  const [isKids, setIsKids] = useState(false);
  const [error, setError] = useState("");
  const [manageProfiles, setManageProfiles] = useState(false);
  const [pendingProfileId, setPendingProfileId] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [pinConfirmation, setPinConfirmation] = useState("");

  const submit = async () => {
    const saved = editingId
      ? await profiles.updateProfile(editingId, { name, image: avatar, isKids })
      : await profiles.createProfile({ name, image: avatar, isKids });
    if (!saved) {
      setError(
        !name.trim()
          ? "Enter a name"
          : profiles.profiles.length === 0 && isKids
            ? "Create a normal profile first. You can add a Kids profile afterward."
            : "That name is already in use, or the profile limit was reached",
      );
      return;
    }
    setName("");
    setError("");
    setShowForm(false);
    setEditingId(null);
    if (!editingId && profiles.profiles.length > 0) void navigate({ to: "/" });
  };

  const choose = async (id: string) => {
    const targetSettings = await getProfileSettings(id);
    if (
      (profiles.activeProfile?.isKids && targetSettings.requirePinToSwitch) ||
      targetSettings.profileLocked
    ) {
      setPendingProfileId(id);
      setPin("");
      setPinConfirmation("");
      setError("");
      return;
    }
    const switched = await profiles.setActiveProfile(id);
    if (!switched) {
      setError("That PIN was incorrect or this profile is temporarily locked.");
      return;
    }
    void navigate({ to: "/" });
  };

  const submitPin = async () => {
    if (!/^\d{4}$/.test(pin)) return setError("Enter exactly 4 digits.");
    if (!hasAdultPinSync() && pin !== pinConfirmation) return setError("PINs do not match.");
    if (getAdultPinLockRemaining() > 0)
      return setError("Too many attempts. Try again in 30 seconds.");
    const valid = hasAdultPinSync() ? await verifyAdultPin(pin) : (await setAdultPin(pin)).ok;
    if (!valid) return setError("That PIN was incorrect.");
    const switched = await profiles.setActiveProfile(pendingProfileId!, { skipPin: true });
    if (!switched) return setError("The profile could not be opened. Please try again.");
    setPendingProfileId(null);
    setPinConfirmation("");
    void navigate({ to: "/" });
  };

  const remove = async (id: string) => {
    if (profiles.profiles.length <= 1) return;
    if (!window.confirm("Delete this profile? Its watch history and My List will be erased."))
      return;
    await profiles.deleteProfile(id);
  };

  const beginEdit = (id: string) => {
    const profile = profiles.profiles.find((item) => item.id === id);
    if (!profile) return;
    setEditingId(id);
    setName(profile.name);
    setAvatar(profile.image);
    setIsKids(profile.isKids);
    setError("");
    setShowForm(true);
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-5 py-12 text-foreground">
      {/* Ambient background glow */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 size-[650px] rounded-full bg-primary/15 blur-[160px]" />
      <div className="pointer-events-none absolute -bottom-40 right-1/4 size-[500px] rounded-full bg-cyan-500/10 blur-[150px]" />

      <section className="relative z-10 w-full max-w-2xl">
        <p className="text-center text-xs font-black uppercase tracking-[0.35em] text-primary drop-shadow-[0_0_12px_rgba(229,9,20,0.5)]">
          STREAM+
        </p>
        <h1 className="font-display mt-4 text-center text-3xl font-black tracking-tight sm:text-4xl">
          Who&apos;s watching?
        </h1>
        <p className="mt-2 text-center text-sm text-foreground/60">
          Choose a profile to keep everyone&apos;s library separate.
        </p>
        {profiles.profiles.length > 0 && (
          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={() => setManageProfiles((value) => !value)}
              className="min-h-11 rounded-xl border border-foreground/10 px-4 text-xs font-bold text-foreground hover:bg-foreground/[0.06]"
            >
              {manageProfiles ? "Done" : "Manage profiles"}
            </button>
          </div>
        )}

        {profiles.profiles.length > 0 && (
          <div className="mt-9 grid grid-cols-2 justify-items-center gap-x-5 gap-y-7 sm:grid-cols-3 md:grid-cols-5">
            {profiles.profiles.map((profile) => (
              <div key={profile.id} className="group relative flex flex-col items-center gap-2">
                <AvatarTile
                  avatar={profile.image}
                  name={profile.name}
                  onClick={() => (manageProfiles ? beginEdit(profile.id) : void choose(profile.id))}
                />
                <span className="max-w-24 truncate text-sm font-semibold">{profile.name}</span>
                {profile.isKids && (
                  <span className="-mt-1 text-[10px] font-bold uppercase tracking-wider text-pink-300">
                    Kids
                  </span>
                )}
                <div
                  className={`${manageProfiles ? "flex" : "hidden group-hover:flex"} absolute -top-2 -right-3 gap-1`}
                >
                  <button
                    type="button"
                    onClick={() => beginEdit(profile.id)}
                    aria-label={`Edit ${profile.name}`}
                    className="flex size-6 items-center justify-center rounded-full bg-foreground/10 text-foreground"
                  >
                    <Pencil className="size-3" />
                  </button>
                  {profiles.profiles.length > 1 && (
                    <button
                      type="button"
                      onClick={() => void remove(profile.id)}
                      aria-label={`Delete ${profile.name}`}
                      className="flex size-6 items-center justify-center rounded-full bg-red-500/80 text-white"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  )}
                </div>
              </div>
            ))}
            {profiles.canAddProfile && (
              <button
                type="button"
                onClick={() => setShowForm(true)}
                className="flex flex-col items-center gap-2 text-muted-foreground transition hover:text-foreground"
              >
                <span className="flex size-20 items-center justify-center rounded-2xl border border-dashed border-foreground/20 bg-foreground/[0.03]">
                  <Plus className="size-7" />
                </span>
                <span className="text-sm font-semibold">Add Profile</span>
              </button>
            )}
          </div>
        )}
        {error && !showForm && (
          <p role="alert" className="mt-5 text-center text-xs text-red-300">
            {error}
          </p>
        )}

        {showForm && (profiles.canAddProfile || editingId !== null) && (
          <div className="mx-auto mt-10 max-w-md rounded-3xl border border-foreground/10 bg-foreground/[0.04] p-5">
            <h2 className="font-display text-lg font-bold">
              {editingId ? "Edit profile" : "Create a profile"}
            </h2>
            <label className="mt-4 block text-xs font-semibold text-muted-foreground">Name</label>
            <input
              value={name}
              onChange={(event) => setName(event.target.value.slice(0, 20))}
              maxLength={20}
              autoFocus
              placeholder="e.g. Alejandro"
              className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-white outline-none focus:border-primary"
            />
            <div className="mt-4 flex items-center justify-between">
              <label className="text-xs font-semibold text-muted-foreground">Kids profile</label>
              <button
                type="button"
                role="switch"
                aria-checked={isKids}
                disabled={profiles.profiles.length === 0 && editingId === null}
                onClick={() => setIsKids((value) => !value)}
                className={`rounded-full px-3 py-1 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40 ${isKids ? "bg-pink-500 text-white" : "bg-foreground/10 text-muted-foreground"}`}
              >
                {isKids ? "On" : "Off"}
              </button>
            </div>
            <label className="mt-4 block text-xs font-semibold text-muted-foreground">
              Choose an avatar
            </label>
            <div className="mt-3 flex flex-wrap gap-3">
              {avatarOptions.map((option) => (
                <AvatarTile
                  key={option}
                  avatar={option}
                  name={name}
                  selected={avatar === option}
                  onClick={() => setAvatar(option)}
                />
              ))}
            </div>
            {error && <p className="mt-3 text-xs text-red-300">{error}</p>}
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => void submit()}
                className="flex-1 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white"
              >
                {editingId ? "Save changes" : "Create profile"}
              </button>
              {profiles.profiles.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    setEditingId(null);
                  }}
                  className="rounded-xl border border-foreground/10 px-4 py-2.5 text-sm font-semibold text-muted-foreground"
                >
                  Cancel
                </button>
              )}
            </div>
            <p className="mt-3 text-center text-[10px] text-muted-foreground">
              {profiles.profiles.length}/{MAX_PROFILES} profiles used
            </p>
          </div>
        )}
        {pendingProfileId && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center">
            <div
              role="dialog"
              aria-modal="true"
              className="w-full max-w-sm rounded-3xl border border-foreground/10 bg-surface p-5 shadow-2xl"
            >
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">
                Parental controls
              </p>
              <h2 className="font-display mt-2 text-xl font-extrabold text-foreground">
                {hasAdultPinSync() ? "Enter your parental PIN" : "Create a parental PIN"}
              </h2>
              <p className="mt-2 text-xs text-muted-foreground">
                {hasAdultPinSync()
                  ? "Enter the 4-digit PIN you created in Parental Controls."
                  : "You have not created a PIN yet. Choose a 4-digit PIN now; it will be stored only as a hash on this device."}
              </p>
              <input
                autoFocus
                inputMode="numeric"
                type="password"
                maxLength={4}
                value={pin}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
                className="mt-5 h-14 w-full rounded-2xl border border-white/10 bg-black/20 text-center text-2xl tracking-[0.5em] text-white outline-none focus:border-primary"
                placeholder="••••"
              />
              {!hasAdultPinSync() && (
                <input
                  inputMode="numeric"
                  type="password"
                  maxLength={4}
                  value={pinConfirmation}
                  onChange={(event) => setPinConfirmation(event.target.value.replace(/\D/g, ""))}
                  className="mt-3 h-12 w-full rounded-2xl border border-white/10 bg-black/20 text-center text-sm tracking-[0.35em] text-white outline-none focus:border-primary"
                  placeholder="Repeat PIN"
                />
              )}
              {error && (
                <p role="alert" className="mt-3 text-xs text-red-300">
                  {error}
                </p>
              )}
              <div className="mt-5 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPendingProfileId(null);
                    setPin("");
                    setPinConfirmation("");
                    setError("");
                  }}
                  className="min-h-12 flex-1 rounded-xl border border-foreground/10 text-sm font-bold text-muted-foreground"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void submitPin()}
                  className="min-h-12 flex-1 rounded-xl bg-primary text-sm font-bold text-white"
                >
                  Continue
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
