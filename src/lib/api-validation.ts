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

/** Deleting an account must be asked for explicitly: the body has to carry the confirmation word. */
export const accountDeleteSchema = z.object({ confirm: z.literal("DELETE") }).strict();

export const securityAlertSchema = z
  .object({
    event: z.enum([
      "sign_in",
      "sign_out",
      "profile_pin_created",
      "profile_pin_changed",
      "profile_pin_removed",
      "parental_pin_created",
      "parental_pin_changed",
      "parental_pin_removed",
    ]),
    profileId: z.string().uuid().optional(),
  })
  .strict();
