import type { Lesson } from "@app/shared";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Button, Card, EmptyState, ErrorState, Spinner } from "../../components/ui";
import { ApiError } from "../../lib/api-client";
import { useSchedule } from "./api";
import { BookLessonForm } from "./components/BookLessonForm";
import { DayView } from "./components/DayView";
import { addDays, formatDayTitle, formatPinnedNow } from "./dates";

const studentNames = (lesson: Lesson) => lesson.students.map((s) => s.fullName).join(" & ");

export function SchedulePage() {
  const [params] = useSearchParams();
  // No ?date= → the API picks the pinned today and we display whatever it returns.
  const requestedDate = params.get("date") || undefined;
  const { data: day, isPending, isError, error, refetch } = useSchedule(requestedDate);
  const [bookOpen, setBookOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  if (isPending) return <Spinner label="Loading schedule" />;
  if (isError) {
    return (
      <ErrorState
        message="Could not load the schedule."
        requestId={error instanceof ApiError ? error.requestId : undefined}
        onRetry={() => void refetch()}
      />
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">{formatPinnedNow(day.now)}</p>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link
            to={{ pathname: "/", search: `?date=${addDays(day.date, -1)}` }}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-100"
          >
            ◀ Previous day
          </Link>
          <h1 className="min-w-48 text-center text-xl font-semibold">{formatDayTitle(day.date)}</h1>
          <Link
            to={{ pathname: "/", search: `?date=${addDays(day.date, 1)}` }}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-100"
          >
            Next day ▶
          </Link>
        </div>
        <Button
          aria-expanded={bookOpen}
          onClick={() => {
            setNotice(null);
            setBookOpen((open) => !open);
          }}
        >
          Book a lesson
        </Button>
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        {day.date < day.now.slice(0, 10) ? (
          <span className="rounded bg-slate-200 px-2 py-0.5 text-slate-800">
            Past day — read only
          </span>
        ) : day.isFinal ? (
          <span className="rounded bg-emerald-100 px-2 py-0.5 text-emerald-800">
            Final — changes now show to tutors
          </span>
        ) : null}
        {day.isClosedDay ? (
          <span className="rounded bg-slate-200 px-2 py-0.5 text-slate-800">Closed (Monday)</span>
        ) : null}
      </div>

      {notice ? (
        <p
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
        >
          {notice}
        </p>
      ) : null}

      {bookOpen ? (
        <Card>
          <BookLessonForm
            key={day.date}
            defaultDate={day.date}
            onCancel={() => setBookOpen(false)}
            onBooked={(lesson) => {
              setBookOpen(false);
              setNotice(
                `Booked ${studentNames(lesson)} ${lesson.startTime}–${lesson.endTime} in ${lesson.room.code}`,
              );
            }}
          />
        </Card>
      ) : null}

      {day.lessons.length === 0 ? (
        <EmptyState title="No lessons on this day" />
      ) : (
        <DayView
          day={day}
          onMoved={(lesson) =>
            setNotice(
              `Moved ${studentNames(lesson)} to ${lesson.date} ${lesson.startTime}–${lesson.endTime} in ${lesson.room.code}`,
            )
          }
        />
      )}
    </div>
  );
}
