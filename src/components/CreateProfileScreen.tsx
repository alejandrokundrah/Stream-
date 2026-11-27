import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Camera, Check, Pencil, UserRound, X } from "lucide-react";
import { ProfileAvatar } from "./ProfileAvatar";
import { ProfilePinSheet } from "./ProfilePinSheet";
import { fileToAvatarDataUrl, isGifFile, uploadGifAvatar } from "../lib/avatar-image";
import { confirmAction } from "../lib/confirm";
import { triggerHaptic } from "../lib/haptics";
import { hasProfilePin, removeProfilePin, setProfilePin } from "../lib/profile-pin";
import {
  avatarOptions,
  MAX_NAME_LENGTH,
  MAX_PROFILES,
  useProfiles,
} from "../lib/profiles-supabase";
import { updateProfileSettings, useProfileSettings } from "../lib/settings-supabase";
import { useTranslation } from "../lib/i18n";
import { useCinemaSkinAnywhere as useCinemaSkin } from "../lib/skin";

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  const cinema = useCinemaSkin();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => {
        triggerHaptic("selection");
        onChange(!checked);
      }}
      className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${
        checked ? (cinema ? "bg-white" : "bg-primary") : cinema ? "bg-white/20" : "bg-foreground/20"
      }`}
    >
      <span
        className={`absolute top-1 size-6 rounded-full shadow transition-all ${
          cinema && checked ? "bg-black" : "bg-white"
        } ${checked ? "left-7" : "left-1"}`}
      />
    </button>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  const cinema = useCinemaSkin();
  return (
    <div
      className={`flex items-start gap-4 desk:items-center desk:rounded-2xl desk:bg-foreground/[0.06] desk:p-5 ${
        cinema ? "rounded-[28px] bg-[#121212] p-5" : ""
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="font-display text-xl font-semibold leading-tight desk:text-lg">{title}</p>
        <p className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground desk:mt-1 desk:text-sm">
          {description}
        </p>
      </div>
      <Toggle checked={checked} onChange={onChange} label={title} />
    </div>
  );
}

