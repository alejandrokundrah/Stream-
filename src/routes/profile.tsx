import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ProfileSettingsHub } from "../components/ProfileSettingsHub";
import { CinemaProfile } from "../components/cinema/CinemaProfile";
import { useCinemaSkinAnywhere as useCinemaSkin } from "../lib/skin";

export const Route = createFileRoute("/profile")({
  // `?settings=true` opens the settings hub from the Cinema profile screen.
  validateSearch: (search: Record<string, unknown>): { settings?: boolean | undefined } => ({
    settings: search["settings"] === true || search["settings"] === "true" ? true : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Profile & Settings | STREAM+" },
      { name: "description", content: "Manage your STREAM+ profile and device preferences." },
    ],
  }),
  component: ProfileRoute,
});

function ProfileRoute() {
  const cinema = useCinemaSkin();
  const { settings } = Route.useSearch();
  // If Settings was already open (classic skin) when the person switches to Cinema, keep showing
  // it until they leave; otherwise picking the skin would throw them out of Settings mid-change.
  const [hubWasOpen, setHubWasOpen] = useState(false);
  useEffect(() => {
    if (!cinema) setHubWasOpen(true);
  }, [cinema]);

  // The Cinema skin has its own profile screen; settings stay one tap away from it.
  return cinema && !settings && !hubWasOpen ? <CinemaProfile /> : <ProfileSettingsHub />;
}
