import type { DaySchedule, Lesson } from "@app/shared";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app";
import { loadConfig } from "../../config";
import { createPrismaClient } from "../../lib/db";
import { createLogger } from "../../lib/logger";

// Pinned clock: Thu 5 Mar 2026 17:00 Da Nang (after the cut-off for Fri 6 Mar).
const config = loadConfig({ ...process.env, APP_NOW: "2026-03-05T17:00:00+07:00" });
const prisma = createPrismaClient(config.DATABASE_URL);
const app = createApp({ config, logger: createLogger(config), prisma });

const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
let ids: {
  t1: string;
  t2: string;
  r1: string;
  r2: string;
  r3: string;
  chau: string;
  long: string;
  ha: string;
};

beforeEach(async () => {
  await prisma.$executeRaw`TRUNCATE lesson_changes, lesson_students, lessons, students, rooms, tutors CASCADE`;
  const [t1, t2] = await Promise.all([
    prisma.tutor.create({ data: { code: "T1", name: "Ngoc Anh", subject: "Maths" } }),
    prisma.tutor.create({ data: { code: "T2", name: "Pham Duc", subject: "English" } }),
  ]);
  const [r1, r2, r3] = await Promise.all(
    ["R1", "R2", "R3"].map((code) => prisma.room.create({ data: { code } })),
  );
  const [chau, long, ha] = await Promise.all(
    ["Le Minh Chau", "Tran Bao Long", "Nguyen Thi Ha"].map((fullName) =>
      prisma.student.create({ data: { fullName } }),
    ),
  );
  ids = {
    t1: t1.id,
    t2: t2.id,
    r1: (r1 as { id: string }).id,
    r2: (r2 as { id: string }).id,
    r3: (r3 as { id: string }).id,
    chau: (chau as { id: string }).id,
    long: (long as { id: string }).id,
    ha: (ha as { id: string }).id,
  };
});

afterAll(async () => {
  await prisma.$disconnect();
});

const book = (overrides: Record<string, unknown> = {}) =>
  request(app)
    .post("/api/v1/lessons")
    .send({
      tutorId: ids.t1,
      roomId: ids.r1,
      studentIds: [ids.chau],
      date: "2026-03-07",
      startTime: "09:00",
      durationMin: 60,
      ...overrides,
    });