function AvatarPicker({
  name,
  current,
  onPick,
  onClose,
}: {
  name: string;
  current: string | null;
  onPick: (image: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const sample = name.trim() || "A";
  const customPhoto = current?.startsWith("data:") || current?.startsWith("http") ? current : null;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    setWorking(true);
    try {
      onPick(isGifFile(file) ? await uploadGifAvatar(file) : await fileToAvatarDataUrl(file));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("That photo could not be used."));
    } finally {
      setWorking(false);
    }
  };

  const tile = (image: string, label: string) => (
    <button
      key={image.slice(0, 40)}
      type="button"
      aria-label={label}
      aria-pressed={current === image}
      onClick={() => onPick(image)}
      className={`relative rounded-full p-[3px] outline-none transition active:scale-90 focus-visible:ring-2 focus-visible:ring-primary ${
        current === image ? (cinema ? "ring-2 ring-white" : "ring-2 ring-primary") : ""
      }`}
    >
      <ProfileAvatar
        profile={{ name: sample, image, isKids: false }}
        className="size-16 rounded-full desk:size-20"
      />
      {current === image && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 flex size-5 items-center justify-center rounded-full ${cinema ? "bg-white text-black" : "bg-primary text-primary-foreground"} ring-2 ring-surface`}
        >
          <Check className="size-3" strokeWidth={3} />
        </span>
      )}
    </button>
  );

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("Choose an avatar")}
        onClick={(event) => event.stopPropagation()}
        className={`w-full max-w-md rounded-t-3xl ${cinema ? "force-dark border-0 bg-[#121212]" : "border border-border bg-surface"} p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-foreground shadow-2xl sm:rounded-3xl desk:max-w-2xl desk:p-8`}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-extrabold">{t("Choose an avatar")}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Close")}
            className={`flex items-center justify-center rounded-full transition active:scale-90 ${
              cinema
                ? "size-11 bg-white/[0.12] text-white"
                : "size-10 bg-foreground/[0.06] text-foreground/70"
            }`}
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-4 justify-items-center gap-3 desk:grid-cols-6 desk:gap-5">
          <button
            type="button"
            disabled={working}
            onClick={() => fileInput.current?.click()}
            aria-label={t("Upload a photo or GIF")}
            className="flex size-[4.5rem] flex-col items-center justify-center gap-1 rounded-full border-2 border-dashed border-foreground/30 text-foreground/70 transition active:scale-90 disabled:opacity-50"
          >
            <Camera className="size-6" strokeWidth={1.7} />
            <span className="text-[10px] font-semibold">{working ? "…" : t("Photo / GIF")}</span>
          </button>
          {customPhoto && tile(customPhoto, t("Your photo"))}
          {avatarOptions.map((option) =>
            tile(option, t("Avatar {number}", { number: option.replace("avatar-", "") })),
          )}
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            void onFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        {error && (
          <p role="alert" className="mt-4 text-xs font-semibold text-destructive">
            {error}
          </p>
        )}
        <p className="mt-4 text-xs text-muted-foreground">
          {t("Photos are resized to fit. GIFs keep their animation (up to 3 MB).")}
        </p>
      </div>
    </div>
  );
}

export function CreateProfileScreen({ editId }: { editId?: string | undefined }) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  const navigate = useNavigate();
  const { profiles, loading, canAddProfile, createProfile, updateProfile, deleteProfile } =
    useProfiles();
  const editing = editId ? profiles.find((profile) => profile.id === editId) : undefined;
  const editSettings = useProfileSettings(editId);

  const [name, setName] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [isKids, setIsKids] = useState(false);
  const [groupWatch, setGroupWatch] = useState(true);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editAccess, setEditAccess] = useState<"loading" | "required" | "allowed" | "error">(
    editId ? "loading" : "allowed",
  );
  const [pinSheet, setPinSheet] = useState<null | "save" | "toggle" | "verify-change" | "change">(
    null,
  );
  /** A new PIN chosen while editing; it is only saved with "Save changes". */
  const [pendingPin, setPendingPin] = useState<string | null>(null);
  const [hasOwnPin, setHasOwnPin] = useState(false);
  const nameField = useRef<HTMLInputElement>(null);
  const filled = useRef(false);

  useEffect(() => {
    let active = true;
    setHasOwnPin(false);
    if (!editId) {
      setEditAccess("allowed");
      return;
    }
    setEditAccess("loading");
    void hasProfilePin(editId)
      .then((value) => {
        if (!active) return;
        setHasOwnPin(value);
        setEditAccess(value ? "required" : "allowed");
      })
      .catch((error: unknown) => {
        console.error("Could not load profile PIN state:", error);
        if (active) {
          setEditAccess("error");
          setError(t("Could not verify this profile's PIN. Please try again."));
        }
      });
    return () => {
      active = false;
    };
  }, [editId]);

  // Editing: fill the form once the profile and its lock setting have loaded.
  useEffect(() => {
    if (!editId || filled.current || loading || !editing || !editSettings.settings) return;
    filled.current = true;
    setName(editing.name);
    setImage(editing.image);
    setIsKids(editing.isKids);
    setGroupWatch(editing.groupWatch);
    setLocked(editSettings.settings.profile_locked);
  }, [editId, editing, editSettings.settings, loading]);

  // The profile being edited was deleted (or the link is old): go back to the list.
  useEffect(() => {
    if (editId && !loading && !editing) void navigate({ to: "/profiles" });
  }, [editId, editing, loading, navigate]);

  const goBack = () => {
    triggerHaptic("light");
    if (window.history.length > 1) window.history.back();
    else void navigate({ to: "/profiles" });
  };

  const save = async (lock: boolean, newPin: string | null = pendingPin) => {
    if (busy) return;
    setError("");
    const trimmed = name.trim();
    if (!trimmed) {
      setError(t("Enter a profile name."));
      nameField.current?.focus();
      return;
    }
    if (lock && !newPin && editing) {
      try {
        if (!(await hasProfilePin(editing.id))) {
          setPinSheet("save");
          return;
        }
      } catch (error) {
        console.error("Could not check profile PIN state:", error);
        setError(t("Could not check this profile's PIN. Please try again."));
        return;
      }
    } else if (lock && !newPin && !editing) {
      setPinSheet("save");
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        const result = await updateProfile(editing.id, {
          name: trimmed,
          image: image ?? editing.image,
          isKids,
          groupWatch,
        });
        if (!result.ok) return setError(result.error);
        if (lock && newPin) {
          const pinResult = await setProfilePin(editing.id, newPin);
          if (!pinResult.ok) return setError(pinResult.error);
        } else if (!lock) {
          await removeProfilePin(editing.id);
        }
        await updateProfileSettings(editing.id, { profile_locked: lock });
        void navigate({ to: "/profiles", search: { selected: editing.id } });
        return;
      }
      const result = await createProfile({
        name: trimmed,
        image: image ?? "avatar-default",
        isKids,
        groupWatch,
      });
      if (!result.ok) return setError(result.error);
      if (lock && newPin) {
        const pinResult = await setProfilePin(result.profile.id, newPin);
        if (!pinResult.ok) return setError(pinResult.error);
        await updateProfileSettings(result.profile.id, { profile_locked: true });
      }
      triggerHaptic("medium");
      void navigate({ to: "/profiles", search: { selected: result.profile.id } });
    } catch (error) {
      console.error("Could not save profile:", error);
      setError(t("Could not save the profile. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!editing || busy) return;
    if (
      !(await confirmAction({
        title: t(
          "Delete {name}? This removes only this profile and its watch history and My List. Other profiles are unaffected.",
          { name: editing.name },
        ),
        confirmLabel: t("Delete profile"),
        destructive: true,
      }))
    )
      return;
    setBusy(true);
    const result = await deleteProfile(editing.id);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    void navigate({ to: "/profiles" });
  };

  const toggleLock = (next: boolean) => {
    if (next && !hasOwnPin && !pendingPin) {
      setPinSheet("toggle");
      return;
    }
    if (!next) setPendingPin(null);
    setLocked(next);
  };

  const changePin = () => {
    triggerHaptic("light");
    setPinSheet(hasOwnPin ? "verify-change" : "change");
  };

  const atLimit = !editId && !loading && !canAddProfile;

  if (editId && editAccess !== "allowed") {
    return (
      <main
        className={`grid min-h-[100dvh] place-items-center px-6 text-center text-foreground ${
          cinema ? "force-dark bg-black" : "app-canvas"
        }`}
      >
        <div className="w-full max-w-sm">
          <h1 className="font-display text-2xl font-bold">
            {editAccess === "loading"
              ? t("Checking profile")
              : editAccess === "error"
                ? t("Profile unavailable")
                : t("Profile locked")}
          </h1>
          <p className="mt-3 text-sm text-muted-foreground">
            {editAccess === "loading"
              ? t("Checking this profile's PIN…")
              : editAccess === "error"
                ? error
                : editing
                  ? t("Enter {name}'s PIN to view or edit it.", { name: editing.name })
                  : t("Enter this profile's PIN to view or edit it.")}
          </p>
          {editAccess === "error" && (
            <button
              type="button"
              onClick={() => void navigate({ to: "/profiles" })}
              className={`mt-6 rounded-full ${cinema ? "bg-white px-7 py-3 text-sm font-bold text-black" : "bg-primary px-7 py-3 text-sm font-bold text-primary-foreground"}`}
            >
              {t("Back to profiles")}
            </button>
          )}
        </div>
        {editAccess === "required" && (
          <ProfilePinSheet
            mode="verify"
            target={editId}
            title={
              editing
                ? t("Enter {name}'s PIN", { name: editing.name })
                : t("Enter this profile's PIN")
            }
            description={t("Verify the profile PIN before viewing or editing its settings.")}
            onClose={() => void navigate({ to: "/profiles" })}
            onSuccess={() => setEditAccess("allowed")}
          />
        )}
      </main>
    );
  }

  return (
    <div
      className={`flex min-h-[100dvh] flex-col text-foreground ${
        cinema ? "force-dark bg-black text-white" : "app-canvas"
      }`}
    >
      <header
        className={`sticky top-0 z-20 ${cinema ? "bg-black/90" : "bg-background/90"} pt-[env(safe-area-inset-top)] backdrop-blur-xl desk:absolute desk:inset-x-0 desk:bg-transparent desk:backdrop-blur-none`}
      >
        <div className="mx-auto grid h-16 w-full max-w-md grid-cols-[2.75rem_1fr_2.75rem] items-center px-4 desk:flex desk:h-24 desk:max-w-none desk:gap-8 desk:px-8">
          <button
            type="button"
            onClick={goBack}
            aria-label={t("Go back")}
            className={`flex ${cinema ? "size-[52px] items-center justify-center rounded-full bg-white/[0.09] transition" : "size-11 items-center justify-center rounded-full transition hover:bg-foreground/[0.06]"} active:scale-90`}
          >
            <ArrowLeft className="size-6" strokeWidth={1.8} />
          </button>
          <h1
            className={`text-center font-display ${cinema ? "text-[30px] tracking-tight" : "text-2xl"} font-bold desk:sr-only`}
          >
            {editId ? t("Edit Profile") : t("Create Profile")}
          </h1>
          <img
            src="/stream-logo.svg"
            alt="STREAM+"
            className="hidden h-12 w-auto max-w-[16rem] object-contain desk:block"
          />
          <span aria-hidden="true" className="desk:hidden" />
        </div>
      </header>

      {atLimit ? (
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-6 text-center">
          <h2 className="font-display text-xl font-bold">{t("Profile limit reached")}</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("You can have up to {max} profiles. Delete one to make room for a new one.", {
              max: MAX_PROFILES,
            })}
          </p>
          <button
            type="button"
            onClick={() => void navigate({ to: "/profiles" })}
            className={`mt-6 h-12 rounded-full ${cinema ? "bg-white px-8 text-sm font-bold text-black" : "bg-primary px-8 text-sm font-bold text-primary-foreground"} transition active:scale-95`}
          >
            {t("Back to profiles")}
          </button>
        </main>
      ) : (
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-6 pt-8 desk:grid desk:max-w-[66rem] desk:grid-cols-[auto_minmax(0,1fr)] desk:content-center desk:gap-x-20 desk:px-12 desk:pb-12 desk:pt-28">
          <div className="hidden desk:col-span-2 desk:mb-12 desk:block">
            <h2 className="font-display text-[3.25rem] font-semibold leading-tight">
              {editId ? t("Edit profile") : t("Add profile")}
            </h2>
            <p className="mt-2 text-lg text-foreground/60">
              {editId
                ? t("Change the name, picture and settings for this profile.")
                : t("Add a profile for another person watching STREAM+.")}
            </p>
          </div>
          <div className="flex justify-center desk:col-start-1 desk:row-span-4 desk:row-start-2 desk:items-start">
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                setPickerOpen(true);
              }}
              aria-label={t("Change avatar")}
              className="group relative size-36 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primary desk:size-60 desk:rounded-[2rem]"
            >
              <span
                className={`block size-full overflow-hidden rounded-full ${cinema ? "bg-white/[0.09]" : "bg-foreground/[0.07]"} desk:rounded-[2rem]`}
              >
                {image ? (
                  <ProfileAvatar
                    profile={{ name: name.trim() || "A", image, isKids }}
                    className="size-full rounded-full desk:rounded-[2rem]"
                  />
                ) : (
                  <span className="flex size-full items-end justify-center">
                    <UserRound
                      className="size-28 translate-y-3 text-foreground/20"
                      strokeWidth={1.2}
                      fill="currentColor"
                    />
                  </span>
                )}
              </span>
              <span
                className={`absolute -bottom-1 -right-1 flex size-12 items-center justify-center rounded-full ${cinema ? "bg-white text-black ring-4 ring-black" : "bg-primary text-primary-foreground ring-4 ring-background"} transition group-active:scale-90 desk:-bottom-3 desk:-right-3 desk:size-14 desk:group-hover:scale-110`}
              >
                <Pencil className="size-5" strokeWidth={2} />
              </span>
            </button>
          </div>

          <label
            htmlFor="profile-name"
            className="mt-10 block text-base desk:col-start-2 desk:mt-0 desk:text-lg desk:text-foreground/70"
          >
            {t("Profile Name")}
          </label>
          <input
            id="profile-name"
            ref={nameField}
            value={name}
            maxLength={MAX_NAME_LENGTH}
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="done"
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError("");
            }}
            aria-invalid={Boolean(error) && !name.trim()}
            className={`mt-3 h-16 w-full rounded-full ${cinema ? "border-2 border-transparent bg-white/[0.09] px-6 text-lg outline-none transition focus:border-white/60" : "border-2 border-foreground/15 bg-transparent px-6 text-lg outline-none transition focus:border-primary"} desk:col-start-2 desk:rounded-2xl desk:bg-foreground/[0.06] desk:text-xl`}
          />

          <div className="mt-10 space-y-7 desk:col-start-2 desk:mt-8 desk:space-y-3">
            <ToggleRow
              title={t("Group Watch")}
              description={t("Watch with family and personal friends who are in different places")}
              checked={groupWatch}
              onChange={setGroupWatch}
            />
            <ToggleRow
              title={t("Kids Profile")}
              description={t(
                "A profile with curated content and features with a simplified user interface",
              )}
              checked={isKids}
              onChange={setIsKids}
            />
            {editId && (
              <div>
                <ToggleRow
                  title={t("Profile Lock")}
                  description={t("Ask for this profile's secret PIN before it opens")}
                  checked={locked}
                  onChange={toggleLock}
                />
                {locked && (hasOwnPin || pendingPin) && (
                  <button
                    type="button"
                    onClick={changePin}
                    className={`mt-3 text-sm font-semibold ${cinema ? "text-white underline underline-offset-4" : "text-primary"} transition active:opacity-70`}
                  >
                    {pendingPin ? t("New PIN set · change again") : t("Change PIN")}
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="mt-auto pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-10 desk:col-start-2 desk:flex desk:flex-wrap desk:items-center desk:gap-4 desk:pb-0 desk:pt-10">
            {error && (
              <p
                role="alert"
                className="mb-4 text-center text-sm font-semibold text-destructive desk:mb-0 desk:basis-full desk:text-left desk:text-base"
              >
                {error}
              </p>
            )}
            {editId ? (
              <>
                <button
                  type="button"
                  disabled={busy || loading}
                  onClick={() => void save(locked)}
                  className={`flex h-16 w-full items-center justify-center rounded-full ${cinema ? "bg-white text-xl font-bold text-black" : "bg-primary text-xl font-semibold text-primary-foreground"} transition active:scale-[0.98] disabled:opacity-50 desk:h-14 desk:w-auto desk:px-12 desk:text-lg desk:hover:opacity-90`}
                >
                  {busy ? t("Saving…") : t("Save changes")}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void remove()}
                  className={`mt-3 flex h-14 w-full items-center ${cinema ? "justify-center rounded-full bg-white/[0.09] text-xl font-semibold text-[#ff6b78]" : "justify-center text-xl font-medium text-destructive"} transition active:scale-[0.98] disabled:opacity-50 desk:mt-0 desk:w-auto desk:rounded-full desk:border-2 desk:border-destructive/40 desk:px-8 desk:text-lg desk:hover:bg-destructive/10`}
                >
                  {t("Delete profile")}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy || loading}
                  onClick={() => void save(true)}
                  className={`flex h-16 w-full items-center justify-center rounded-full ${cinema ? "bg-white text-xl font-bold text-black" : "bg-primary text-xl font-semibold text-primary-foreground"} transition active:scale-[0.98] disabled:opacity-50 desk:h-14 desk:w-auto desk:px-12 desk:text-lg desk:hover:opacity-90`}
                >
                  {t("Create Pin")}
                </button>
                <button
                  type="button"
                  disabled={busy || loading}
                  onClick={() => void save(false)}
                  className={`mt-3 flex h-14 w-full items-center ${cinema ? "justify-center rounded-full bg-white/[0.09] text-xl font-semibold text-white" : "justify-center text-xl font-medium text-primary"} transition active:scale-[0.98] disabled:opacity-50 desk:mt-0 desk:w-auto desk:rounded-full desk:border-2 desk:border-foreground/25 desk:px-10 desk:text-lg desk:text-foreground desk:hover:bg-foreground/[0.08]`}
                >
                  {busy ? t("Creating…") : t("Without Pin")}
                </button>
              </>
            )}
          </div>
        </main>
      )}

      {pickerOpen && (
        <AvatarPicker
          name={name}
          current={image}
          onPick={(next) => {
            setImage(next);
            setPickerOpen(false);
          }}
          onClose={() => setPickerOpen(false)}
        />
      )}

      {pinSheet === "verify-change" && editId && (
        <ProfilePinSheet
          key="verify"
          mode="verify"
          target={editId}
          title={t("Enter current PIN")}
          description={t("Confirm this profile's current PIN before choosing a new one.")}
          onClose={() => setPinSheet(null)}
          onSuccess={() => setPinSheet("change")}
        />
      )}
      {pinSheet && pinSheet !== "verify-change" && (
        <ProfilePinSheet
          key="create"
          mode="create"
          target="pending"
          title={pinSheet === "change" ? t("Choose a new PIN") : t("Create a secret PIN")}
          description={t(
            "Only this profile uses this 4-digit PIN. It will be asked for before the profile opens.",
          )}
          onClose={() => setPinSheet(null)}
          onSuccess={(pin) => {
            const purpose = pinSheet;
            setPinSheet(null);
            if (purpose === "save" && !editId) {
              void save(true, pin);
              return;
            }
            setPendingPin(pin);
            setLocked(true);
            if (purpose === "save") void save(true, pin);
          }}
        />
      )}
    </div>
  );
}
