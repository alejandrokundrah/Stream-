import { createFileRoute } from "@tanstack/react-router";
import { AuthScreen } from "../components/AuthScreen";

export const Route = createFileRoute("/signup")({
  head: () => ({
    meta: [
      { title: "Create Account | STREAM+" },
      { name: "description", content: "Create your STREAM+ account." },
    ],
  }),
  component: () => <AuthScreen mode="signup" />,
});
