import { createFileRoute } from "@tanstack/react-router";
import { getAuthenticatedUser } from "../lib/auth";
import { accountDeleteSchema } from "../lib/api-validation";
import { supabaseAdmin } from "../lib/supabase.server";

function corsHeaders(request: Request): HeadersInit | null {
  const origin = request.headers.get("origin");
  if (!origin) return {};
  if (origin === new URL(request.url).origin) return {};
  const allowedOrigins = (process.env.SECURITY_ALERT_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (!allowedOrigins.includes(origin)) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    Vary: "Origin",
  };
}

export const Route = createFileRoute("/api/account")({
  server: {
    handlers: {
      OPTIONS: async ({ request }) => {
        const headers = corsHeaders(request);
        if (!headers) return new Response(null, { status: 403 });
        return new Response(null, { status: 204, headers });
      },
      /**
       * Permanently deletes the signed-in user's account.
       *
       * Every table that holds user data (profiles and everything under them, settings, PINs,
       * recent searches, notifications, devices, security-email cooldowns) references
       * `auth.users` with `on delete cascade`, so removing the auth user removes all of it.
       */
      DELETE: async ({ request }) => {
        const headers = corsHeaders(request);
        if (!headers) return Response.json({ error: "Origin not allowed." }, { status: 403 });

        const user = await getAuthenticatedUser(request);

        const parsed = accountDeleteSchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) {
          return Response.json(
            { error: "Confirm the deletion to continue." },
            { status: 400, headers },
          );
        }

        const { error } = await supabaseAdmin.auth.admin.deleteUser(user.id);
        if (error) {
          console.error("Could not delete account:", error);
          return Response.json(
            { error: "We couldn’t delete your account. Please try again." },
            { status: 500, headers },
          );
        }
        return Response.json({ deleted: true }, { headers });
      },
    },
  },
});
