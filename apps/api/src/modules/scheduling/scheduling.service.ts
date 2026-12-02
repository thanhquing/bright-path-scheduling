import type {
  BookLessonInput,
  LessonPlacement,
  MoveLessonInput,
  Room,
  RuleViolation,
} from "@app/shared";
import { AppError, notFound } from "../../lib/errors";
import type { EventBus } from "../../lib/events";
import type { DirectoryService } from "../directory/directory.service";
import {
  type LessonRecord,
  ScheduleRuleRejected,
  type SchedulingRepository,
} from "./scheduling.repository";
import {
  type Candidate,
  evaluate,
  isAfterCutoff,
  isoWeekday,
  type LocalSlot,
  toHhmm,
  toLocal,
  toMinutes,
} from "./scheduling.rules";

export interface DaySchedule {
  date: string;
  now: string;
  isClosedDay: boolean;
  isFinal: boolean;
  rooms: Room[];
  lessons: LessonRecord[];
}

export interface SchedulingService {
  /** The day view; `date` omitted = the pinned today. */
  day(date?: string): Promise<DaySchedule>;
  book(input: BookLessonInput): Promise<LessonRecord>;
  move(id: string, input: MoveLessonInput): Promise<LessonRecord>;
}

const refused = (violations: RuleViolation[]) =>
  new AppError(409, "CONFLICT", "The lesson breaks a scheduling rule", violations);

/** A DB constraint fired after our checks passed: someone else wrote first. */
const lostRace = (error: ScheduleRuleRejected) =>
  refused([
    {
      rule: error.constraint?.includes("room")
        ? "ROOM_BUSY"
        : error.constraint?.includes("student")
          ? "STUDENT_BUSY"
          : "TUTOR_BUSY",
      message: "That slot was just taken by another booking. Reload the day and try again.",
    },
  ]);

export function placementOf(
  slot: LocalSlot,
  roomCode: string,
  tutorName: string,
  status: LessonPlacement["status"] = "booked",
): LessonPlacement {
  return {
    date: slot.date,
    startTime: toHhmm(slot.startMin),
    durationMin: slot.durationMin,
    roomCode,
    tutorName,
    status,
  };
}

export function createSchedulingService(deps: {
  repository: SchedulingRepository;
  directory: DirectoryService;
  events: EventBus;
  /** Pinned clock (APP_NOW). */
  now: () => Date;
}): SchedulingService {
  const { repository, directory, events, now } = deps;

  async function mustFind(id: string): Promise<LessonRecord> {
    const lesson = await repository.findLesson(id);
    if (!lesson) throw notFound("Lesson not found");
    return lesson;
  }

  async function guarded<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof ScheduleRuleRejected) throw lostRace(error);
      throw error;
    }
  }

  return {
    async day(date) {
      const local = toLocal(now());
      const day = date ?? local.date;
      const [rooms, lessons] = await Promise.all([directory.allRooms(), repository.lessonsOn(day)]);
      return {
        date: day,
        now: `${local.date}T${toHhmm(local.minute)}`,
        isClosedDay: isoWeekday(day) === 1,
        isFinal: isAfterCutoff(day, local),
        rooms,
        lessons,
      };
    },

    async book(input) {
      const [tutor, room, students] = await Promise.all([
        directory.getTutor(input.tutorId),
        directory.getRoom(input.roomId),
        directory.getStudents(input.studentIds),
      ]);
      const slot: LocalSlot = {
        date: input.date,
        startMin: toMinutes(input.startTime),
        durationMin: input.durationMin,
      };
      const candidate: Candidate = {
        tutorId: tutor.id,
        tutorName: tutor.name,
        roomId: room.id,
        roomCode: room.code,
        students,
        slot,
      };
      const local = toLocal(now());

      const id = await guarded(() =>
        repository.withTutorsLocked([tutor.id], async (tx) => {
          const violations = evaluate(candidate, {
            sameDayLessons: await tx.activeLessonsOn(slot.date),
            now: local,
          });
          if (violations.length > 0) throw refused(violations);

          const lessonId = await tx.createLesson({
            tutorId: tutor.id,
            roomId: room.id,
            studentIds: students.map((s) => s.id),
            slot,
          });
          await tx.appendChange({
            lessonId,
            kind: "booked",
            before: null,
            after: placementOf(slot, room.code, tutor.name),
            afterCutoff: isAfterCutoff(slot.date, local),
            reason: null,
            changedAt: now(),
          });
          return lessonId;
        }),
      );

      events.emit("lesson.booked", { lessonId: id, occurredAt: now().toISOString() });
      return mustFind(id);
    },

    async move(id, input) {
      const current = await mustFind(id);
      const [tutor, room] = await Promise.all([
        input.tutorId ? directory.getTutor(input.tutorId) : Promise.resolve(current.tutor),
        input.roomId ? directory.getRoom(input.roomId) : Promise.resolve(current.room),
      ]);
      const slot: LocalSlot = {
        date: input.date,
        startMin: toMinutes(input.startTime),
        durationMin: input.durationMin ?? current.slot.durationMin,
      };
      const local = toLocal(now());

      // Moving a lesson to where it already is changes nothing: no new revision, no change record.
      const unchanged =
        current.tutor.id === tutor.id &&
        current.room.id === room.id &&
        current.slot.date === slot.date &&
        current.slot.startMin === slot.startMin &&
        current.slot.durationMin === slot.durationMin;
      if (unchanged) return current;

      await guarded(() =>
        repository.withTutorsLocked([current.tutor.id, tutor.id], async (tx) => {
          // Re-read inside the lock: the lesson may have changed since the first read.
          const lesson = (await tx.findLesson(id)) ?? current;
          const violations: RuleViolation[] = [];
          if (lesson.status === "cancelled") {
            violations.push({
              rule: "LESSON_CANCELLED",
              message: "A cancelled lesson cannot be moved",
            });
          }
          const started =
            lesson.slot.date < local.date ||
            (lesson.slot.date === local.date && lesson.slot.startMin <= local.minute);
          if (started) {
            violations.push({
              rule: "IN_THE_PAST",
              message: "This lesson has already started or taken place",
            });
          }
          violations.push(
            ...evaluate(
              {
                lessonId: lesson.id,
                from: { tutorId: lesson.tutor.id, date: lesson.slot.date },
                tutorId: tutor.id,
                tutorName: tutor.name,
                roomId: room.id,
                roomCode: room.code,
                students: lesson.students,
                slot,
              },
              { sameDayLessons: await tx.activeLessonsOn(slot.date), now: local },
            ),
          );
          if (violations.length > 0) throw refused(violations);

          // Snapshot what the tutor was told before overwriting the current row.
          const before = placementOf(
            lesson.slot,
            lesson.room.code,
            lesson.tutor.name,
            lesson.status,
          );
          const afterCutoff =
            isAfterCutoff(lesson.slot.date, local) || isAfterCutoff(slot.date, local);
          await tx.moveLesson(id, {
            tutorId: tutor.id,
            roomId: room.id,
            slot,
            revision: lesson.revision + 1,
          });
          await tx.appendChange({
            lessonId: id,
            kind: "moved",
            before,
            after: placementOf(slot, room.code, tutor.name, lesson.status),
            // The tutor was already told if either the old or the new day is past its cut-off.
            afterCutoff,
            reason: input.reason,
            changedAt: now(),
          });
        }),
      );

      events.emit("lesson.moved", { lessonId: id, occurredAt: now().toISOString() });
      return mustFind(id);
    },
  };
}
