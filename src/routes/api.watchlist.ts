import { createFileRoute } from "@tanstack/react-router";
import { and, desc, eq } from "drizzle-orm";
import { auth } from "../lib/auth";
import { db, watchlistItems } from "../lib/db";
import { watchlistCreateSchema, watchlistDeleteSchema } from "../lib/api-validation";

async function getUserId(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) throw new Response("Unauthorized", { status: 401 });
  return session.user.id;
}

export const Route = createFileRoute("/api/watchlist")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const userId = await getUserId(request);
        const items = await db
          .select()
          .from(watchlistItems)
          .where(eq(watchlistItems.userId, userId))
          .orderBy(desc(watchlistItems.createdAt));
        return Response.json(items);
      },
      POST: async ({ request }) => {
        const userId = await getUserId(request);
        const parsed = watchlistCreateSchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return Response.json({ error: "Invalid title" }, { status: 400 });
        const body = parsed.data;
        const [item] = await db
          .insert(watchlistItems)
          .values({
            userId,
            mediaId: body.mediaId,
            mediaType: body.mediaType,
            title: body.title,
            posterPath: body.posterPath ?? null,
            createdAt: new Date(),
          })
          .onConflictDoNothing()
          .returning();
        return Response.json(item ?? { saved: true }, { status: 201 });
      },
      DELETE: async ({ request }) => {
        const userId = await getUserId(request);
        const parsed = watchlistDeleteSchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return Response.json({ error: "Invalid title" }, { status: 400 });
        const body = parsed.data;
        await db
          .delete(watchlistItems)
          .where(
            and(
              eq(watchlistItems.userId, userId),
              eq(watchlistItems.mediaId, body.mediaId),
              eq(watchlistItems.mediaType, body.mediaType),
            ),
          );
        return Response.json({ removed: true });
      },
    },
  },
});
