import { z } from "zod";

export const NOTE_TITLE_MAX = 120;
export const NOTE_BODY_MAX = 2000;

/** Input for `POST /api/v1/notes`. */
export const createNoteSchema = z.object({
  title: z
    .string({ error: "Title is required" })
    .trim()
    .min(1, "Title is required")
    .max(NOTE_TITLE_MAX, `Title must be at most ${NOTE_TITLE_MAX} characters`),
  body: z
    .string()
    .max(NOTE_BODY_MAX, `Body must be at most ${NOTE_BODY_MAX} characters`)
    .optional(),
});

export type CreateNoteInput = z.infer<typeof createNoteSchema>;

/** A note as returned by the API (timestamps are ISO-8601 UTC strings). */
export const noteSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  body: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type Note = z.infer<typeof noteSchema>;

export const noteResponseSchema = z.object({ data: noteSchema });

export const noteListResponseSchema = z.object({
  data: z.array(noteSchema),
  page: z.number().int(),
  limit: z.number().int(),
  total: z.number().int(),
});

export const noteIdParamSchema = z.object({ id: z.uuid() });
