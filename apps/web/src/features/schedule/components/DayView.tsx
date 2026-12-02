import type { DaySchedule, Lesson } from "@app/shared";
import type { CSSProperties } from "react";
import {
  formatClock,
  type GridRange,
  gridRange,
  hourMarks,
  type PlacedLesson,
  placeLessons,
} from "../schedule-grid";
import { LessonCard, type LessonPlacement } from "./LessonCard";

interface DayViewProps {
  day: DaySchedule;
  onMoved: (lesson: Lesson) => void;
}

/** Plot area inside a column: a little air above 09:00 and below the last line. */
const PLOT = "absolute inset-x-0 top-2 bottom-2";

/** Hour lines (slate-200) over half-hour lines (slate-100), repeated down the plot area. */
function gridLines({ startMin, endMin }: GridRange): CSSProperties {
  const span = endMin - startMin;
  const line = (color: string) =>
    `linear-gradient(to bottom, ${color} 0, ${color} 1px, transparent 1px)`;
  return {
    backgroundImage: `${line("var(--color-slate-200)")}, ${line("var(--color-slate-100)")}`,
    backgroundSize: `100% ${(60 / span) * 100}%, 100% ${(30 / span) * 100}%`,
  };
}

function placementOf(
  { startMin, endMin, lane, lanes }: PlacedLesson,
  range: GridRange,
  rightHalf: boolean,
): LessonPlacement {
  const span = range.endMin - range.startMin;
  const top = ((startMin - range.startMin) / span) * 100;
  const height = ((endMin - startMin) / span) * 100;
  return {
    top,
    height,
    left: (lane / lanes) * 100,
    width: 100 / lanes,
    lowerHalf: top + height / 2 > 50,
    rightHalf,
  };
}

/**
 * The whole day on one screen: a column per room, time running down the page. Blocks sit at their
 * start time and are as tall as the lesson is long; the board stretches to the space available.
 */
export function DayView({ day, onMoved }: DayViewProps) {
  const range = gridRange(day.lessons);
  const span = range.endMin - range.startMin;
  const lines = gridLines(range);

  return (
    <div className="relative min-h-[34rem] flex-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="absolute inset-0 flex overflow-auto">
        <div
          aria-hidden="true"
          className="sticky left-0 z-30 flex w-12 shrink-0 flex-col bg-white sm:w-14"
        >
          <div className="sticky top-0 z-20 h-9 shrink-0 border-b border-slate-200 bg-white" />
          <div className="relative flex-1">
            <div className={PLOT}>
              {hourMarks(range).map((min) => (
                <span
                  key={min}
                  style={{ top: `${((min - range.startMin) / span) * 100}%` }}
                  className="absolute right-2 -translate-y-1/2 text-[11px] font-medium tabular-nums leading-none text-slate-600"
                >
                  {formatClock(min)}
                </span>
              ))}
            </div>
          </div>
        </div>

        {day.rooms.map((room, roomIndex) => {
          const placed = placeLessons(day.lessons.filter((lesson) => lesson.room.id === room.id));
          const headingId = `room-${room.id}`;
          const rightHalf = roomIndex >= day.rooms.length / 2;
          return (
            <section
              key={room.id}
              aria-labelledby={headingId}
              className="flex min-w-36 flex-1 flex-col border-l border-slate-200"
            >
              <h3
                id={headingId}
                className="sticky top-0 z-20 flex h-9 shrink-0 items-center justify-center border-b border-slate-200 bg-slate-50 text-sm font-semibold text-slate-800"
              >
                {room.code}
              </h3>
              <div className="relative flex-1">
                <div className={PLOT} style={lines}>
                  {placed.length === 0 ? (
                    <p className="pt-3 text-center text-slate-400">
                      <span aria-hidden="true">—</span>
                      <span className="sr-only">No lessons</span>
                    </p>
                  ) : (
                    <ul className="absolute inset-0 m-0 list-none p-0">
                      {placed.map((item) => (
                        <LessonCard
                          key={item.lesson.id}
                          lesson={item.lesson}
                          placement={placementOf(item, range, rightHalf)}
                          now={day.now}
                          onMoved={onMoved}
                        />
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>
          );
        })}
      </div>

      {day.lessons.length === 0 ? (
        <div className="pointer-events-none absolute inset-x-0 top-1/2 z-40 flex -translate-y-1/2 justify-center">
          <p className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm ring-1 ring-slate-200">
            No lessons on this day
          </p>
        </div>
      ) : null}
    </div>
  );
}
