import { describe, expect, it } from "vitest";
import { gridRange, hourMarks, placeLessons } from "./schedule-grid";
import { LESSON_FLAGGED, LESSON_MOVED, LESSON_PAIR } from "./test-fixtures";

const at = (id: string, startTime: string, endTime: string) => ({
  ...LESSON_FLAGGED,
  id,
  startTime,
  endTime,
});

describe("placeLessons", () => {
  it("gives a lone lesson the whole column", () => {
    expect(placeLessons([LESSON_PAIR])).toMatchObject([{ lane: 0, lanes: 1 }]);
  });

  it("keeps back-to-back lessons in one lane", () => {
    const placed = placeLessons([at("b", "10:00", "11:00"), at("a", "09:00", "10:00")]);

    expect(placed.map((p) => [p.lesson.id, p.lane, p.lanes])).toEqual([
      ["a", 0, 1],
      ["b", 0, 1],
    ]);
  });

  it("splits overlapping lessons into side-by-side lanes", () => {
    const placed = placeLessons([at("a", "09:00", "10:30"), at("b", "10:00", "11:00")]);

    expect(placed.map((p) => [p.lesson.id, p.lane, p.lanes])).toEqual([
      ["a", 0, 2],
      ["b", 1, 2],
    ]);
  });

  it("reuses a freed lane and sizes each overlap group on its own", () => {
    const placed = placeLessons([
      at("a", "09:00", "10:30"),
      at("b", "09:30", "10:00"),
      at("c", "10:00", "11:00"),
      at("d", "13:00", "14:00"),
    ]);

    expect(placed.map((p) => [p.lesson.id, p.lane, p.lanes])).toEqual([
      ["a", 0, 2],
      ["b", 1, 2],
      ["c", 1, 2],
      ["d", 0, 1],
    ]);
  });
});

describe("gridRange", () => {
  it("covers 09:00–21:30 for an ordinary day", () => {
    expect(gridRange([LESSON_PAIR, LESSON_MOVED])).toEqual({ startMin: 540, endMin: 1290 });
  });

  it("widens for a lesson outside opening hours", () => {
    expect(gridRange([at("a", "08:15", "09:15"), at("b", "21:00", "22:15")])).toEqual({
      startMin: 480,
      endMin: 1350,
    });
  });
});

describe("hourMarks", () => {
  it("lists every full hour from 09:00 to 21:00", () => {
    const marks = hourMarks({ startMin: 540, endMin: 1290 });

    expect(marks[0]).toBe(540);
    expect(marks.at(-1)).toBe(1260);
    expect(marks).toHaveLength(13);
  });
});