describe("POST /api/v1/lessons", () => {
  it("books a free slot and returns 201 with the lesson", async () => {
    const res = await book().expect(201);
    const lesson = res.body.data as Lesson;
    expect(lesson).toMatchObject({
      date: "2026-03-07",
      startTime: "09:00",
      endTime: "10:00",
      status: "booked",
      revision: 1,
      room: { code: "R1" },
      tutor: { name: "Ngoc Anh" },
      students: [{ fullName: "Le Minh Chau" }],
    });
  });

  it("refuses a student booked into two places at once with 409 and the reason", async () => {
    await book().expect(201);
    const res = await book({ tutorId: ids.t2, roomId: ids.r2, startTime: "09:30" }).expect(409);
    expect(res.body.error).toMatchObject({
      code: "CONFLICT",
      details: [
        {
          rule: "STUDENT_BUSY",
          message: "Le Minh Chau already has a lesson 09:00–10:00 (R1, Ngoc Anh)",
        },
      ],
    });
    expect(res.body.error.requestId).toEqual(expect.any(String));
  });

  it("refuses a busy room and a busy tutor", async () => {
    await book().expect(201);
    const room = await book({ tutorId: ids.t2, studentIds: [ids.long] }).expect(409);
    expect(room.body.error.details.map((d: { rule: string }) => d.rule)).toEqual(["ROOM_BUSY"]);
    const tutor = await book({ roomId: ids.r2, studentIds: [ids.long] }).expect(409);
    expect(tutor.body.error.details.map((d: { rule: string }) => d.rule)).toEqual(["TUTOR_BUSY"]);
  });

  it("books an exam pair as one lesson with two students", async () => {
    const res = await book({ studentIds: [ids.long, ids.ha], durationMin: 90 }).expect(201);
    expect(res.body.data.students).toHaveLength(2);
  });

  it("refuses a seventh lesson for one tutor on one day", async () => {
    const students = await Promise.all(
      Array.from({ length: 7 }, (_, i) =>
        prisma.student.create({ data: { fullName: `Student ${i}` } }),
      ),
    );
    for (const [i, student] of students.slice(0, 6).entries()) {
      await book({
        studentIds: [student.id],
        startTime: `${String(9 + i * 2).padStart(2, "0")}:00`,
      }).expect(201);
    }
    const res = await book({ studentIds: [students[6]?.id], startTime: "10:00" }).expect(409);
    expect(res.body.error.details).toEqual([
      expect.objectContaining({
        rule: "TUTOR_DAY_FULL",
        message: "Ngoc Anh already has 6 lessons on 2026-03-07 (limit 6)",
      }),
    ]);
  });

  it("refuses Mondays and lessons outside opening hours", async () => {
    const monday = await book({ date: "2026-03-09", startTime: "10:00" }).expect(409);
    expect(monday.body.error.details[0].rule).toBe("CLOSED_DAY");
    const late = await book({ startTime: "21:00" }).expect(409);
    expect(late.body.error.details[0].rule).toBe("OUTSIDE_HOURS");
  });

  it("rejects invalid input with 422 field details", async () => {
    const res = await book({ durationMin: 45, startTime: "9am", studentIds: [] }).expect(422);
    const paths = res.body.error.details.map((d: { path: string }) => d.path).sort();
    expect(paths).toEqual(["durationMin", "startTime", "studentIds"]);
  });

  it("returns 404 for an unknown tutor", async () => {
    const res = await book({ tutorId: UNKNOWN_ID }).expect(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("lets a cancelled lesson's slot be booked again but not a no-show's", async () => {
    const first = await book().expect(201);
    await prisma.lesson.update({ where: { id: first.body.data.id }, data: { status: "no_show" } });
    await book({ tutorId: ids.t2, roomId: ids.r2 }).expect(409);
    await prisma.lesson.update({
      where: { id: first.body.data.id },
      data: { status: "cancelled" },
    });
    await book({ tutorId: ids.t2, roomId: ids.r2 }).expect(201);
  });
});

describe("POST /api/v1/lessons/:id/move", () => {
  it("moves a lesson after the cut-off and shows it as a change on the day view", async () => {
    const created = await book({ date: "2026-03-06" }).expect(201);
    const moved = await request(app)
      .post(`/api/v1/lessons/${created.body.data.id}/move`)
      .send({ date: "2026-03-06", startTime: "14:30", roomId: ids.r3, reason: "family asked" })
      .expect(200);
    expect(moved.body.data).toMatchObject({
      startTime: "14:30",
      room: { code: "R3" },
      revision: 2,
    });

    const day = await request(app).get("/api/v1/schedule?date=2026-03-06").expect(200);
    const lesson = (day.body.data as DaySchedule).lessons[0];
    expect(lesson?.changesAfterCutoff.map((c) => c.kind)).toEqual(["booked", "moved"]);
    expect(lesson?.changesAfterCutoff[1]).toMatchObject({
      before: { startTime: "09:00", roomCode: "R1" },
      after: { startTime: "14:30", roomCode: "R3" },
      reason: "family asked",
    });
  });

  it("does not mark a move as post-cut-off when the day is not final yet", async () => {
    const created = await book({ date: "2026-03-07" }).expect(201);
    const res = await request(app)
      .post(`/api/v1/lessons/${created.body.data.id}/move`)
      .send({ date: "2026-03-07", startTime: "11:00", reason: "later" })
      .expect(200);
    expect(res.body.data.changesAfterCutoff).toEqual([]);
  });

  it("refuses a move that clashes and leaves the lesson unchanged", async () => {
    await book({
      tutorId: ids.t2,
      roomId: ids.r2,
      studentIds: [ids.long],
      startTime: "11:00",
    }).expect(201);
    const mine = await book().expect(201);
    const res = await request(app)
      .post(`/api/v1/lessons/${mine.body.data.id}/move`)
      .send({ date: "2026-03-07", startTime: "11:00", roomId: ids.r2, reason: "x" })
      .expect(409);
    expect(res.body.error.details.map((d: { rule: string }) => d.rule)).toEqual(["ROOM_BUSY"]);
    const unchanged = await prisma.lesson.findUnique({ where: { id: mine.body.data.id } });
    expect(unchanged?.revision).toBe(1);
  });

  it("requires a reason and returns 404 for an unknown or malformed id", async () => {
    const created = await book().expect(201);
    await request(app)
      .post(`/api/v1/lessons/${created.body.data.id}/move`)
      .send({ date: "2026-03-07", startTime: "11:00" })
      .expect(422);
    await request(app)
      .post(`/api/v1/lessons/${UNKNOWN_ID}/move`)
      .send({ date: "2026-03-07", startTime: "11:00", reason: "x" })
      .expect(404);
    await request(app).post("/api/v1/lessons/not-a-uuid/move").send({}).expect(404);
  });
});

describe("GET /api/v1/schedule", () => {
  it("defaults to the pinned today", async () => {
    const res = await request(app).get("/api/v1/schedule").expect(200);
    expect(res.body.data).toMatchObject({
      date: "2026-03-05",
      now: "2026-03-05T17:00",
      isFinal: true,
    });
    expect(res.body.data.rooms.map((r: { code: string }) => r.code)).toEqual(["R1", "R2", "R3"]);
  });

  it("rejects a malformed date with 422", async () => {
    await request(app).get("/api/v1/schedule?date=06-03-2026").expect(422);
  });
});

describe("database rules (bypassing the application)", () => {
  const insertLesson = (roomId: string, tutorId: string, startsAt: string) =>
    prisma.$executeRaw`INSERT INTO lessons (tutor_id, room_id, starts_at, duration_min)
      VALUES (${tutorId}::uuid, ${roomId}::uuid, ${startsAt}::timestamp, 60)`;
  const insertExemptLesson = (roomId: string, tutorId: string, startsAt: string) =>
    prisma.$executeRaw`INSERT INTO lessons (tutor_id, room_id, starts_at, duration_min, exempt_from_rules, import_issue)
      VALUES (${tutorId}::uuid, ${roomId}::uuid, ${startsAt}::timestamp, 60, true, 'kept from the export')`;

  it("rejects an overlapping room or tutor even without the service", async () => {
    await insertLesson(ids.r1, ids.t1, "2026-03-07 09:00");
    await expect(insertLesson(ids.r1, ids.t2, "2026-03-07 09:30")).rejects.toThrow(
      /lessons_room_free/,
    );
    await expect(insertLesson(ids.r2, ids.t1, "2026-03-07 09:30")).rejects.toThrow(
      /lessons_tutor_free/,
    );
  });

  it("rejects a student in two lessons, including when a lesson is moved onto the other", async () => {
    const a = await book().expect(201);
    const b = await book({ tutorId: ids.t2, roomId: ids.r2, startTime: "11:00" }).expect(201);
    await expect(
      prisma.lesson.update({
        where: { id: b.body.data.id },
        data: { startsAt: new Date("2026-03-07T09:30:00Z") },
      }),
    ).rejects.toThrow();
    expect(a.body.data.id).not.toBe(b.body.data.id);
  });

  it("rejects a Monday unless the row is an exempted import with a reason", async () => {
    await expect(insertLesson(ids.r1, ids.t1, "2026-03-09 10:00")).rejects.toThrow(
      /lessons_open_day/,
    );
    await insertExemptLesson(ids.r1, ids.t1, "2026-03-09 10:00");
  });

  it("still has every rule constraint (guards against a migration dropping one)", async () => {
    const rows = await prisma.$queryRaw<{ conname: string }[]>`
      SELECT conname FROM pg_constraint WHERE conrelid IN ('lessons'::regclass, 'lesson_students'::regclass)`;
    const names = rows.map((r) => r.conname);
    for (const expected of [
      "lessons_room_free",
      "lessons_tutor_free",
      "lessons_open_day",
      "lessons_opening_hours",
      "lessons_duration_check",
      "lessons_exemption_has_reason",
      "lesson_students_student_free",
      "lesson_students_lesson_slot_fkey",
      "lesson_students_seat_check",
    ]) {
      expect(names).toContain(expected);
    }
  });
});
