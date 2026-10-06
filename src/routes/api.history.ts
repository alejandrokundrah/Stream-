import { createFileRoute } from "@tanstack/react-router";
import { desc, eq } from "drizzle-orm";
import { auth } from "../lib/auth";
import { db, viewingHistory } from "../lib/db";
import { historySchema } from "../lib/api-validation";

async function getUserId(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) throw new Response("Unauthorized", { status: 401 });
  return session.user.id;
}

export const Route = createFileRoute("/api/history")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const userId = await getUserId(request);
        const items = await db
          .select()
          .from(viewingHistory)
          .where(eq(viewingHistory.userId, userId))
          .orderBy(desc(viewingHistory.lastWatchedAt));
        return Response.json(items);
      },
      POST: async ({ request }) => {
        const userId = await getUserId(request);
        const parsed = historySchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return Response.json({ error: "Invalid title" }, { status: 400 });
        const body = parsed.data;
        const values = {
          userId,
          mediaId: body.mediaId,
          mediaType: body.mediaType,
          title: body.title,
          posterPath: body.posterPath ?? null,
          progressSeconds: Math.max(0, body.progressSeconds ?? 0),
          durationSeconds: body.durationSeconds ?? null,
          lastWatchedAt: new Date(),
        };
        const [item] = await db
          .insert(viewingHistory)
          .values(values)
          .onConflictDoUpdate({
            target: [viewingHistory.userId, viewingHistory.mediaId, viewingHistory.mediaType],
            set: { ...values },
          })
          .returning();
        return Response.json(item);
      },
    },
  },
});
