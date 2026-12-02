import type { DaySchedule, Lesson } from "@app/shared";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { HeaderSlot } from "../../components/HeaderSlot";
import { Button, ErrorState, Spinner } from "../../components/ui";
import { ApiError } from "../../lib/api-client";
import { useSchedule } from "./api";
import { BookLessonSheet } from "./components/BookLessonSheet";
import { DayView } from "./components/DayView";
import { addDays, formatDayTitle, formatPinnedNow, formatShortDate } from "./dates";

const NOTICE_MS = 10_000;

const studentNames = (lesson: Lesson) => lesson.students.map((s) => s.fullName).join(" & ");

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "12 lessons · 1 exam pair · 4 flagged · 1 changed after cut-off", zero counts left out. */
function summaryOf(day: DaySchedule): string {
  const active = day.lessons.filter((lesson) => lesson.status !== "cancelled");
  const parts = [
    count(active.length, "lesson"),
    ...[
      [active.filter((l) => l.students.length > 1).length, "exam pair", "exam pairs"],
      [day.lessons.filter((l) => l.importIssue).length, "flagged", "flagged"],
      [
        day.lessons.filter((l) => l.changesAfterCutoff.length > 0).length,
        "changed after cut-off",
        "changed after cut-off",
      ],
      [day.lessons.length - active.length, "cancelled", "cancelled"],
    ]
      .filter(([n]) => n !== 0)
      .map(([n, one, many]) => count(Number(n), String(one), many ? String(many) : undefined)),
  ];
  return parts.join(" · ");
}

const NAV_LINK =
  "flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600";

export function SchedulePage() {
  const [params] = useSearchParams();
  // No ?date= → the API picks the pinned today and we display whatever it returns.
  const requestedDate = params.get("date") || undefined;
  const { data: day, isPending, isError, error, refetch } = useSchedule(requestedDate);
  const [bookOpen, setBookOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  if (isPending) return <Spinner label="Loading schedule" />;
  if (isError) {
    return (
      <div className="px-4 py-4">
        <ErrorState
          message="Could not load the schedule."
          requestId={error instanceof ApiError ? error.requestId : undefined}
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pt-3 pb-4">
      <HeaderSlot>
        <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-indigo-500" />
          {formatPinnedNow(day.now)}
        </span>
      </HeaderSlot>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="inline-flex items-stretch divide-x divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <Link
            to={{ pathname: "/", search: `?date=${addDays(day.date, -1)}` }}
            className={NAV_LINK}
          >
            <span aria-hidden="true">◀</span>
            <span className="max-sm:sr-only">Previous day</span>
          </Link>
          <h1 className="flex min-w-44 items-center justify-center px-3 text-sm font-semibold text-slate-900 sm:min-w-52">
            {formatDayTitle(day.date)}
          </h1>
          <Link
            to={{ pathname: "/", search: `?date=${addDays(day.date, 1)}` }}
            className={NAV_LINK}
          >
            <span className="max-sm:sr-only">Next day</span>
            <span aria-hidden="true">▶</span>
          </Link>
        </div>

        {day.date < day.now.slice(0, 10) ? (
          <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-800">
            Past day — read only
          </span>
        ) : day.isFinal ? (
          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
            Final — changes now show to tutors
          </span>
        ) : null}
        {day.isClosedDay ? (
          <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-800">
            Closed (Monday)
          </span>
        ) : null}

        <p className="text-xs text-slate-600">{summaryOf(day)}</p>

        <Button
          className="ml-auto gap-1.5"
          aria-haspopup="dialog"
          aria-expanded={bookOpen}
          onClick={() => {
            setNotice(null);
            setBookOpen(true);
          }}
        >
          <span aria-hidden="true">+</span>
          Book a lesson
        </Button>
      </div>

      <DayView
        day={day}
        onMoved={(lesson) =>
          setNotice(
            `Moved ${studentNames(lesson)} to ${formatShortDate(lesson.date)}, ${lesson.startTime}–${lesson.endTime} in ${lesson.room.code}`,
          )
        }
      />

      {bookOpen ? (
        <BookLessonSheet
          key={day.date}
          defaultDate={day.date}
          onClose={() => setBookOpen(false)}
          onBooked={(lesson) => {
            setBookOpen(false);
            setNotice(
              `Booked ${studentNames(lesson)} ${lesson.startTime}–${lesson.endTime} in ${lesson.room.code}`,
            );
          }}
        />
      ) : null}

      {notice ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex justify-center px-4">
          <div className="pointer-events-auto flex items-center gap-3 rounded-lg bg-slate-900 py-2.5 pr-2.5 pl-4 text-sm text-white shadow-lg">
            <p role="status">{notice}</p>
            <button
              type="button"
              aria-label="Dismiss notice"
              onClick={() => setNotice(null)}
              className="rounded p-1 text-slate-300 hover:bg-slate-700 hover:text-white focus-visible:outline-2 focus-visible:outline-white"
            >
              <span aria-hidden="true">✕</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
