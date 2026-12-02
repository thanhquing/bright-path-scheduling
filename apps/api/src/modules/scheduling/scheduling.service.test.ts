import type { Room, Student, Tutor } from "@app/shared";
import { describe, expect, it } from "vitest";
import { AppError } from "../../lib/errors";
import { createEventBus } from "../../lib/events";
import type { DirectoryService } from "../directory/directory.service";
import type {
  LessonRecord,
  NewLessonChange,
  SchedulingRepository,
  SchedulingTx,
} from "./scheduling.repository";
import { createSchedulingService } from "./scheduling.service";

// Thu 5 Mar 2026 17:00 in Da Nang: after the cut-off for Fri 6 Mar, before the one for Sat 7 Mar.
const NOW = new Date("2026-03-05T10:00:00Z");

const tutors: Tutor[] = [
  { id: "t1", code: "T1", name: "Ngoc Anh", subject: "Maths" },
  { id: "t2", code: "T2", name: "Pham Duc", subject: "English" },
];
const rooms: Room[] = [
  { id: "r1", code: "R1" },
  { id: "r2", code: "R2" },
];
const students: Student[] = [
  { id: "s1", fullName: "Le Minh Chau" },
  { id: "s2", fullName: "Tran Bao Long" },
];

const directory: DirectoryService = {
  listTutors: async () => ({ items: tutors, total: tutors.length }),
  listRooms: async () => ({ items: rooms, total: rooms.length }),
  listStudents: async () => ({ items: students, total: students.length }),
  allRooms: async () => rooms,
  getTutor: async (id) =>
    tutors.find((t) => t.id === id) ??
    Promise.reject(new AppError(404, "NOT_FOUND", "Tutor not found")),
  getRoom: async (id) =>
    rooms.find((r) => r.id === id) ??
    Promise.reject(new AppError(404, "NOT_FOUND", "Room not found")),
  getStudents: async (ids) => ids.map((id) => students.find((s) => s.id === id) as Student),
};

function createFakeRepository() {
  const lessons: LessonRecord[] = [];
  const changes: NewLessonChange[] = [];
  const locked: string[][] = [];
  const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

  const tx: SchedulingTx = {
    findLesson: async (id) => lessons.find((l) => l.id === id) ?? null,
    activeLessonsOn: async (date) =>
      lessons
        .filter((l) => l.slot.date === date && l.status !== "cancelled")
        .map((l) => ({
          id: l.id,
          label: l.id,
          tutorId: l.tutor.id,
          tutorName: l.tutor.name,
          roomId: l.room.id,
          roomCode: l.room.code,
          studentIds: l.students.map((s) => s.id),
          slot: l.slot,
        })),
    async createLesson({ tutorId, roomId, studentIds, slot }) {
      const id = `lesson-${lessons.length + 1}`;
      lessons.push({
        id,
        sourceRef: null,
        slot,
        status: "booked",
        note: null,
        importIssue: null,
        revision: 1,
        tutor: tutors.find((t) => t.id === tutorId) as Tutor,
        room: rooms.find((r) => r.id === roomId) as Room,
        students: studentIds.map((sid) => students.find((s) => s.id === sid) as Student),
        changesAfterCutoff: [],
      });
      return id;
    },
    async moveLesson(id, move) {
      const lesson = lessons.find((l) => l.id === id) as LessonRecord;
      lesson.slot = move.slot;
      lesson.revision = move.revision;
      lesson.tutor = tutors.find((t) => t.id === move.tutorId) as Tutor;
      lesson.room = rooms.find((r) => r.id === move.roomId) as Room;
    },
    async appendChange(change) {
      changes.push(change);
    },
  };

  const repository: SchedulingRepository = {
    findLesson: tx.findLesson,
    lessonsOn: async (date) => lessons.filter((l) => l.slot.date === date),
    async withTutorsLocked(tutorIds, work) {
      locked.push(tutorIds);
      return work(tx);
    },
  };

  const add = (
    tutorId: string,
    roomId: string,
    studentIds: string[],
    date: string,
    start: string,
  ) =>
    tx.createLesson({
      tutorId,
      roomId,
      studentIds,
      slot: { date, startMin: minutes(start), durationMin: 60 },
    });

  return { repository, lessons, changes, locked, add };
}

function setup() {
  const fake = createFakeRepository();
  const service = createSchedulingService({
    repository: fake.repository,
    directory,
    events: createEventBus(),
    now: () => NOW,
  });
  return { service, ...fake };
}

async function refusal(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AppError);
  return error as AppError;
}

const booking = {
  tutorId: "t2",
  roomId: "r2",
  studentIds: ["s1"],
  date: "2026-03-07",
  startTime: "10:00",
  durationMin: 60 as const,
};

