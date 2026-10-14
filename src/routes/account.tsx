import { createFileRoute } from "@tanstack/react-router";
import { PageShell } from "../components/page";

export const Route = createFileRoute("/account")({
  head: () => ({
    meta: [
      { title: "Change Password | STREAM+" },
      { name: "description", content: "Manage your STREAM+ account password." },
    ],
  }),
  component: AccountPage,
});

function AccountPage() {
  return (
    <PageShell title="Change Password" width="max-w-xl">
      {null}
    </PageShell>
  );
}
