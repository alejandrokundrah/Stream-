import { ArrowLeft, Check, Pencil, Plus } from "lucide-react";
import { triggerHaptic } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import type { StreamProfile } from "../../lib/profiles-supabase";
import { ProfileAvatar } from "../ProfileAvatar";

type CinemaChooseProfileProps = {
  profiles: StreamProfile[];
  selectedId: string;
  loading: boolean;
  managing: boolean;
  canAdd: boolean;
  canGoBack: boolean;
  entering: boolean;
  exiting: boolean;
  error: string;
  onPress: (profile: StreamProfile) => void;
  onAdd: () => void;
  onToggleManage: () => void;
  onGoBack: () => void;
  onLetsGo: () => void;
};

/**
 * Cinema skin "Who's watching?": the same profiles, Add, Edit and Let's Go as the classic screen,
 * as rounded dark cards on black. The screen component keeps the PIN check and opens the profile.
 */
export function CinemaChooseProfile({
  profiles,
  selectedId,
  loading,
  managing,
  canAdd,
  canGoBack,
  entering,
  exiting,
  error,
  onPress,
  onAdd,
  onToggleManage,
  onGoBack,
  onLetsGo,
}: CinemaChooseProfileProps) {
  const { t } = useTranslation();

  return (
    <main
      aria-busy={entering}
      className={`min-h-[100dvh] bg-black pb-40 pt-[max(0.75rem,env(safe-area-inset-top))] text-white transition-[opacity,transform] duration-300 desk:flex desk:flex-col desk:justify-center desk:pb-10 desk:pt-6 ${
        exiting ? "pointer-events-none scale-[0.99]" : "scale-100"
      }`}
    >
      <div className="mx-auto w-full max-w-xl desk:max-w-6xl">
        <header className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center px-5 pb-0 pt-8">
          {canGoBack ? (
            <button
              type="button"
              onClick={onGoBack}
              aria-label={t("Go back")}
              className="flex size-[52px] items-center justify-center rounded-full ring-1 ring-white/25 transition active:scale-90"
            >
              <ArrowLeft className="size-6" strokeWidth={2.2} />
            </button>
          ) : (
            <span aria-hidden="true" />
          )}
          <img
            src="/stream-logo.svg"
            alt="STREAM+"
            className="mx-auto h-8 w-auto max-w-[170px] object-contain"
          />
          <span aria-hidden="true" />
        </header>

        <div className="px-6 pb-7 pt-5 text-center desk:pb-12 desk:pt-2">
          <h1
            role={error ? "alert" : undefined}
            className={`font-bold leading-[1.1] tracking-tight ${error ? "text-[20px] text-[#ff6b78]" : "text-[34px] desk:text-[48px]"}`}
          >
            {error || (managing ? t("Tap a profile to edit it") : t("Who’s watching?"))}
          </h1>
        </div>

        <div
          role="group"
          aria-label={t("Profiles")}
          className="grid grid-cols-2 gap-3 px-5 desk:flex desk:flex-wrap desk:justify-center desk:gap-6"
        >
          {loading
            ? Array.from({ length: 4 }).map((_, index) => (
                <div
                  key={index}
                  aria-hidden="true"
                  className="aspect-[0.9] animate-pulse rounded-[32px] bg-white/[0.07] desk:aspect-auto desk:h-64 desk:w-52"
                />
              ))
            : profiles.map((profile) => {
                const selected = profile.id === selectedId && !managing;
                return (
                  <button
                    key={profile.id}
                    type="button"
                    aria-pressed={managing ? undefined : selected}
                    aria-label={managing ? `Edit ${profile.name}` : profile.name}
                    onClick={() => onPress(profile)}
                    className={`tv-lift relative flex min-w-0 flex-col items-center gap-3 rounded-[32px] bg-[#121212] px-3 pb-5 pt-6 outline-none transition active:scale-[0.97] desk:h-64 desk:w-52 desk:justify-center desk:gap-4 desk:px-4 desk:pb-6 desk:pt-6 ${
                      selected ? "ring-2 ring-white" : "ring-1 ring-white/[0.06]"
                    }`}
                  >
                    <ProfileAvatar
                      profile={profile}
                      className="size-24 rounded-full min-[400px]:size-28 desk:size-36"
                    />
                    <span className="w-full truncate text-center text-[18px] font-semibold desk:text-[20px]">
                      {profile.name}
                    </span>
                    {selected && (
                      <span className="absolute right-3.5 top-3.5 flex size-7 items-center justify-center rounded-full bg-white text-black">
                        <Check className="size-4" strokeWidth={3} />
                      </span>
                    )}
                    {managing && (
                      <span className="absolute right-3.5 top-3.5 flex size-8 items-center justify-center rounded-full bg-white text-black">
                        <Pencil className="size-4" strokeWidth={2.2} />
                      </span>
                    )}
                  </button>
                );
              })}

          {!loading && canAdd && (
            <button
              type="button"
              onClick={onAdd}
              className="tv-lift flex aspect-[0.9] min-w-0 flex-col items-center justify-center gap-3 rounded-[32px] border-2 desk:aspect-auto desk:h-64 desk:w-52 border-dashed border-white/25 text-white/80 transition active:scale-[0.97]"
            >
              <span className="flex size-16 items-center justify-center rounded-full bg-white/10">
                <Plus className="size-8" strokeWidth={1.8} />
              </span>
              <span className="text-[18px] font-semibold">{t("Add")}</span>
            </button>
          )}
        </div>

        {!loading && (
          <div className="mt-6 flex justify-center px-5 desk:mt-10">
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                onToggleManage();
              }}
              className="flex items-center gap-2 rounded-full bg-white/[0.09] px-6 py-3 text-[17px] font-semibold transition active:scale-95"
            >
              {managing ? (
                <Check className="size-5" strokeWidth={2.4} />
              ) : (
                <Pencil className="size-5" strokeWidth={2} />
              )}
              {managing ? t("Done") : t("Edit")}
            </button>
          </div>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-10 rounded-t-[34px] border-t border-white/10 bg-[#101010]/95 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5 backdrop-blur-xl desk:static desk:mt-6 desk:rounded-none desk:border-0 desk:bg-transparent desk:p-0 desk:backdrop-blur-none">
        <div className="mx-auto max-w-xl desk:max-w-md">
          <button
            type="button"
            disabled={entering || exiting || loading || managing}
            onClick={onLetsGo}
            className="flex h-16 w-full items-center justify-center rounded-full bg-white text-[20px] font-bold text-black transition active:scale-[0.98] disabled:opacity-40"
          >
            {entering ? t("Opening…") : t("Let’s Go!")}
          </button>
        </div>
      </div>
    </main>
  );
}
