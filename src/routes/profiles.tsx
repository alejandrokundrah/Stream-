import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

export const Route = createFileRoute("/profiles")({
  component: RedirectToProfile,
});

function RedirectToProfile() {
  const navigate = useNavigate();
  useEffect(() => {
    void navigate({ to: "/profile" });
  }, [navigate]);
  return null;
}
