import { createFileRoute } from "@tanstack/react-router";
import { WhoWatchingScreen } from "../components/WhoWatchingScreen";

export const Route = createFileRoute("/profiles")({
  head: () => ({ meta: [{ title: "Who's watching? | STREAM+" }] }),
  component: WhoWatchingScreen,
});
