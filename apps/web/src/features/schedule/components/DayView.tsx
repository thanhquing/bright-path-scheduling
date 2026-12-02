import type { DaySchedule, Lesson } from "@app/shared";
import { LessonCard } from "./LessonCard";

interface DayViewProps {
  day: DaySchedule;
  onMoved: (lesson: Lesson) => void;
}

/** One row per room, lessons in time order; rooms with nothing booked show a dash. */
export function DayView({ day, onMoved }: DayViewProps) {
  return (
    <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
      {day.rooms.map((room) => {
        const lessons = day.lessons
          .filter((lesson) => lesson.room.id === room.id)
          .sort((a, b) => a.startTime.localeCompare(b.startTime));
        const headingId = `room-${room.id}`;
        return (
          <section
            key={room.id}
            aria-labelledby={headingId}
            className="grid gap-2 p-2 sm:grid-cols-[4rem_1fr]"
          >
            <h3 id={headingId} className="pt-2 text-sm font-semibold text-slate-700">
              {room.code}
            </h3>
            {lessons.length === 0 ? (
              <p className="pt-2 text-slate-400">
                <span aria-hidden="true">—</span>
                <span className="sr-only">No lessons</span>
              </p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {lessons.map((lesson) => (
                  <LessonCard key={lesson.id} lesson={lesson} now={day.now} onMoved={onMoved} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