describe("SchedulingService.book", () => {
  it("books a free slot, locks the tutor and records a 'booked' change before the cut-off", async () => {
    const { service, changes, locked } = setup();
    const lesson = await service.book(booking);

    expect(lesson.slot).toEqual({ date: "2026-03-07", startMin: 600, durationMin: 60 });
    expect(locked).toEqual([["t2"]]);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ kind: "booked", before: null, afterCutoff: false });
  });

  it("refuses with 409 and every reason when the student and room are busy", async () => {
    const { service, add } = setup();
    await add("t1", "r2", ["s1"], "2026-03-07", "10:30");

    const error = await refusal(service.book(booking));
    expect(error.status).toBe(409);
    expect(error.details?.map((d) => ("rule" in d ? d.rule : d.path))).toEqual([
      "STUDENT_BUSY",
      "ROOM_BUSY",
    ]);
  });

  it("books an exam pair as one lesson with two students", async () => {
    const { service } = setup();
    const lesson = await service.book({ ...booking, studentIds: ["s1", "s2"] });
    expect(lesson.students.map((s) => s.fullName)).toEqual(["Le Minh Chau", "Tran Bao Long"]);
  });

  it("marks a booking for a day already past its cut-off as a post-cut-off change", async () => {
    const { service, changes } = setup();
    await service.book({ ...booking, date: "2026-03-06" });
    expect(changes[0]?.afterCutoff).toBe(true);
  });

  it("refuses a booking in the past", async () => {
    const { service } = setup();
    const error = await refusal(
      service.book({ ...booking, date: "2026-03-05", startTime: "16:00" }),
    );
    expect(error.details).toEqual([
      { rule: "IN_THE_PAST", message: "That time has already passed" },
    ]);
  });
});

describe("SchedulingService.move", () => {
  it("moves a lesson, bumps its revision and records before/after with the reason", async () => {
    const { service, add, changes } = setup();
    const id = await add("t1", "r1", ["s1"], "2026-03-06", "09:00");

    const moved = await service.move(id, {
      date: "2026-03-06",
      startTime: "14:30",
      roomId: "r2",
      reason: "family asked",
    });

    expect(moved.revision).toBe(2);
    expect(moved.room.code).toBe("R2");
    expect(changes.at(-1)).toMatchObject({
      kind: "moved",
      afterCutoff: true,
      reason: "family asked",
      before: { startTime: "09:00", roomCode: "R1", tutorName: "Ngoc Anh" },
      after: { startTime: "14:30", roomCode: "R2", tutorName: "Ngoc Anh" },
    });
  });

  it("treats moving a lesson from a non-final day onto a final day as a post-cut-off change", async () => {
    const { service, add, changes } = setup();
    const id = await add("t1", "r1", ["s1"], "2026-03-07", "09:00");
    await service.move(id, { date: "2026-03-06", startTime: "18:00", reason: "swap" });
    expect(changes.at(-1)?.afterCutoff).toBe(true);
  });

  it("refuses a move onto a busy room and leaves the lesson unchanged", async () => {
    const { service, add, lessons, changes } = setup();
    await add("t2", "r2", ["s2"], "2026-03-07", "11:00");
    const id = await add("t1", "r1", ["s1"], "2026-03-07", "09:00");

    const error = await refusal(
      service.move(id, { date: "2026-03-07", startTime: "11:00", roomId: "r2", reason: "x" }),
    );
    expect(error.details?.map((d) => ("rule" in d ? d.rule : ""))).toEqual(["ROOM_BUSY"]);
    expect(lessons.find((l) => l.id === id)?.slot.startMin).toBe(540);
    expect(changes).toHaveLength(0);
  });

  it("refuses to move a lesson that has already taken place", async () => {
    const { service, add } = setup();
    const id = await add("t1", "r1", ["s1"], "2026-03-04", "09:00");
    const error = await refusal(
      service.move(id, { date: "2026-03-07", startTime: "09:00", reason: "x" }),
    );
    expect(error.details?.[0]).toMatchObject({ rule: "IN_THE_PAST" });
  });

  it("locks both the old and the new tutor", async () => {
    const { service, add, locked } = setup();
    const id = await add("t1", "r1", ["s1"], "2026-03-07", "09:00");
    await service.move(id, {
      date: "2026-03-07",
      startTime: "12:00",
      tutorId: "t2",
      reason: "cover",
    });
    expect(locked.at(-1)).toEqual(["t1", "t2"]);
  });

  it("records nothing when a lesson is moved to where it already is", async () => {
    const { service, add, changes } = setup();
    const id = await add("t1", "r1", ["s1"], "2026-03-06", "09:00");
    const same = await service.move(id, {
      date: "2026-03-06",
      startTime: "09:00",
      roomId: "r1",
      reason: "x",
    });
    expect(same.revision).toBe(1);
    expect(changes).toHaveLength(0);
  });

  it("returns 404 for an unknown lesson", async () => {
    const { service } = setup();
    const error = await refusal(
      service.move("nope", { date: "2026-03-07", startTime: "09:00", reason: "x" }),
    );
    expect(error.status).toBe(404);
  });
});

describe("SchedulingService.day", () => {
  it("defaults to the pinned today and says whether the day is final", async () => {
    const { service } = setup();
    const today = await service.day();
    expect(today).toMatchObject({
      date: "2026-03-05",
      now: "2026-03-05T17:00",
      isFinal: true,
      isClosedDay: false,
    });
    expect((await service.day("2026-03-07")).isFinal).toBe(false);
    expect((await service.day("2026-03-09")).isClosedDay).toBe(true);
  });
});
