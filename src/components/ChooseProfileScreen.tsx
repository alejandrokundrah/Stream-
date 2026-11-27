import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, Pencil, Plus } from "lucide-react";
import { ProfileAvatar } from "./ProfileAvatar";
import { playAppIntro } from "./AppIntro";
import { KidsIntro } from "./KidsIntro";
import { ProfilePinSheet } from "./ProfilePinSheet";
import { hasProfilePin } from "../lib/profile-pin";
import { triggerHaptic } from "../lib/haptics";
import { useProfiles, type StreamProfile } from "../lib/profiles-supabase";
import { tmdbFetch } from "../lib/tmdb-client";

import { useTranslation } from "../lib/i18n";
import { useCinemaSkinAnywhere as useCinemaSkin } from "../lib/skin";
import { CinemaChooseProfile } from "./cinema/CinemaChooseProfile";
type HeroRow = { poster_path?: string | null; adult?: boolean };

/**
 * A poster from today's trending titles for the artwork behind the profiles. Kids profiles get a
 * family-friendly pick instead. If TMDB cannot be reached the screen falls back to a plain glow.
 */
function useHeroPoster(kids: boolean) {
  const { data } = useQuery({
    queryKey: ["profile-hero", kids],
    staleTime: 60 * 60 * 1000,
    retry: false,
    queryFn: async (): Promise<string | null> => {
      const response = kids
        ? await tmdbFetch<{ results: HeroRow[] }>("discover/movie", {
            with_genres: "16,10751",
            sort_by: "popularity.desc",
          })
        : await tmdbFetch<{ results: HeroRow[] }>("trending/all/week");
      const usable = response.results.filter((row) => row.poster_path && !row.adult);
      if (usable.length === 0) return null;
      // One pick per day, so the artwork changes without flickering between visits.
      const day = Math.floor(Date.now() / 86_400_000);
      const pick = usable[day % usable.length];
      return pick?.poster_path ? `https://image.tmdb.org/t/p/w780${pick.poster_path}` : null;
    },
  });
  return data ?? null;
}

function ProfileTile({
  profile,
  selected,
  managing,
  onPress,
}: {
  profile: StreamProfile;
  selected: boolean;
  managing: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={managing ? undefined : selected}
      aria-label={managing ? `Edit ${profile.name}` : profile.name}
      onClick={onPress}
      className="group flex min-w-0 flex-col items-center gap-2.5 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <span
        className={`relative rounded-full border-2 p-[3px] transition desk:rounded-[1.4rem] desk:border-[3px] desk:p-0 desk:group-hover:scale-105 ${
          selected && !managing
            ? "border-solid border-primary desk:border-white"
            : "border-dashed border-foreground/60 desk:border-transparent"
        }`}
      >
        <ProfileAvatar
          profile={profile}
          className="size-[4.75rem] rounded-full transition group-active:scale-95 min-[400px]:size-[5.25rem] desk:size-[9.5rem] desk:rounded-[1.2rem]"
        />
        {managing && (
          <span className="absolute -bottom-0.5 -right-0.5 flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground ring-2 ring-surface">
            <Pencil className="size-3.5" strokeWidth={2.2} />
          </span>
        )}
        {selected && !managing && (
          <span className="absolute -bottom-0.5 -right-0.5 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground ring-2 ring-surface">
            <Check className="size-3.5" strokeWidth={3} />
          </span>
        )}
      </span>
      <span
        className={`w-full truncate text-center text-base font-medium min-[400px]:text-lg desk:text-xl desk:group-hover:text-foreground ${selected && !managing ? "desk:text-foreground" : "desk:text-foreground/60"}`}
      >
        {profile.name}
      </span>
    </button>
  );
}

