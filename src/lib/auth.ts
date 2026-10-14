import { supabaseAdmin } from "./supabase.server";

/**
 * Server-side helpers for Supabase Auth.
 *
 * The Supabase client verifies the JWT and RLS policies enforce per-user access,
 * so the only server-side thing we need is a way to resolve the authenticated user
 * from a request's cookies and to mint an admin-scoped client for privileged writes.
 */
export async function getAuthenticatedUser(request: Request) {
  const authHeader = request.headers.get("authorization");
  const token = authHeader?.replace(/^Bearer\s+/i, "").trim();

  if (token) {
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data.user) {
      throw new Response("Unauthorized", { status: 401 });
    }
    return data.user;
  }

  // Fall back to the session cookie set by the Supabase client.
  const cookieHeader = request.headers.get("cookie") ?? "";
  const cookies = Object.fromEntries(
    cookieHeader
      .split(";")
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => {
        const [key, ...rest] = entry.split("=");
        return [key, decodeURIComponent(rest.join("="))];
      }),
  );
  const accessToken =
    cookies["sb-iamdutugfzastvziepah-auth-token"] ??
    cookies["supabase-auth-token"];

  if (!accessToken) {
    throw new Response("Unauthorized", { status: 401 });
  }

  try {
    const parsed = JSON.parse(accessToken) as { access_token?: string };
    if (!parsed?.access_token) throw new Error("no token");
    const { data, error } = await supabaseAdmin.auth.getUser(parsed.access_token);
    if (error || !data.user) throw new Error("invalid token");
    return data.user;
  } catch {
    throw new Response("Unauthorized", { status: 401 });
  }
}

export async function requireUserId(request: Request): Promise<string> {
  const user = await getAuthenticatedUser(request);
  return user.id;
}