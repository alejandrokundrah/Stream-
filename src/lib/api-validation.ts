import { z } from "zod";

const mediaType = z.enum(["movie", "tv"]);
const mediaId = z.string().trim().min(1).max(32).regex(/^\d+$/);
const title = z.string().trim().min(1).max(300);
const posterPath = z.string().trim().max(500).nullable().optional();

export const watchlistCreateSchema = z.object({ mediaId, mediaType, title, posterPath }).strict();
export const watchlistDeleteSchema = z.object({ mediaId, mediaType }).strict();
export const historySchema = z
  .object({
    mediaId,
    mediaType,
    title,
    posterPath,
    progressSeconds: z.number().int().min(0).max(86_400_000).optional(),
    durationSeconds: z.number().int().min(0).max(86_400_000).nullable().optional(),
  })
  .strict();