function ActionTile({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: React.ReactNode;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      className="group flex min-w-0 flex-col items-center gap-2.5 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <span className="flex size-[calc(4.75rem+10px)] items-center justify-center rounded-full border-2 border-dashed border-foreground/60 text-foreground transition group-active:scale-95 min-[400px]:size-[calc(5.25rem+10px)] desk:size-[9.5rem] desk:rounded-[1.4rem] desk:border-foreground/25 desk:bg-foreground/[0.06] desk:group-hover:scale-105 desk:group-hover:bg-foreground/[0.12] desk:[&_svg]:size-14">
        {icon}
      </span>
      <span className="w-full truncate text-center text-base font-medium min-[400px]:text-lg desk:text-xl desk:text-foreground/60 desk:group-hover:text-foreground">
        {label}
      </span>
    </button>
  );
}

export function ChooseProfileScreen({ preselectedId }: { preselectedId?: string | undefined }) {
  const { t } = useTranslation();
  const cinema = useCinemaSkin();
  const navigate = useNavigate();
  const { profiles, activeProfile, loading, canAddProfile, setActiveProfile, profileNeedsPin } =
    useProfiles();
  const [selectedId, setSelectedId] = useState<string | null>(preselectedId ?? null);
  const [managing, setManaging] = useState(false);
  const [pinFor, setPinFor] = useState<{
    profile: StreamProfile;
  } | null>(null);
  const [entering, setEntering] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [kidsIntro, setKidsIntro] = useState<StreamProfile | null>(null);
  const [error, setError] = useState("");
  const [canGoBack, setCanGoBack] = useState(false);
  const [heroReady, setHeroReady] = useState(false);
  const [pinForHasPin, setPinForHasPin] = useState(false);

  useEffect(() => {
    let active = true;
    setPinForHasPin(false);
    if (pinFor) {
      void hasProfilePin(pinFor.profile.id)
        .then((hasPin) => {
          if (active) setPinForHasPin(hasPin);
        })
        .catch((error: unknown) => {
          console.error("Could not load profile PIN state:", error);
          if (active) setError(t("Could not check this profile's PIN. Please try again."));
        });
    }
    return () => {
      active = false;
    };
  }, [pinFor, t]);

  const poster = useHeroPoster(activeProfile.isKids);
  const selected =
    profiles.find((profile) => profile.id === (selectedId ?? activeProfile.id)) ?? activeProfile;

  useEffect(() => {
    setCanGoBack(window.history.length > 1);
  }, []);

  const enter = async (profile: StreamProfile, withIntro = false) => {
    setEntering(true);
    try {
      // The PIN (if one is needed) has already been checked by this screen.
      const ok = await setActiveProfile(profile.id, { skipPin: true });
      if (!ok) {
        setError(t("That profile could not be opened. Please try again."));
        return;
      }
      triggerHaptic("medium");
      if (profile.isKids) {
        // The Kids welcome animation plays first and then takes the child to the home screen.
        setKidsIntro(profile);
        return;
      }
      // Stay visible ("Opening…") until Home has really replaced this screen. Fading out first
      // left a blank page whenever the navigation was slow or did not complete.
      setExiting(true);
      // After a PIN, the logo animation covers the switch to Home.
      if (withIntro) playAppIntro();
      try {
        await navigate({ to: "/" });
      } finally {
        setExiting(false);
      }
    } catch (error) {
      console.error("Could not open the selected profile:", error);
      setError(t("That profile could not be opened. Please try again."));
    } finally {
      setEntering(false);
    }
  };

  const letsGo = async () => {
    if (entering || loading) return;
    setError("");
    if (await profileNeedsPin(selected.id)) {
      setPinFor({ profile: selected });
      return;
    }
    await enter(selected);
  };

  const press = async (profile: StreamProfile) => {
    triggerHaptic("selection");
    setError("");
    if (managing) {
      // Cannot edit local fallback profiles
      if (profile.id.startsWith("standard-session") || profile.id.startsWith("kids-session")) {
        setError(t("Cannot edit default profiles. Create a new profile instead."));
        return;
      }
      void navigate({ to: "/profiles/new", search: { edit: profile.id } });
      return;
    }
    setSelectedId(profile.id);
  };

  const goBack = () => {
    triggerHaptic("light");
    window.history.back();
  };

  const overlays = (
    <>
      {pinFor && (
        <ProfilePinSheet
          mode="verify"
          {...(pinForHasPin ? { target: pinFor.profile.id } : {})}
          title={`Enter ${pinFor.profile.name}'s PIN`}
          description={
            pinForHasPin
              ? `Enter the secret PIN to open ${pinFor.profile.name}.`
              : `Enter the parental PIN to open ${pinFor.profile.name}.`
          }
          onClose={() => setPinFor(null)}
          onSuccess={() => {
            const { profile } = pinFor;
            setPinFor(null);
            void enter(profile, true);
          }}
        />
      )}

      {kidsIntro && (
        <KidsIntro profile={kidsIntro} onDone={() => void navigate({ to: "/", replace: true })} />
      )}
    </>
  );

  if (cinema) {
    return (
      <>
        <CinemaChooseProfile
          profiles={profiles}
          selectedId={selected.id}
          loading={loading}
          managing={managing}
          canAdd={canAddProfile}
          canGoBack={canGoBack}
          entering={entering}
          exiting={exiting}
          error={error}
          onPress={(profile) => void press(profile)}
          onAdd={() => {
            triggerHaptic("light");
            void navigate({ to: "/profiles/new" });
          }}
          onToggleManage={() => setManaging((value) => !value)}
          onGoBack={goBack}
          onLetsGo={() => void letsGo()}
        />
        {overlays}
      </>
    );
  }

  return (
    <main
      aria-busy={entering}
      className={`force-dark relative flex min-h-[100dvh] flex-col overflow-x-hidden bg-background text-foreground transition-[opacity,transform] duration-300 ease-out ${
        exiting ? "pointer-events-none scale-[0.99]" : "scale-100"
      }`}
    >
      {/* Artwork: a trending poster, or a soft glow when it cannot be loaded. */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 bg-background">
        <div className="absolute -top-32 left-1/2 size-[560px] -translate-x-1/2 rounded-full bg-primary/30 blur-[130px] desk:-top-48 desk:size-[60rem]" />
        {poster && (
          <img
            src={poster}
            alt=""
            onLoad={() => setHeroReady(true)}
            className={`absolute inset-x-0 top-0 h-[78%] w-full object-cover object-top transition-opacity duration-700 [-webkit-mask-image:linear-gradient(to_bottom,#000_55%,transparent)] [mask-image:linear-gradient(to_bottom,#000_55%,transparent)] desk:h-full desk:scale-110 desk:blur-xl desk:[-webkit-mask-image:none] desk:[mask-image:none] ${
              heroReady ? "opacity-100 desk:opacity-35" : "opacity-0"
            }`}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent via-45% to-background desk:from-black/50 desk:via-black/20 desk:to-black/70" />
      </div>

      {canGoBack && (
        <button
          type="button"
          onClick={goBack}
          aria-label={t("Go back")}
          className="fixed left-4 top-[max(0.75rem,env(safe-area-inset-top))] z-20 flex size-11 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-md transition active:scale-90"
        >
          <ArrowLeft className="size-6" strokeWidth={1.8} />
        </button>
      )}

      <section className="relative z-10 mt-auto flex w-full flex-col desk:mt-0 desk:min-h-[100dvh] desk:items-center desk:justify-center">
        {/* Short screens (a phone turned sideways) get a compact one-row layout, so the whole
            screen and its button fit without scrolling. */}
        <div className="flex justify-center px-6 pb-8 pt-24 [@media(max-height:520px)]:pb-5 [@media(max-height:520px)]:pt-8 desk:hidden">
          <img
            src="/stream-logo.svg"
            alt="STREAM+"
            className="h-10 w-auto max-w-[220px] object-contain drop-shadow-[0_4px_18px_rgba(0,0,0,0.55)] desk:h-12 desk:max-w-[16rem]"
          />
        </div>

        <div className="mx-auto w-full max-w-md rounded-t-[50%_3rem] bg-surface px-5 pt-4 shadow-[0_-24px_60px_-24px_rgba(0,0,0,0.8)] [@media(max-height:520px)]:max-w-2xl desk:flex desk:max-w-[78rem] desk:flex-col desk:items-center desk:rounded-none desk:bg-transparent desk:px-12 desk:pt-0 desk:shadow-none">
          <div
            role="group"
            aria-label={t("Profiles")}
            className="relative -mt-11 grid grid-cols-3 justify-items-center gap-x-3 gap-y-5 [@media(max-height:520px)]:grid-cols-[repeat(auto-fit,6rem)] [@media(max-height:520px)]:justify-center [@media(max-height:520px)]:gap-x-2 desk:mt-0 desk:flex desk:flex-wrap desk:justify-center desk:gap-x-9 desk:gap-y-10"
          >
            {loading
              ? Array.from({ length: 6 }).map((_, index) => (
                  <div
                    key={index}
                    className="flex flex-col items-center gap-2.5"
                    aria-hidden="true"
                  >
                    <div className="size-[calc(4.75rem+10px)] animate-pulse rounded-full bg-foreground/10 min-[400px]:size-[calc(5.25rem+10px)]" />
                    <div className="h-4 w-14 animate-pulse rounded bg-foreground/10" />
                  </div>
                ))
              : profiles.map((profile) => (
                  <ProfileTile
                    key={profile.id}
                    profile={profile}
                    selected={profile.id === selected.id}
                    managing={managing}
                    onPress={() => void press(profile)}
                  />
                ))}
            {!loading && canAddProfile && (
              <ActionTile
                label={t("Add")}
                icon={<Plus className="size-9" strokeWidth={1.6} />}
                onPress={() => {
                  triggerHaptic("light");
                  void navigate({ to: "/profiles/new" });
                }}
              />
            )}
            {!loading && (
              <ActionTile
                label={managing ? "Done" : "Edit"}
                icon={
                  managing ? (
                    <Check className="size-9" strokeWidth={1.6} />
                  ) : (
                    <Pencil className="size-9" strokeWidth={1.5} />
                  )
                }
                onPress={() => {
                  triggerHaptic("light");
                  setManaging((value) => !value);
                }}
              />
            )}
          </div>

          <p
            role={error ? "alert" : undefined}
            className={`mt-8 pb-7 text-center text-xl [@media(max-height:520px)]:mt-4 [@media(max-height:520px)]:pb-4 desk:order-first desk:mb-14 desk:mt-0 desk:pb-0 desk:text-[3.25rem] desk:font-semibold desk:leading-tight ${error ? "text-destructive" : "text-foreground/85 desk:text-foreground"}`}
          >
            {error ||
              (managing ? (
                <>
                  <span className="desk:hidden">{t("Tap a profile to edit it")}</span>
                  <span className="hidden desk:inline">{t("Manage profiles")}</span>
                </>
              ) : (
                <>
                  <span className="desk:hidden">{t("Choose Your Profile")}</span>
                  <span className="hidden desk:inline">{t("Who’s watching?")}</span>
                </>
              ))}
          </p>

          <div className="-mx-5 border-t border-foreground/10 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5 desk:mx-0 desk:mt-16 desk:flex desk:justify-center desk:border-0 desk:p-0">
            <button
              type="button"
              disabled={entering || exiting || loading || managing}
              onClick={() => void letsGo()}
              className="flex h-16 w-full items-center justify-center rounded-full bg-primary text-xl font-bold text-primary-foreground transition active:scale-[0.98] disabled:opacity-50 [@media(max-height:520px)]:h-14 desk:h-14 desk:w-80 desk:text-lg desk:hover:opacity-90"
            >
              {entering ? "Opening…" : "Let’s Go!"}
            </button>
          </div>
        </div>
      </section>

      {overlays}
    </main>
  );
}
