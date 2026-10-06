import { createFileRoute } from "@tanstack/react-router";
import { ProfileSettingsHub } from "../components/ProfileSettingsHub";

export const Route = createFileRoute("/profile")({
  head: () => ({
    meta: [
      { title: "Profile & Settings | STREAM+" },
      { name: "description", content: "Manage your STREAM+ profile and device preferences." },
    ],
  }),
  component: ProfileSettingsHub,
});
