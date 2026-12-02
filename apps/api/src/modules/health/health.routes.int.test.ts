import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../../app";
import { loadConfig } from "../../config";
import { createPrismaClient } from "../../lib/db";
import { createLogger } from "../../lib/logger";

const config = loadConfig(process.env);
const prisma = createPrismaClient(config.DATABASE_URL);
const app = createApp({ config, logger: createLogger(config), prisma });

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

describe("API error envelope", () => {
  it("rejects malformed JSON with 400 BAD_REQUEST", async () => {
    const res = await request(app)
      .post("/api/v1/lessons")
      .set("Content-Type", "application/json")
      .send('{"tutorId": ')
      .expect(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
  });

  it("rejects a body over 100kb with 413 PAYLOAD_TOO_LARGE", async () => {
    const res = await request(app)
      .post("/api/v1/lessons")
      .send({ reason: "x".repeat(110_000) })
      .expect(413);
    expect(res.body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("returns 404 NOT_FOUND for an unknown route", async () => {
    const res = await request(app).get("/api/v1/nope").expect(404);
    expect(res.body.error).toMatchObject({ code: "NOT_FOUND", requestId: expect.any(String) });
  });
});
