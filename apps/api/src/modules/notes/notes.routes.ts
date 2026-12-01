import type { Note, Page } from "@app/shared";
import { createNoteSchema, noteIdParamSchema, paginationQuerySchema } from "@app/shared";
import { Router } from "express";
import { notFound } from "../../lib/errors";
import { parse } from "../../lib/http";
import type { NoteRecord } from "./notes.repository";
import type { NotesService } from "./notes.service";

function toDto(note: NoteRecord): Note {
  return {
    id: note.id,
    title: note.title,
    body: note.body,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
  };
}

/** A malformed id can never exist, so report it as 404 rather than a validation error. */
function parseId(params: unknown): string {
  const result = noteIdParamSchema.safeParse(params);
  if (!result.success) throw notFound("Note not found");
  return result.data.id;
}

export function createNotesRouter(service: NotesService): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    const query = parse(paginationQuerySchema, req.query);
    const { items, total } = await service.list(query);
    const body: Page<Note> = {
      data: items.map(toDto),
      page: query.page,
      limit: query.limit,
      total,
    };
    res.json(body);
  });

  router.post("/", async (req, res) => {
    const input = parse(createNoteSchema, req.body ?? {});
    const note = await service.create(input);
    res.status(201).json({ data: toDto(note) });
  });

  router.get("/:id", async (req, res) => {
    const note = await service.get(parseId(req.params));
    res.json({ data: toDto(note) });
  });

  router.delete("/:id", async (req, res) => {
    await service.remove(parseId(req.params));
    res.status(204).end();
  });

  return router;
}
