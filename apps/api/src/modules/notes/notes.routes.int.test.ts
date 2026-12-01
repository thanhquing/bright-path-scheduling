import type { Note } from "@app/shared";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app";
import { loadConfig } from "../../config";
import { createPrismaClient } from "../../lib/db";
import { createLogger } from "../../lib/logger";

const config = loadConfig(process.env);
const prisma = createPrismaClient(config.DATABASE_URL);
const app = createApp({ config, logger: createLogger(config), prisma });

const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

beforeAll(async () => {
  // Fails fast with a readable message when the test DB is missing or not migrated.
  await prisma.note.count();
});

beforeEach(async () => {
  await prisma.note.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("GET /api/health", () => {
  it("reports liveness", async () => {
    await request(app).get("/api/health/live").expect(200, { status: "ok" });
  });

  it("reports readiness when the database is reachable", async () => {
    const res = await request(app).get("/api/health/ready").expect(200);
    expect(res.body).toEqual({ status: "ok", checks: { database: "ok" } });
  });
});

describe("POST /api/v1/notes", () => {
  it("creates a note and returns 201 with the note", async () => {
    const res = await request(app)
      .post("/api/v1/notes")
      .send({ title: "  First note  ", body: "Hello" })
      .expect(201);

    const note = res.body.data as Note;
    expect(note).toMatchObject({ title: "First note", body: "Hello" });
    expect(note.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(new Date(note.createdAt).toISOString()).toBe(note.createdAt);
  });

  it("rejects an empty title with 422 and field details", async () => {
    const res = await request(app).post("/api/v1/notes").send({ title: "   " }).expect(422);

    expect(res.body.error).toMatchObject({
      code: "VALIDATION_ERROR",
      details: [{ path: "title", message: "Title is required" }],
    });
    expect(res.body.error.requestId).toEqual(expect.any(String));
  });

  it("rejects a title longer than 120 chars with 422", async () => {
    const res = await request(app)
      .post("/api/v1/notes")
      .send({ title: "x".repeat(121) })
      .expect(422);
    expect(res.body.error.details[0].path).toBe("title");
  });

  it("rejects malformed JSON with 400 BAD_REQUEST", async () => {
    const res = await request(app)
      .post("/api/v1/notes")
      .set("Content-Type", "application/json")
      .send('{"title": ')
      .expect(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
  });

  it("rejects a body over 100kb with 413 PAYLOAD_TOO_LARGE", async () => {
    const res = await request(app)
      .post("/api/v1/notes")
      .send({ title: "big", body: "x".repeat(110_000) })
      .expect(413);
    expect(res.body.error.code).toBe("PAYLOAD_TOO_LARGE");
    expect(res.body.error.requestId).toBeTruthy();
  });
});

describe("GET /api/v1/notes", () => {
  it("returns an empty page when there are no notes", async () => {
    const res = await request(app).get("/api/v1/notes").expect(200);
    expect(res.body).toEqual({ data: [], page: 1, limit: 20, total: 0 });
  });

  it("paginates newest first", async () => {
    for (const title of ["one", "two", "three"]) {
      await request(app).post("/api/v1/notes").send({ title }).expect(201);
    }

    const first = await request(app).get("/api/v1/notes?page=1&limit=2").expect(200);
    const second = await request(app).get("/api/v1/notes?page=2&limit=2").expect(200);

    expect(first.body).toMatchObject({ page: 1, limit: 2, total: 3 });
    expect(first.body.data.map((n: Note) => n.title)).toEqual(["three", "two"]);
    expect(second.body.data.map((n: Note) => n.title)).toEqual(["one"]);
  });

  it("rejects limit above 100 with 422", async () => {
    const res = await request(app).get("/api/v1/notes?limit=101").expect(422);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("GET and DELETE /api/v1/notes/:id", () => {
  it("returns a created note by id", async () => {
    const created = await request(app).post("/api/v1/notes").send({ title: "Find me" });

    const res = await request(app).get(`/api/v1/notes/${created.body.data.id}`).expect(200);

    expect(res.body.data.title).toBe("Find me");
  });

  it("returns 404 for an unknown id", async () => {
    const res = await request(app).get(`/api/v1/notes/${UNKNOWN_ID}`).expect(404);
    expect(res.body.error).toMatchObject({ code: "NOT_FOUND" });
  });

  it("returns 404 for an id that is not a UUID", async () => {
    await request(app).get("/api/v1/notes/not-a-uuid").expect(404);
  });

  it("deletes a note with 204 and then returns 404", async () => {
    const created = await request(app).post("/api/v1/notes").send({ title: "Delete me" });
    const id = created.body.data.id;

    await request(app).delete(`/api/v1/notes/${id}`).expect(204);
    await request(app).get(`/api/v1/notes/${id}`).expect(404);
    await request(app).delete(`/api/v1/notes/${id}`).expect(404);
  });
});

describe("cross-cutting behavior", () => {
  it("returns 404 with the error shape for an unknown route", async () => {
    const res = await request(app).get("/api/nope").expect(404);
    expect(res.body.error).toMatchObject({ code: "NOT_FOUND" });
  });

  it("echoes an incoming x-request-id in the header and in error bodies", async () => {
    const res = await request(app).get("/api/nope").set("x-request-id", "trace-123").expect(404);
    expect(res.headers["x-request-id"]).toBe("trace-123");
    expect(res.body.error.requestId).toBe("trace-123");
  });

  it("generates a request id when none is sent", async () => {
    const res = await request(app).get("/api/v1/notes").expect(200);
    expect(res.headers["x-request-id"]).toEqual(expect.any(String));
  });

  it("sets security headers", async () => {
    const res = await request(app).get("/api/health/live");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
});
