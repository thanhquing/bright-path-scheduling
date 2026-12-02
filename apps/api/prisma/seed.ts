/**
 * Loads the front-desk export (prisma/seed-data/*.csv) as it happened, and flags every row that broke a
 * centre rule (docs/adr/0003-seed-keeps-history-and-flags-violations.md). Idempotent: skips a database
 * that already has lessons. Prints an audit of the old spreadsheet.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { LessonStatus, RuleViolation } from "@app/shared";
import { createPrismaClient } from "../src/lib/db";
import { toWallClock } from "../src/modules/scheduling/scheduling.repository";
import {
  type ExistingLesson,
  evaluate,
  isAfterCutoff,
  type LocalSlot,
  toHhmm,
  toLocal,
  toMinutes,
} from "../src/modules/scheduling/scheduling.rules";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required to seed");
const dataDir = resolve(process.env.SEED_DATA_DIR ?? resolve(process.cwd(), "prisma/seed-data"));

/** The brief says six rooms; the export only uses R1–R3. */
const ROOM_CODES = ["R1", "R2", "R3", "R4", "R5", "R6"];
/** Rules whose break makes two rows impossible to store together: the later row is exempted. */
const HARD_RULES = new Set([
  "STUDENT_BUSY",
  "TUTOR_BUSY",
  "ROOM_BUSY",
  "CLOSED_DAY",
  "OUTSIDE_HOURS",
]);

interface ExportRow {
  lessonId: string;
  date: string;
  startTime: string;
  durationMin: number;
  student: string;
  tutorCode: string;
  room: string;
  status: LessonStatus;
  cancelledAt: string;
  note: string;
}

function readCsv(file: string): Record<string, string>[] {
  const [header, ...lines] = readFileSync(resolve(dataDir, file), "utf8").trim().split(/\r?\n/);
  const columns = (header ?? "").split(",");
  return lines.map((line, index) => {
    // The export has no quoted fields (README: "every row parses"); fail loudly if that changes.
    const cells = line.split(",");
    if (cells.length !== columns.length)
      throw new Error(`${file} line ${index + 2}: expected ${columns.length} cells`);
    return Object.fromEntries(columns.map((column, i) => [column, cells[i] ?? ""]));
  });
}

const prisma = createPrismaClient(databaseUrl);

try {
  if ((await prisma.lesson.count()) > 0) {
    console.log("Lessons already present, skipping seed");
  } else {
    await seed();
  }
} finally {
  await prisma.$disconnect();
}

