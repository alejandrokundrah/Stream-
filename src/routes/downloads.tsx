import { createFileRoute } from "@tanstack/react-router";
import { CinemaAppBar } from "../components/cinema/CinemaChrome";
import { DownloadsScreen } from "../components/DownloadsScreen";
import { useTranslation } from "../lib/i18n";

export const Route = createFileRoute("/downloads")({
  head: () => ({
    meta: [
      { title: "Downloads | STREAM+" },
      { name: "description", content: "Watch your saved titles offline." },
    ],
  }),
  component: DownloadsPage,
});

function DownloadsPage() {
  const { t } = useTranslation();
  return <DownloadsScreen header={<CinemaAppBar title={t("Downloads")} />} />;
}
