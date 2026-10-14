import { createFileRoute } from "@tanstack/react-router";
import { getAuthenticatedUser } from "../lib/auth";
import { securityAlertSchema } from "../lib/api-validation";
import { supabaseAdmin } from "../lib/supabase.server";

const ALERTS: Record<
  (typeof securityAlertSchema)["_output"]["event"],
  { subject: string; message: (profileName?: string) => string }
> = {
  sign_in: {
    subject: "New sign-in to your STREAM+ account",
    message: () => "A sign-in to your STREAM+ account was just completed.",
  },
  sign_out: {
    subject: "You signed out of STREAM+",
    message: () => "Your STREAM+ account was just signed out on a device.",
  },
  profile_pin_created: {
    subject: "A profile PIN was created",
    message: (name) => `A PIN was created for the ${name ?? "selected"} profile.`,
  },
  profile_pin_changed: {
    subject: "A profile PIN was changed",
    message: (name) => `The PIN for the ${name ?? "selected"} profile was changed.`,
  },
  profile_pin_removed: {
    subject: "A profile PIN was removed",
    message: (name) => `The PIN for the ${name ?? "selected"} profile was removed.`,
  },
  parental_pin_created: {
    subject: "A parental PIN was created",
    message: () => "A parental PIN was created for your STREAM+ account.",
  },
  parental_pin_changed: {
    subject: "Your parental PIN was changed",
    message: () => "The parental PIN for your STREAM+ account was changed.",
  },
  parental_pin_removed: {
    subject: "Your parental PIN was removed",
    message: () => "The parental PIN for your STREAM+ account was removed.",
  },
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character] ?? character;
  });
}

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
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    Vary: "Origin",
  };
}

export const Route = createFileRoute("/api/security-alert")({
  server: {
    handlers: {
      OPTIONS: async ({ request }) => {
        const headers = corsHeaders(request);
        if (!headers) return new Response(null, { status: 403 });
        return new Response(null, { status: 204, headers });
      },
      POST: async ({ request }) => {
        const headers = corsHeaders(request);
        if (!headers) return Response.json({ error: "Origin not allowed." }, { status: 403 });
        const apiKey = process.env.RESEND_API_KEY;
        const from = process.env.RESEND_FROM_EMAIL;
        if (!apiKey || !from) {
          console.error("RESEND_API_KEY and RESEND_FROM_EMAIL must be configured on the server.");
          return Response.json(
            { error: "Email delivery is not configured." },
            { status: 503, headers },
          );
        }

        const user = await getAuthenticatedUser(request);
        if (!user.email) {
          return Response.json(
            { error: "No email address is attached to this account." },
            { status: 400, headers },
          );
        }

        const parsed = securityAlertSchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) {
          return Response.json({ error: "Invalid security alert." }, { status: 400, headers });
        }
        const { event, profileId } = parsed.data;
        let profileName: string | undefined;

        if (event.startsWith("profile_pin_")) {
          if (!profileId) {
            return Response.json(
              { error: "A profile is required for this alert." },
              { status: 400, headers },
            );
          }
          const { data: profile, error } = await supabaseAdmin
            .from("profiles")
            .select("name")
            .eq("id", profileId)
            .eq("user_id", user.id)
            .maybeSingle();
          if (error) {
            console.error("Could not validate security-alert profile:", error);
            return Response.json(
              { error: "Could not validate the profile." },
              { status: 500, headers },
            );
          }
          if (!profile)
            return Response.json({ error: "Profile not found." }, { status: 404, headers });
          profileName = profile.name;
        } else if (profileId) {
          return Response.json(
            { error: "This alert does not accept a profile." },
            { status: 400, headers },
          );
        }

        if (event !== "sign_out") {
          const { data: allowed, error: throttleError } = await supabaseAdmin.rpc(
            "claim_security_email_slot",
            { p_user_id: user.id, p_event_type: event },
          );
          if (throttleError) {
            console.error("Could not check security-email cooldown:", throttleError);
            return Response.json(
              { error: "Could not queue the security alert." },
              { status: 500, headers },
            );
          }
          if (!allowed) return Response.json({ sent: false, reason: "cooldown" }, { headers });
        }

        const alert = ALERTS[event];
        const message = alert.message(profileName);
        let result: Response;
        try {
          result = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from,
              to: [user.email],
              subject: alert.subject,
              text: `${message}\n\nIf you did not make this change, secure your STREAM+ account.`,
              html: `<p>${escapeHtml(message)}</p><p>If you did not make this change, secure your STREAM+ account.</p>`,
            }),
          });
        } catch (error) {
          console.error("Could not reach Resend for a security alert:", error);
          return Response.json({ error: "Email delivery failed." }, { status: 502, headers });
        }
        if (!result.ok) {
          console.error("Resend rejected a security alert:", result.status, await result.text());
          return Response.json({ error: "Email delivery failed." }, { status: 502, headers });
        }
        return Response.json({ sent: true }, { headers });
      },
    },
  },
});
