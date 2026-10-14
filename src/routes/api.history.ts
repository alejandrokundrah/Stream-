import { createFileRoute } from "@tanstack/react-router";
import { getAuthenticatedUser } from "../lib/auth";
import { supabaseAdmin } from "../lib/supabase.server";
import { historySchema } from "../lib/api-validation";

async function getUserId(request: Request) {
  const user = await getAuthenticatedUser(request);
  return user.id;
}

async function getActiveProfileId(userId: string): Promise<string> {
  // Get the most recently active profile for this user
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .eq("user_id", userId)
    .order("last_active_at", { ascending: false })
    .limit(1)
    .single();
  if (error || !data) {
    // Fallback to first profile if no active profile
    const { data: profiles } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("user_id", userId)
      .limit(1)
    if (!profiles?.[0]) throw new Response("No profile found", { status: 404 });
    return profiles[0].id;
  }
  return data.id;
}

export const Route = createFileRoute("/api/history")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const userId = await getUserId(request);
        const profileId = await getActiveProfileId(userId);
        const { data, error } = await supabaseAdmin
          .from("viewing_history")
          .select()
          .eq("profile_id", profileId)
          .order("last_watched_at", { ascending: false });
        if (error) return Response.json({ error: error.message }, { status: 500 });
        return Response.json(data ?? []);
      },
      POST: async ({ request }) => {
        const userId = await getUserId(request);
        const profileId = await getActiveProfileId(userId);
        const parsed = historySchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return Response.json({ error: "Invalid title" }, { status: 400 });
        const body = parsed.data;
        const values = {
          profile_id: profileId,
          content_id: body.mediaId,
          media_type: body.mediaType,
          title: body.title,
          poster_path: body.posterPath ?? null,
          progress_seconds: Math.max(0, body.progressSeconds ?? 0),
          duration_seconds: body.durationSeconds ?? null,
          last_watched_at: new Date().toISOString(),
        };
        const { data, error } = await supabaseAdmin
          .from("viewing_history")
          .upsert(
            values,
            { onConflict: "profile_id,content_id,media_type" },
          )
          .select()
          .single();
        if (error) return Response.json({ error: error.message }, { status: 500 });
        return Response.json(data);
      },
    },
  },
});
