import { z } from "zod";

/**
 * Bright Path's scheduling rules (assignment, "How the centre actually operates").
 * Times are local wall-clock in Asia/Ho_Chi_Minh (UTC+7, no daylight saving).
 */
export const CENTRE_RULES = {
  /** Lessons are sixty or ninety minutes long. */
  durationsMin: [60, 90] as const,
  /** ISO day of week the centre is closed (1 = Monday, rooms are cleaned). */
  closedIsoWeekday: 1,
  /** "Mid-morning to mid-evening" — read from the export (09:00 … 21:30). Assumption A4. */
  firstStart: "09:00",
  lastEnd: "21:30",
  /** No tutor may be given more than this many bookings in one day. */
  maxLessonsPerTutorPerDay: 6,
  /** Tomorrow's schedule is final at this local time today. */
  cutoffTime: "16:00",
  /** An exam pair: two students, one tutor, one room, one slot. */
  maxStudentsPerLesson: 2,
  utcOffsetMinutes: 7 * 60,
} as const;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const localDateSchema = z
  .string({ error: "Date is required" })
  .regex(DATE_PATTERN, "Date must be YYYY-MM-DD")
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), "Date is not a real date");

export const localTimeSchema = z
  .string({ error: "Start time is required" })
  .regex(TIME_PATTERN, "Time must be HH:mm (24-hour)");

export const durationSchema = z.union([z.literal(60), z.literal(90)], {
  error: "Duration must be 60 or 90 minutes",
});

/** `GET /api/v1/schedule?date=YYYY-MM-DD` — date omitted means the pinned today. */
export const scheduleQuerySchema = z.object({ date: localDateSchema.optional() });
export type ScheduleQuery = z.infer<typeof scheduleQuerySchema>;

/** Input for `POST /api/v1/lessons`. */
export const bookLessonSchema = z.object({
  tutorId: z.uuid("Choose a tutor"),
  roomId: z.uuid("Choose a room"),
  studentIds: z
    .array(z.uuid("Choose a student"))
    .min(1, "Choose a student")
    .max(CENTRE_RULES.maxStudentsPerLesson, "At most two students (exam pair)")
    .refine((ids) => new Set(ids).size === ids.length, "The same student is listed twice"),
  date: localDateSchema,
  startTime: localTimeSchema,
  durationMin: durationSchema,
});
export type BookLessonInput = z.infer<typeof bookLessonSchema>;

/** Input for `POST /api/v1/lessons/:id/move`. Omitted fields keep their current value. */
export const moveLessonSchema = z.object({
  date: localDateSchema,
  startTime: localTimeSchema,
  durationMin: durationSchema.optional(),
  roomId: z.uuid("Choose a room").optional(),
  tutorId: z.uuid("Choose a tutor").optional(),
  reason: z
    .string({ error: "Say why the lesson moves" })
    .trim()
    .min(1, "Say why the lesson moves")
    .max(200, "Reason must be at most 200 characters"),
});
export type MoveLessonInput = z.infer<typeof moveLessonSchema>;

export const lessonIdParamSchema = z.object({ id: z.uuid() });

export const RULES = [
  "STUDENT_BUSY",
  "TUTOR_BUSY",
  "ROOM_BUSY",
  "TUTOR_DAY_FULL",
  "CLOSED_DAY",
  "OUTSIDE_HOURS",
  "IN_THE_PAST",
  "LESSON_CANCELLED",
] as const;
export type Rule = (typeof RULES)[number];

/** One broken rule, returned in `error.details` of a 409 CONFLICT. */
export const ruleViolationSchema = z.object({
  rule: z.enum(RULES),
  message: z.string(),
  conflictingLessonId: z.string().optional(),
});
export type RuleViolation = z.infer<typeof ruleViolationSchema>;

export const lessonStatusSchema = z.enum(["booked", "cancelled", "no_show"]);
export type LessonStatus = z.infer<typeof lessonStatusSchema>;

export const tutorSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  subject: z.string(),
});
export type Tutor = z.infer<typeof tutorSchema>;

export const roomSchema = z.object({ id: z.uuid(), code: z.string() });
export type Room = z.infer<typeof roomSchema>;

export const studentSchema = z.object({ id: z.uuid(), fullName: z.string() });
export type Student = z.infer<typeof studentSchema>;

/** Where and when a lesson is, as recorded before/after a change. */
export const lessonPlacementSchema = z.object({
  date: z.string(),
  startTime: z.string(),
  durationMin: z.number().int(),
  roomCode: z.string(),
  tutorName: z.string(),
  status: lessonStatusSchema,
});
export type LessonPlacement = z.infer<typeof lessonPlacementSchema>;

export const lessonChangeSchema = z.object({
  kind: z.enum(["booked", "moved", "cancelled"]),
  before: lessonPlacementSchema.nullable(),
  after: lessonPlacementSchema,
  afterCutoff: z.boolean(),
  reason: z.string().nullable(),
  /** ISO-8601 UTC. */
  changedAt: z.string(),
});
export type LessonChange = z.infer<typeof lessonChangeSchema>;

export const lessonSchema = z.object({
  id: z.uuid(),
  sourceRef: z.string().nullable(),
  date: z.string(),
  startTime: z.string(),
  endTime: z.string(),
  durationMin: z.number().int(),
  status: lessonStatusSchema,
  tutor: tutorSchema,
  room: roomSchema,
  students: z.array(studentSchema),
  note: z.string().nullable(),
  /** Why the seed flagged this row as breaking a rule (null for clean rows). */
  importIssue: z.string().nullable(),
  revision: z.number().int(),
  /** Changes recorded after the lesson's cut-off, oldest first. */
  changesAfterCutoff: z.array(lessonChangeSchema),
});
export type Lesson = z.infer<typeof lessonSchema>;

export const dayScheduleSchema = z.object({
  date: z.string(),
  /** The pinned "now", local wall-clock `YYYY-MM-DDTHH:mm`. */
  now: z.string(),
  isClosedDay: z.boolean(),
  /** True when this day's schedule is final (16:00 the day before has passed). */
  isFinal: z.boolean(),
  rooms: z.array(roomSchema),
  lessons: z.array(lessonSchema),
});
export type DaySchedule = z.infer<typeof dayScheduleSchema>;

export const dayScheduleResponseSchema = z.object({ data: dayScheduleSchema });
export const lessonResponseSchema = z.object({ data: lessonSchema });

const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({
    data: z.array(item),
    page: z.number().int(),
    limit: z.number().int(),
    total: z.number().int(),
  });
export const tutorListResponseSchema = pageOf(tutorSchema);
export const roomListResponseSchema = pageOf(roomSchema);
export const studentListResponseSchema = pageOf(studentSchema);
