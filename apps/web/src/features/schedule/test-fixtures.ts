import type { DaySchedule, Lesson } from "@app/shared";

export const IDS = {
  tutorLe: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  tutorPham: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
  roomR1: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
  roomR2: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2",
  roomR3: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3",
  studentLong: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
  studentHa: "cccccccc-cccc-4ccc-8ccc-ccccccccccc2",
  lessonA: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
  lessonB: "dddddddd-dddd-4ddd-8ddd-ddddddddddd2",
  lessonC: "dddddddd-dddd-4ddd-8ddd-ddddddddddd3",
} as const;

export const TUTORS = [
  { id: IDS.tutorLe, code: "T1", name: "Le Thu", subject: "Maths" },
  { id: IDS.tutorPham, code: "T2", name: "Pham Duc", subject: "English" },
];
export const ROOMS = [
  { id: IDS.roomR1, code: "R1" },
  { id: IDS.roomR2, code: "R2" },
  { id: IDS.roomR3, code: "R3" },
];
export const STUDENTS = [
  { id: IDS.studentLong, fullName: "Tran Bao Long" },
  { id: IDS.studentHa, fullName: "Nguyen Thi Ha" },
];

const base = {
  date: "2026-03-06",
  status: "booked" as const,
  note: null,
  importIssue: null,
  revision: 1,
  changesAfterCutoff: [] as Lesson["changesAfterCutoff"],
};

export const LESSON_PAIR: Lesson = {
  ...base,
  id: IDS.lessonA,
  sourceRef: "L009+L010",
  startTime: "11:00",
  endTime: "12:30",
  durationMin: 90,
  tutor: TUTORS[0] as Lesson["tutor"],
  room: ROOMS[0] as Lesson["room"],
  students: STUDENTS,
};

export const LESSON_FLAGGED: Lesson = {
  ...base,
  id: IDS.lessonB,
  sourceRef: "L008",
  startTime: "09:00",
  endTime: "10:00",
  durationMin: 60,
  tutor: TUTORS[1] as Lesson["tutor"],
  room: ROOMS[1] as Lesson["room"],
  students: [STUDENTS[0] as Lesson["students"][number]],
  importIssue: "Tran Bao Long already has a lesson 09:00–10:30 (R1, Le Thu)",
};

export const LESSON_MOVED: Lesson = {
  ...base,
  id: IDS.lessonC,
  sourceRef: null,
  startTime: "14:30",
  endTime: "15:30",
  durationMin: 60,
  tutor: TUTORS[0] as Lesson["tutor"],
  room: ROOMS[1] as Lesson["room"],
  students: [STUDENTS[1] as Lesson["students"][number]],
  changesAfterCutoff: [
    {
      kind: "moved",
      before: {
        date: "2026-03-06",
        startTime: "09:00",
        durationMin: 60,
        roomCode: "R3",
        tutorName: "Le Thu",
        status: "booked",
      },
      after: {
        date: "2026-03-06",
        startTime: "14:30",
        durationMin: 60,
        roomCode: "R2",
        tutorName: "Le Thu",
        status: "booked",
      },
      afterCutoff: true,
      reason: "family asked",
      changedAt: "2026-03-05T10:00:00.000Z",
    },
  ],
};

export function makeDay(overrides: Partial<DaySchedule> = {}): DaySchedule {
  return {
    date: "2026-03-06",
    now: "2026-03-05T17:00",
    isClosedDay: false,
    isFinal: true,
    rooms: ROOMS,
    lessons: [LESSON_PAIR, LESSON_FLAGGED, LESSON_MOVED],
    ...overrides,
  };
}
