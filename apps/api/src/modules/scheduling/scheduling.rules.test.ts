import { describe, expect, it } from "vitest";
import {
  type Candidate,
  type ExistingLesson,
  evaluate,
  isAfterCutoff,
  isoWeekday,
  toLocal,
} from "./scheduling.rules";

const at = (date: string, hhmm: string, durationMin = 60) => {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return { date, startMin: h * 60 + m, durationMin };
};

const existing = (overrides: Partial<ExistingLesson> = {}): ExistingLesson => ({
  id: "lesson-1",
  label: "L001",
  tutorId: "tutor-a",
  tutorName: "Ngoc Anh",
  roomId: "room-1",
  roomCode: "R1",
  studentIds: ["student-1"],
  slot: at("2026-03-07", "09:00"),
  ...overrides,
});

const candidate = (overrides: Partial<Candidate> = {}): Candidate => ({
  tutorId: "tutor-b",
  tutorName: "Pham Duc",
  roomId: "room-2",
  roomCode: "R2",
  students: [{ id: "student-2", fullName: "Tran Bao Long" }],
  slot: at("2026-03-07", "09:00"),
  ...overrides,
});

const rules = (c: Candidate, lessons: ExistingLesson[] = []) =>
  evaluate(c, { sameDayLessons: lessons }).map((v) => v.rule);

describe("evaluate", () => {
  it("allows a lesson that shares nothing with the others", () => {
    expect(rules(candidate(), [existing()])).toEqual([]);
  });

  it("refuses a student who is already in another lesson at an overlapping time", () => {
    const violations = evaluate(
      candidate({
        students: [{ id: "student-1", fullName: "Le Minh Chau" }],
        slot: at("2026-03-07", "09:30"),
      }),
      { sameDayLessons: [existing()] },
    );
    expect(violations).toEqual([
      {
        rule: "STUDENT_BUSY",
        message: "Le Minh Chau already has a lesson 09:00–10:00 (R1, Ngoc Anh)",
        conflictingLessonId: "lesson-1",
      },
    ]);
  });

  it("refuses a tutor teaching elsewhere and a room already in use", () => {
    expect(rules(candidate({ tutorId: "tutor-a" }), [existing()])).toEqual(["TUTOR_BUSY"]);
    expect(rules(candidate({ roomId: "room-1" }), [existing()])).toEqual(["ROOM_BUSY"]);
  });

  it("treats back-to-back lessons as not overlapping", () => {
    expect(
      rules(candidate({ roomId: "room-1", slot: at("2026-03-07", "10:00") }), [existing()]),
    ).toEqual([]);
  });

  it("never lets a moved lesson clash with itself", () => {
    expect(rules(candidate({ lessonId: "lesson-1", roomId: "room-1" }), [existing()])).toEqual([]);
  });

  it("refuses a seventh lesson for a tutor on one day", () => {
    const six = Array.from({ length: 6 }, (_, i) =>
      existing({
        id: `l${i}`,
        tutorId: "tutor-b",
        roomId: `r${i}`,
        studentIds: [],
        slot: at("2026-03-07", `${10 + i}:00`),
      }),
    );
    expect(rules(candidate({ slot: at("2026-03-07", "17:00") }), six)).toEqual(["TUTOR_DAY_FULL"]);
    expect(rules(candidate({ slot: at("2026-03-07", "17:00") }), six.slice(0, 5))).toEqual([]);
  });

  it("lets a lesson move within an over-full tutor day but not onto one", () => {
    const seven = Array.from({ length: 7 }, (_, i) =>
      existing({
        id: `l${i}`,
        tutorId: "tutor-b",
        roomId: `r${i}`,
        studentIds: [],
        slot: at("2026-03-06", `${10 + i}:00`),
      }),
    );
    const sameDay = candidate({
      lessonId: "l0",
      from: { tutorId: "tutor-b", date: "2026-03-06" },
      slot: at("2026-03-06", "18:00"),
    });
    expect(rules(sameDay, seven)).toEqual([]);
    const fromAnotherDay = {
      ...sameDay,
      lessonId: "x",
      from: { tutorId: "tutor-b", date: "2026-03-07" },
    };
    expect(rules(fromAnotherDay, seven)).toEqual(["TUTOR_DAY_FULL"]);
  });

  it("refuses Mondays and times outside 09:00–21:30", () => {
    expect(rules(candidate({ slot: at("2026-03-09", "10:00") }))).toEqual(["CLOSED_DAY"]);
    expect(rules(candidate({ slot: at("2026-03-07", "08:30") }))).toEqual(["OUTSIDE_HOURS"]);
    expect(rules(candidate({ slot: at("2026-03-07", "20:30", 90) }))).toEqual(["OUTSIDE_HOURS"]);
    expect(rules(candidate({ slot: at("2026-03-07", "20:30", 60) }))).toEqual([]);
  });

  it("refuses a time that has already passed when a clock is given", () => {
    const now = { date: "2026-03-05", minute: 17 * 60 };
    expect(
      evaluate(candidate({ slot: at("2026-03-05", "16:00") }), { sameDayLessons: [], now })[0]
        ?.rule,
    ).toBe("IN_THE_PAST");
    expect(
      evaluate(candidate({ slot: at("2026-03-05", "18:00") }), { sameDayLessons: [], now }),
    ).toEqual([]);
  });

  it("reports every broken rule at once", () => {
    const busy = existing({ tutorId: "tutor-b", roomId: "room-2", studentIds: ["student-2"] });
    expect(rules(candidate(), [busy])).toEqual(["STUDENT_BUSY", "TUTOR_BUSY", "ROOM_BUSY"]);
  });
});

describe("cut-off and calendar helpers", () => {
  it("makes a day final from 16:00 local on the day before", () => {
    expect(isAfterCutoff("2026-03-06", { date: "2026-03-05", minute: 15 * 60 + 59 })).toBe(false);
    expect(isAfterCutoff("2026-03-06", { date: "2026-03-05", minute: 16 * 60 })).toBe(true);
    expect(isAfterCutoff("2026-03-06", { date: "2026-03-06", minute: 8 * 60 })).toBe(true);
    expect(isAfterCutoff("2026-03-07", { date: "2026-03-05", minute: 17 * 60 })).toBe(false);
  });

  it("converts an instant to Da Nang wall-clock time", () => {
    expect(toLocal(new Date("2026-03-05T10:00:00Z"))).toEqual({
      date: "2026-03-05",
      minute: 17 * 60,
    });
    expect(toLocal(new Date("2026-03-05T20:00:00Z"))).toEqual({
      date: "2026-03-06",
      minute: 3 * 60,
    });
  });

  it("knows 9 March 2026 is a Monday", () => {
    expect(isoWeekday("2026-03-09")).toBe(1);
    expect(isoWeekday("2026-03-08")).toBe(7);
  });
});