async function seed() {
  const tutors = new Map<string, { id: string; name: string }>();
  // Phone numbers stay in the CSV: the booking tool does not need them (data minimisation).
  for (const row of readCsv("tutors.csv")) {
    const tutor = await prisma.tutor.create({
      data: { code: row.tutor_id ?? "", name: row.tutor_name ?? "", subject: row.subject ?? "" },
    });
    tutors.set(tutor.code, { id: tutor.id, name: tutor.name });
  }

  const rooms = new Map<string, string>();
  for (const code of ROOM_CODES) rooms.set(code, (await prisma.room.create({ data: { code } })).id);

  const rows: ExportRow[] = readCsv("lessons_export.csv").map((r) => ({
    lessonId: r.lesson_id ?? "",
    date: r.date ?? "",
    startTime: r.start_time ?? "",
    durationMin: Number(r.duration_min),
    student: r.student ?? "",
    tutorCode: r.tutor_id ?? "",
    room: r.room ?? "",
    status: (r.status ?? "booked") as LessonStatus,
    cancelledAt: r.cancelled_at ?? "",
    note: r.note ?? "",
  }));

  const students = new Map<string, string>();
  for (const name of [...new Set(rows.map((r) => r.student))].sort()) {
    students.set(name, (await prisma.student.create({ data: { fullName: name } })).id);
  }

  // Rows with the same tutor, room and slot are one lesson with several students (the exam pair).
  const groups = new Map<string, ExportRow[]>();
  for (const row of rows) {
    const key =
      row.status === "cancelled"
        ? row.lessonId
        : [row.date, row.startTime, row.durationMin, row.tutorCode, row.room, row.status].join("|");
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const ordered = [...groups.values()].sort((a, b) => {
    const [x, y] = [a[0] as ExportRow, b[0] as ExportRow];
    return `${x.date}${x.startTime}${x.lessonId}`.localeCompare(
      `${y.date}${y.startTime}${y.lessonId}`,
    );
  });

  const placed: (ExistingLesson & { sourceRef: string })[] = [];
  const audit: string[] = [];
  const cancellations: string[] = [];

  for (const group of ordered) {
    const first = group[0] as ExportRow;
    const tutor = tutors.get(first.tutorCode);
    const roomId = rooms.get(first.room);
    if (!tutor || !roomId) throw new Error(`${first.lessonId}: unknown tutor or room`);
    const sourceRef = group.map((r) => r.lessonId).join("+");
    const slot: LocalSlot = {
      date: first.date,
      startMin: toMinutes(first.startTime),
      durationMin: first.durationMin,
    };
    const groupStudents = group.map((r) => ({
      id: students.get(r.student) as string,
      fullName: r.student,
    }));

    const issues: string[] = [];
    let exempt = false;
    if (first.status !== "cancelled") {
      const sameDay = placed.filter((p) => p.slot.date === slot.date);
      const violations: RuleViolation[] = evaluate(
        {
          tutorId: tutor.id,
          tutorName: tutor.name,
          roomId,
          roomCode: first.room,
          students: groupStudents,
          slot,
        },
        { sameDayLessons: sameDay },
      );
      for (const v of violations) {
        const other = placed.find((p) => p.id === v.conflictingLessonId)?.sourceRef;
        issues.push(other ? `${v.message} [clashes with ${other}]` : v.message);
        if (HARD_RULES.has(v.rule)) exempt = true;
      }
      // Same student with the same tutor twice in a day: possibly a correction entered as a new row.
      for (const p of sameDay) {
        if (p.tutorId === tutor.id && groupStudents.some((s) => p.studentIds.includes(s.id))) {
          issues.push(
            `Same student with the same tutor twice this day (${p.sourceRef}) — check it is not a duplicate entry`,
          );
        }
      }
    }

    const notes = [...new Set(group.map((r) => r.note).filter(Boolean))].join("; ");
    const lesson = await prisma.lesson.create({
      data: {
        tutorId: tutor.id,
        roomId,
        startsAt: toWallClock(slot),
        durationMin: slot.durationMin,
        status: first.status,
        sourceRef,
        note: notes || null,
        importIssue: issues.length > 0 ? issues.join(" · ") : null,
        exemptFromRules: exempt,
      },
    });
    for (const [index, student] of groupStudents.entries()) {
      await prisma.$executeRaw`
        INSERT INTO lesson_students (lesson_id, seat, student_id, slot, blocks_slot)
        SELECT id, ${index + 1}::smallint, ${student.id}::uuid, slot, blocks_slot FROM lessons WHERE id = ${lesson.id}::uuid`;
    }

    if (first.status === "cancelled" && first.cancelledAt) {
      const cancelledAt = new Date(first.cancelledAt);
      const placement = {
        date: slot.date,
        startTime: toHhmm(slot.startMin),
        durationMin: slot.durationMin,
        roomCode: first.room,
        tutorName: tutor.name,
      };
      await prisma.lessonChange.create({
        data: {
          lessonId: lesson.id,
          kind: "cancelled",
          before: { ...placement, status: "booked" },
          after: { ...placement, status: "cancelled" },
          afterCutoff: isAfterCutoff(slot.date, toLocal(cancelledAt)),
          reason: first.note || null,
          changedAt: cancelledAt,
        },
      });
      // Late-cancellation reading (4 h rule). Who cancelled is only in the note, so it is reported, not billed.
      const local = toLocal(cancelledAt);
      const minutesBefore =
        (toWallClock(slot).getTime() -
          toWallClock({ date: local.date, startMin: local.minute }).getTime()) /
        60_000;
      const window = minutesBefore >= 4 * 60 ? "free (≥ 4 h before)" : "inside 4 h (late)";
      const cutoff = isAfterCutoff(slot.date, local) ? "after cut-off" : "before cut-off";
      cancellations.push(
        `  ${sourceRef.padEnd(9)} cancelled ${Math.floor(minutesBefore / 60)}h${String(Math.round(minutesBefore % 60)).padStart(2, "0")} before start · ${window} · ${cutoff} · "${first.note}"`,
      );
    } else {
      placed.push({
        id: lesson.id,
        sourceRef,
        label: sourceRef,
        tutorId: tutor.id,
        tutorName: tutor.name,
        roomId,
        roomCode: first.room,
        studentIds: groupStudents.map((s) => s.id),
        slot,
      });
    }
    if (issues.length > 0)
      audit.push(
        `  ${sourceRef.padEnd(9)} ${exempt ? "EXEMPT " : "FLAGGED"} ${issues.join(" · ")}`,
      );
  }

  console.log(
    `Seeded ${tutors.size} tutors, ${rooms.size} rooms, ${students.size} students, ${ordered.length} lessons from ${rows.length} export rows`,
  );
  console.log(`Rows that broke a centre rule (${audit.length}):\n${audit.join("\n") || "  none"}`);
  console.log(
    `Cancellations (${cancellations.length}) — slot freed; billing not modelled:\n${cancellations.join("\n") || "  none"}`,
  );
}
