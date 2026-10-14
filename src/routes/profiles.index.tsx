import { createFileRoute } from "@tanstack/react-router";
import { ChooseProfileScreen } from "../components/ChooseProfileScreen";

export const Route = createFileRoute("/profiles/")({
  // `selected` pre-selects a profile, e.g. the one that was just created or edited.
  validateSearch: (search: Record<string, unknown>): { selected?: string } =>
    typeof search["selected"] === "string" && search["selected"]
      ? { selected: search["selected"] }
      : {},
  head: () => ({
    meta: [
      { title: "Choose Your Profile | STREAM+" },
      { name: "description", content: "Pick who is watching STREAM+." },
    ],
  }),
  component: ChooseProfileRoute,
});

function ChooseProfileRoute() {
  const { selected } = Route.useSearch();
  return <ChooseProfileScreen preselectedId={selected} />;
}
