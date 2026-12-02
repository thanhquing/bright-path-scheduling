import type { Lesson } from "@app/shared";

/** The centre's usual teaching window; the grid grows only if a lesson falls outside it. */
export const DEFAULT_START_MIN = 9 * 60;
export const DEFAULT_END_MIN = 21 * 60 + 30;

export interface GridRange {
  startMin: number;
  endMin: number;
}

export interface PlacedLesson {
  lesson: Lesson;
  startMin: number;
  endMin: number;
  /** Side-by-side lane inside the room column, 0-based. */
  lane: number;
  /** How many lanes the overlapping group needs (1 when nothing overlaps). */
  lanes: number;
}

/** `09:30` → 570. */
export function toMinutes(time: string): number {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

/** 09:00–21:30, widened to whole hours / half hours around any lesson outside it. */
export function gridRange(lessons: Lesson[]): GridRange {
  let startMin = DEFAULT_START_MIN;
  let endMin = DEFAULT_END_MIN;
  for (const lesson of lessons) {
    startMin = Math.min(startMin, Math.floor(toMinutes(lesson.startTime) / 60) * 60);
    endMin = Math.max(endMin, Math.ceil(toMinutes(lesson.endTime) / 30) * 30);
  }
  return { startMin, endMin };
}

/** Every full hour inside the range, as minutes since midnight. */
export function hourMarks({ startMin, endMin }: GridRange): number[] {
  const marks: number[] = [];
  for (let min = Math.ceil(startMin / 60) * 60; min <= endMin; min += 60) marks.push(min);
  return marks;
}

export function formatClock(minutes: number): string {
  const hours = String(Math.floor(minutes / 60)).padStart(2, "0");
  return `${hours}:${String(minutes % 60).padStart(2, "0")}`;
}

/**
 * Lays one room's lessons out in time order. Lessons that overlap (a cancelled lesson and the
 * booking that took over its slot) share the width of the column instead of covering each other.
 */
export function placeLessons(lessons: Lesson[]): PlacedLesson[] {
  const timed = lessons
    .map((lesson) => {
      const startMin = toMinutes(lesson.startTime);
      const endMin = Math.max(toMinutes(lesson.endTime), startMin + 1);
      return { lesson, startMin, endMin };
    })
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  const placed: PlacedLesson[] = [];
  let group: PlacedLesson[] = [];
  let laneEnds: number[] = [];
  let groupEnd = Number.NEGATIVE_INFINITY;

  const closeGroup = () => {
    for (const item of group) item.lanes = laneEnds.length;
    placed.push(...group);
    group = [];
    laneEnds = [];
  };

  for (const item of timed) {
    if (item.startMin >= groupEnd) closeGroup();
    let lane = laneEnds.findIndex((end) => end <= item.startMin);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(item.endMin);
    } else {
      laneEnds[lane] = item.endMin;
    }
    group.push({ ...item, lane, lanes: 1 });
    groupEnd = Math.max(groupEnd, item.endMin);
  }
  closeGroup();
  return placed;
}
