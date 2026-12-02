import { CENTRE_RULES, type RuleViolation } from "@app/shared";

/**
 * Pure scheduling rules — no I/O. Used by the service (new bookings / moves) and by the seed
 * (to flag history that broke a rule). Times are local wall-clock minutes, so there is no time-zone
 * arithmetic here: the centre has one zone and no daylight saving.
 */

/** A local wall-clock instant: `YYYY-MM-DD` + minutes since midnight. */
export interface LocalSlot {
  date: string;
  startMin: number;
  durationMin: number;
}

export interface ExistingLesson {
  id: string;
  label: string;
  tutorId: string;
  tutorName: string;
  roomId: string;
  roomCode: string;
  studentIds: string[];
  slot: LocalSlot;
}

export interface Candidate {
  /** Set when moving an existing lesson, so it never clashes with itself. */
  lessonId?: string;
  /** Where a moved lesson is today: a move within the same tutor-day adds no load. */
  from?: { tutorId: string; date: string };
  tutorId: string;
  tutorName: string;
  roomId: string;
  roomCode: string;
  students: { id: string; fullName: string }[];
  slot: LocalSlot;
}

export interface RuleContext {
  /** Non-cancelled lessons on the candidate's date (any tutor, room or student). */
  sameDayLessons: ExistingLesson[];
  /** Pinned "now" as local wall-clock; omit to skip the past check (seed). */
  now?: { date: string; minute: number };
}

export const toMinutes = (hhmm: string): number => {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

export const toHhmm = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** ISO weekday (1 = Monday … 7 = Sunday) of a `YYYY-MM-DD` date. */
export const isoWeekday = (date: string): number => {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
};

export const addDays = (date: string, days: number): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export const endMin = (slot: LocalSlot): number => slot.startMin + slot.durationMin;

const overlaps = (a: LocalSlot, b: LocalSlot): boolean =>
  a.date === b.date && a.startMin < endMin(b) && b.startMin < endMin(a);

const range = (slot: LocalSlot): string => `${toHhmm(slot.startMin)}–${toHhmm(endMin(slot))}`;

/** Converts an instant to the centre's local wall-clock date + minute. */
export function toLocal(instant: Date): { date: string; minute: number } {
  const local = new Date(instant.getTime() + CENTRE_RULES.utcOffsetMinutes * 60_000);
  return {
    date: local.toISOString().slice(0, 10),
    minute: local.getUTCHours() * 60 + local.getUTCMinutes(),
  };
}

/** A day's schedule is final from 16:00 local on the day before. */
export function isAfterCutoff(lessonDate: string, now: { date: string; minute: number }): boolean {
  const cutoffDate = addDays(lessonDate, -1);
  if (now.date !== cutoffDate) return now.date > cutoffDate;
  return now.minute >= toMinutes(CENTRE_RULES.cutoffTime);
}

/** Opening-day and opening-hours rules, independent of other lessons. */
export function calendarViolations(slot: LocalSlot): RuleViolation[] {
  const violations: RuleViolation[] = [];
  if (isoWeekday(slot.date) === CENTRE_RULES.closedIsoWeekday) {
    violations.push({ rule: "CLOSED_DAY", message: "The centre is closed on Mondays" });
  }
  const opens = toMinutes(CENTRE_RULES.firstStart);
  const closes = toMinutes(CENTRE_RULES.lastEnd);
  if (slot.startMin < opens || endMin(slot) > closes) {
    violations.push({
      rule: "OUTSIDE_HOURS",
      message: `Lessons run between ${CENTRE_RULES.firstStart} and ${CENTRE_RULES.lastEnd}; this one is ${range(slot)}`,
    });
  }
  return violations;
}

/**
 * Every rule a booking or move would break, in plain words. Empty array = allowed.
 * The database enforces the overlap and calendar rules again (ADR-0001); this function exists to
 * report all reasons at once and to enforce the daily tutor limit, which the database cannot.
 */
export function evaluate(candidate: Candidate, context: RuleContext): RuleViolation[] {
  const violations = calendarViolations(candidate.slot);

  if (context.now) {
    const { date, minute } = context.now;
    if (
      candidate.slot.date < date ||
      (candidate.slot.date === date && candidate.slot.startMin < minute)
    ) {
      violations.push({ rule: "IN_THE_PAST", message: "That time has already passed" });
    }
  }

  const others = context.sameDayLessons.filter((lesson) => lesson.id !== candidate.lessonId);

  for (const lesson of others) {
    if (!overlaps(candidate.slot, lesson.slot)) continue;
    for (const student of candidate.students) {
      if (lesson.studentIds.includes(student.id)) {
        violations.push({
          rule: "STUDENT_BUSY",
          message: `${student.fullName} already has a lesson ${range(lesson.slot)} (${lesson.roomCode}, ${lesson.tutorName})`,
          conflictingLessonId: lesson.id,
        });
      }
    }
    if (lesson.tutorId === candidate.tutorId) {
      violations.push({
        rule: "TUTOR_BUSY",
        message: `${candidate.tutorName} is already teaching ${range(lesson.slot)} in ${lesson.roomCode}`,
        conflictingLessonId: lesson.id,
      });
    }
    if (lesson.roomId === candidate.roomId) {
      violations.push({
        rule: "ROOM_BUSY",
        message: `${candidate.roomCode} is taken ${range(lesson.slot)} (${lesson.tutorName})`,
        conflictingLessonId: lesson.id,
      });
    }
  }

  // A move that keeps the lesson on the same tutor's same day adds no load, so it is never refused
  // for the daily limit — otherwise an already over-full day (T1 on 6 Mar) could not even be fixed.
  const addsLoad =
    !candidate.from ||
    candidate.from.tutorId !== candidate.tutorId ||
    candidate.from.date !== candidate.slot.date;
  const tutorLessons = others.filter(
    (lesson) => lesson.tutorId === candidate.tutorId && lesson.slot.date === candidate.slot.date,
  ).length;
  if (addsLoad && tutorLessons >= CENTRE_RULES.maxLessonsPerTutorPerDay) {
    violations.push({
      rule: "TUTOR_DAY_FULL",
      message: `${candidate.tutorName} already has ${tutorLessons} lessons on ${candidate.slot.date} (limit ${CENTRE_RULES.maxLessonsPerTutorPerDay})`,
    });
  }

  return violations;
}
