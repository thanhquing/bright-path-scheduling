import type { CreateNoteInput, PaginationQuery } from "@app/shared";
import { notFound } from "../../lib/errors";
import type { EventBus } from "../../lib/events";
import type { NoteRecord, NotesRepository } from "./notes.repository";

export interface NotesService {
  list(query: PaginationQuery): Promise<{ items: NoteRecord[]; total: number }>;
  get(id: string): Promise<NoteRecord>;
  create(input: CreateNoteInput): Promise<NoteRecord>;
  remove(id: string): Promise<void>;
}

export function createNotesService(deps: {
  repository: NotesRepository;
  events: EventBus;
  now?: () => Date;
}): NotesService {
  const { repository, events, now = () => new Date() } = deps;

  return {
    list: ({ page, limit }) => repository.findPage({ skip: (page - 1) * limit, take: limit }),

    async get(id) {
      const note = await repository.findById(id);
      if (!note) throw notFound("Note not found");
      return note;
    },

    async create(input) {
      const note = await repository.create(input);
      events.emit("note.created", {
        id: note.id,
        title: note.title,
        occurredAt: now().toISOString(),
      });
      return note;
    },

    async remove(id) {
      const deleted = await repository.delete(id);
      if (!deleted) throw notFound("Note not found");
    },
  };
}
