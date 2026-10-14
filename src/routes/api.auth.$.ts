import { createFileRoute } from "@tanstack/react-router";

// This route is no longer needed - Supabase Auth is handled client-side
// via the Supabase client in src/lib/supabase.ts
export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: () => new Response("Not Found", { status: 404 }),
      POST: () => new Response("Not Found", { status: 404 }),
    },
  },
});
