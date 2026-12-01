import type { CreateNoteInput } from "@app/shared";
import { describe, expect, it } from "vitest";
import { AppError } from "../../lib/errors";
import { createEventBus, type DomainEvents } from "../../lib/events";
import type { NoteRecord, NotesRepository } from "./notes.repository";
import { createNotesService } from "./notes.service";

const FIXED_NOW = new Date("2026-01-02T03:04:05.000Z");

function createFakeRepository(): NotesRepository & { rows: NoteRecord[] } {
  const rows: NoteRecord[] = [];
  return {
    rows,
    async findPage({ skip, take }) {
      return { items: rows.slice(skip, skip + take), total: rows.length };
    },
    async findById(id) {
      return rows.find((row) => row.id === id) ?? null;
    },
    async create(input: CreateNoteInput) {
      const note: NoteRecord = {
        id: `00000000-0000-4000-8000-${String(rows.length + 1).padStart(12, "0")}`,
        title: input.title,
        body: input.body ?? null,
        createdAt: FIXED_NOW,
        updatedAt: FIXED_NOW,
      };
      rows.push(note);
      return note;
    },
    async delete(id) {
      const index = rows.findIndex((row) => row.id === id);
      if (index === -1) return false;
      rows.splice(index, 1);
      return true;
    },
  };
}

function setup() {
  const repository = createFakeRepository();
  const events = createEventBus<DomainEvents>();
  const emitted: DomainEvents["note.created"][] = [];
  events.on("note.created", (payload) => {
    emitted.push(payload);
  });
  const service = createNotesService({ repository, events, now: () => FIXED_NOW });
  return { repository, service, emitted };
}

const flushEvents = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("notes service", () => {
  it("creates a note and emits note.created", async () => {
    const { service, emitted } = setup();

    const note = await service.create({ title: "Hello", body: "World" });
    await flushEvents();

    expect(note.title).toBe("Hello");
    expect(emitted).toEqual([{ id: note.id, title: "Hello", occurredAt: FIXED_NOW.toISOString() }]);
  });

  it("stores a missing body as null", async () => {
    const { service } = setup();
    const note = await service.create({ title: "No body" });
    expect(note.body).toBeNull();
  });

  it("lists the requested page together with the total", async () => {
    const { service } = setup();
    for (const title of ["a", "b", "c"]) await service.create({ title });

    const result = await service.list({ page: 2, limit: 2 });

    expect(result.total).toBe(3);
    expect(result.items.map((n) => n.title)).toEqual(["c"]);
  });

  it("throws NOT_FOUND when the note does not exist", async () => {
    const { service } = setup();
    const error = await service.get("00000000-0000-4000-8000-000000000999").catch((e) => e);

    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ status: 404, code: "NOT_FOUND" });
  });

  it("deletes an existing note and rejects a second delete", async () => {
    const { service } = setup();
    const note = await service.create({ title: "Temp" });

    await service.remove(note.id);

    await expect(service.remove(note.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("does not fail the caller when a listener throws", async () => {
    const repository = createFakeRepository();
    const errors: unknown[] = [];
    const events = createEventBus<DomainEvents>((_event, error) => errors.push(error));
    events.on("note.created", () => {
      throw new Error("listener boom");
    });
    const service = createNotesService({ repository, events });

    await expect(service.create({ title: "ok" })).resolves.toMatchObject({ title: "ok" });
    await flushEvents();

    expect(errors).toHaveLength(1);
  });
});
