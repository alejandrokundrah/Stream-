import { createFileRoute } from "@tanstack/react-router";
import { CreateProfileScreen } from "../components/CreateProfileScreen";

export const Route = createFileRoute("/profiles/new")({
  // `edit` opens the same screen for an existing profile.
  validateSearch: (search: Record<string, unknown>): { edit?: string } =>
    typeof search["edit"] === "string" && search["edit"] ? { edit: search["edit"] } : {},
  head: () => ({
    meta: [
      { title: "Create Profile | STREAM+" },
      { name: "description", content: "Add or edit a STREAM+ profile." },
    ],
  }),
  component: CreateProfileRoute,
});

function CreateProfileRoute() {
  const { edit } = Route.useSearch();
  return <CreateProfileScreen editId={edit} />;
}
