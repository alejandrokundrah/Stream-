import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { pgTable, text, integer, timestamp, bigserial, unique, boolean } from "drizzle-orm/pg-core";

export const users = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  emailVerified: boolean("emailVerified").notNull(),
  image: text("image"),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull(),
});

export const watchlistItems = pgTable(
  "watchlist_items",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: text("user_id").notNull(),
    mediaId: text("media_id").notNull(),
    mediaType: text("media_type").notNull(),
    title: text("title").notNull(),
    posterPath: text("poster_path"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [unique().on(table.userId, table.mediaId, table.mediaType)],
);

export const viewingHistory = pgTable(
  "viewing_history",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: text("user_id").notNull(),
    mediaId: text("media_id").notNull(),
    mediaType: text("media_type").notNull(),
    title: text("title").notNull(),
    posterPath: text("poster_path"),
    progressSeconds: integer("progress_seconds").notNull(),
    durationSeconds: integer("duration_seconds"),
    lastWatchedAt: timestamp("last_watched_at", { withTimezone: true }).notNull(),
  },
  (table) => [unique().on(table.userId, table.mediaId, table.mediaType)],
);

export const pool = new Pool({ connectionString: process.env.DATABASE_URL });
export const db = drizzle(pool);
