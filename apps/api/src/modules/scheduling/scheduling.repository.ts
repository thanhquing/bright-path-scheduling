import type { LessonPlacement, LessonStatus } from "@app/shared";
import type { Prisma } from "../../generated/prisma/client";
import type { PrismaClient } from "../../lib/db";
import type { ExistingLesson, LocalSlot } from "./scheduling.rules";

/**
 * Data access for lessons. Lesson times are stored as `timestamp without time zone` holding the
 * centre's local wall-clock; in JS they travel as a Date whose UTC fields equal the local fields.
 */

export interface LessonChangeRecord {
  kind: "booked" | "moved" | "cancelled";
  before: LessonPlacement | null;
  after: LessonPlacement;
  afterCutoff: boolean;
  reason: string | null;
  changedAt: Date;
}

export interface LessonRecord {
  id: string;
  sourceRef: string | null;
  slot: LocalSlot;
  status: LessonStatus;
  note: string | null;
  importIssue: string | null;
  revision: number;
  tutor: { id: string; code: string; name: string; subject: string };
  room: { id: string; code: string };
  students: { id: string; fullName: string }[];
  changesAfterCutoff: LessonChangeRecord[];
}

export interface NewLesson {
  tutorId: string;
  roomId: string;
  studentIds: string[];
  slot: LocalSlot;
}

export interface LessonMove {
  tutorId: string;
  roomId: string;
  slot: LocalSlot;
  revision: number;
}

export interface NewLessonChange {
  lessonId: string;
  kind: "booked" | "moved";
  before: LessonPlacement | null;
  after: LessonPlacement;
  afterCutoff: boolean;
  reason: string | null;
  changedAt: Date;
}

/** Operations available inside one booking transaction. */
export interface SchedulingTx {
  findLesson(id: string): Promise<LessonRecord | null>;
  /** Non-cancelled lessons on a date, including rows the seed exempted from the DB rules. */
  activeLessonsOn(date: string): Promise<ExistingLesson[]>;
  createLesson(lesson: NewLesson): Promise<string>;
  moveLesson(id: string, move: LessonMove): Promise<void>;
  appendChange(change: NewLessonChange): Promise<void>;
}

export interface SchedulingRepository extends Pick<SchedulingTx, "findLesson"> {
  lessonsOn(date: string): Promise<LessonRecord[]>;
  /**
   * Runs `work` in one transaction holding a row lock on each tutor, so two bookings for the same
   * tutor cannot both pass the daily-limit check. Overlaps are guaranteed by DB constraints anyway.
   */
  withTutorsLocked<T>(tutorIds: string[], work: (tx: SchedulingTx) => Promise<T>): Promise<T>;
}

/** Thrown when Postgres rejects a write on a scheduling rule (race between check and insert). */
export class ScheduleRuleRejected extends Error {
  constructor(readonly constraint: string | undefined) {
    super(`Rejected by database rule ${constraint ?? "(unknown)"}`);
    this.name = "ScheduleRuleRejected";
  }
}

export const toWallClock = (slot: Pick<LocalSlot, "date" | "startMin">): Date =>
  new Date(Date.parse(`${slot.date}T00:00:00Z`) + slot.startMin * 60_000);

export const fromWallClock = (value: Date): { date: string; startMin: number } => ({
  date: value.toISOString().slice(0, 10),
  startMin: value.getUTCHours() * 60 + value.getUTCMinutes(),
});

const RULE_SQLSTATES = new Set(["23P01", "23514"]); // exclusion_violation, check_violation

/** Walks the error chain (Prisma → driver adapter → pg) looking for a rule violation. */
function ruleViolationOf(error: unknown): ScheduleRuleRejected | null {
  let current: unknown = error;
  for (let depth = 0; current && depth < 6; depth++) {
    const e = current as {
      code?: unknown;
      originalCode?: unknown;
      constraint?: unknown;
      meta?: { driverAdapterError?: { cause?: unknown }; code?: unknown };
      cause?: unknown;
      message?: unknown;
    };
    const code = [e.code, e.originalCode, e.meta?.code].find(
      (c) => typeof c === "string" && RULE_SQLSTATES.has(c),
    );
    if (code)
      return new ScheduleRuleRejected(typeof e.constraint === "string" ? e.constraint : undefined);
    if (typeof e.message === "string" && /exclusion constraint|check constraint/.test(e.message)) {
      const match = /constraint "([^"]+)"/.exec(e.message);
      return new ScheduleRuleRejected(match?.[1]);
    }
    current = e.meta?.driverAdapterError?.cause ?? e.cause;
  }
  return null;
}

