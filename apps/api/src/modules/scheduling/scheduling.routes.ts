import type { Lesson } from "@app/shared";
import {
  bookLessonSchema,
  lessonIdParamSchema,
  moveLessonSchema,
  scheduleQuerySchema,
} from "@app/shared";
import { Router } from "express";
import { notFound } from "../../lib/errors";
import { parse } from "../../lib/http";
import type { LessonRecord } from "./scheduling.repository";
import { endMin, toHhmm } from "./scheduling.rules";
import type { SchedulingService } from "./scheduling.service";

export function toLessonDto(lesson: LessonRecord): Lesson {
  return {
    id: lesson.id,
    sourceRef: lesson.sourceRef,
    date: lesson.slot.date,
    startTime: toHhmm(lesson.slot.startMin),
    endTime: toHhmm(endMin(lesson.slot)),
    durationMin: lesson.slot.durationMin,
    status: lesson.status,
    tutor: lesson.tutor,
    room: lesson.room,
    students: lesson.students,
    note: lesson.note,
    importIssue: lesson.importIssue,
    revision: lesson.revision,
    changesAfterCutoff: lesson.changesAfterCutoff.map((change) => ({
      ...change,
      changedAt: change.changedAt.toISOString(),
    })),
  };
}

/** A malformed id can never exist, so report it as 404 rather than a validation error. */
function parseId(params: unknown): string {
  const result = lessonIdParamSchema.safeParse(params);
  if (!result.success) throw notFound("Lesson not found");
  return result.data.id;
}

/** Mounted at /api/v1. */
export function createSchedulingRouter(service: SchedulingService): Router {
  const router = Router();

  router.get("/schedule", async (req, res) => {
    const { date } = parse(scheduleQuerySchema, req.query);
    const day = await service.day(date);
    res.json({ data: { ...day, lessons: day.lessons.map(toLessonDto) } });
  });

  router.post("/lessons", async (req, res) => {
    const input = parse(bookLessonSchema, req.body ?? {});
    const lesson = await service.book(input);
    res.status(201).json({ data: toLessonDto(lesson) });
  });

  // A move is a named, recorded action. There is deliberately no PUT /lessons/:id (see DECISIONS.md).
  router.post("/lessons/:id/move", async (req, res) => {
    const id = parseId(req.params);
    const input = parse(moveLessonSchema, req.body ?? {});
    const lesson = await service.move(id, input);
    res.json({ data: toLessonDto(lesson) });
  });

  return router;
}
