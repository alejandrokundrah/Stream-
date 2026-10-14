import { createLucideIcon } from "lucide-react";

/** Lucide's "user-round-arrow-left" (the installed lucide-react predates it). */
export const UserRoundArrowLeftIcon = createLucideIcon("UserRoundArrowLeft", [
  ["path", { d: "m19 16-3 3", key: "arrow-head-up" }],
  ["path", { d: "M2 21a8 8 0 0 1 12.664-6.5", key: "shoulders" }],
  ["path", { d: "M22 19h-6l3 3", key: "arrow" }],
  ["circle", { cx: "10", cy: "8", r: "5", key: "head" }],
]);
