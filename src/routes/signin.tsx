import { createFileRoute } from "@tanstack/react-router";
import { AuthScreen } from "../components/AuthScreen";

export const Route = createFileRoute("/signin")({
  head: () => ({
    meta: [
      { title: "Sign In | STREAM+" },
      { name: "description", content: "Sign in to your STREAM+ account." },
    ],
  }),
  component: () => <AuthScreen mode="signin" />,
});