const lessonInclude = {
  tutor: { select: { id: true, code: true, name: true, subject: true } },
  room: { select: { id: true, code: true } },
  seats: {
    orderBy: { seat: "asc" },
    select: { student: { select: { id: true, fullName: true } } },
  },
  changes: { where: { afterCutoff: true }, orderBy: { createdAt: "asc" } },
} satisfies Prisma.LessonInclude;

type LessonRow = Prisma.LessonGetPayload<{ include: typeof lessonInclude }>;

function toRecord(row: LessonRow): LessonRecord {
  return {
    id: row.id,
    sourceRef: row.sourceRef,
    slot: { ...fromWallClock(row.startsAt), durationMin: row.durationMin },
    status: row.status,
    note: row.note,
    importIssue: row.importIssue,
    revision: row.revision,
    tutor: row.tutor,
    room: row.room,
    students: row.seats.map((seat) => seat.student),
    changesAfterCutoff: row.changes.map((change) => ({
      kind: change.kind,
      before: change.before as LessonPlacement | null,
      after: change.after as unknown as LessonPlacement,
      afterCutoff: change.afterCutoff,
      reason: change.reason,
      changedAt: change.changedAt,
    })),
  };
}

type Db = PrismaClient | Prisma.TransactionClient;

function dayBounds(date: string) {
  const start = toWallClock({ date, startMin: 0 });
  return { gte: start, lt: new Date(start.getTime() + 24 * 60 * 60_000) };
}

function queries(db: Db): SchedulingTx & Pick<SchedulingRepository, "lessonsOn"> {
  return {
    async findLesson(id) {
      const row = await db.lesson.findUnique({ where: { id }, include: lessonInclude });
      return row ? toRecord(row) : null;
    },

    async lessonsOn(date) {
      const rows = await db.lesson.findMany({
        where: { startsAt: dayBounds(date) },
        include: lessonInclude,
        orderBy: [{ startsAt: "asc" }, { sourceRef: "asc" }],
      });
      return rows.map(toRecord);
    },

    async activeLessonsOn(date) {
      const rows = await db.lesson.findMany({
        where: { startsAt: dayBounds(date), status: { not: "cancelled" } },
        include: lessonInclude,
      });
      return rows.map((row) => {
        const record = toRecord(row);
        return {
          id: record.id,
          label: record.sourceRef ?? record.id,
          tutorId: record.tutor.id,
          tutorName: record.tutor.name,
          roomId: record.room.id,
          roomCode: record.room.code,
          studentIds: record.students.map((s) => s.id),
          slot: record.slot,
        };
      });
    },

    async createLesson({ tutorId, roomId, studentIds, slot }) {
      const lesson = await db.lesson.create({
        data: { tutorId, roomId, startsAt: toWallClock(slot), durationMin: slot.durationMin },
        select: { id: true },
      });
      // The seat copies the lesson's generated slot so the student rule can be a DB constraint.
      for (const [index, studentId] of studentIds.entries()) {
        await db.$executeRaw`
          INSERT INTO lesson_students (lesson_id, seat, student_id, slot, blocks_slot)
          SELECT id, ${index + 1}::smallint, ${studentId}::uuid, slot, blocks_slot
          FROM lessons WHERE id = ${lesson.id}::uuid`;
      }
      return lesson.id;
    },

    async moveLesson(id, { tutorId, roomId, slot, revision }) {
      await db.lesson.update({
        where: { id },
        data: {
          tutorId,
          roomId,
          startsAt: toWallClock(slot),
          durationMin: slot.durationMin,
          revision,
        },
      });
    },

    async appendChange(change) {
      await db.lessonChange.create({
        data: {
          lessonId: change.lessonId,
          kind: change.kind,
          before: change.before ?? undefined,
          after: change.after,
          afterCutoff: change.afterCutoff,
          reason: change.reason,
          changedAt: change.changedAt,
        },
      });
    },
  };
}

export function createSchedulingRepository(prisma: PrismaClient): SchedulingRepository {
  const root = queries(prisma);
  return {
    findLesson: root.findLesson,
    lessonsOn: root.lessonsOn,
    async withTutorsLocked(tutorIds, work) {
      try {
        return await prisma.$transaction(async (tx) => {
          // Sorted to avoid deadlocks when two moves lock the same pair of tutors.
          for (const tutorId of [...new Set(tutorIds)].sort()) {
            await tx.$queryRaw`SELECT id FROM tutors WHERE id = ${tutorId}::uuid FOR UPDATE`;
          }
          return work(queries(tx));
        });
      } catch (error) {
        throw ruleViolationOf(error) ?? error;
      }
    },
  };
}
