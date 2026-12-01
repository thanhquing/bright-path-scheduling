import type { CreateNoteInput } from "@app/shared";
import type { PrismaClient } from "../../lib/db";

/** Persisted note. Dates are `Date`; the routes serialize them to ISO strings. */
export interface NoteRecord {
  id: string;
  title: string;
  body: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface NotesRepository {
  findPage(params: { skip: number; take: number }): Promise<{ items: NoteRecord[]; total: number }>;
  findById(id: string): Promise<NoteRecord | null>;
  create(input: CreateNoteInput): Promise<NoteRecord>;
  /** Returns true when a row was deleted. */
  delete(id: string): Promise<boolean>;
}

export function createNotesRepository(prisma: PrismaClient): NotesRepository {
  return {
    async findPage({ skip, take }) {
      const [items, total] = await prisma.$transaction([
        prisma.note.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip, take }),
        prisma.note.count(),
      ]);
      return { items, total };
    },
    findById: (id) => prisma.note.findUnique({ where: { id } }),
    create: (input) =>
      prisma.note.create({ data: { title: input.title, body: input.body ?? null } }),
    async delete(id) {
      const { count } = await prisma.note.deleteMany({ where: { id } });
      return count > 0;
    },
  };
}
