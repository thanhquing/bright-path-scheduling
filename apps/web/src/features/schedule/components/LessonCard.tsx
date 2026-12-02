import type { Lesson, LessonChange } from "@app/shared";
import { useState } from "react";
import { Button } from "../../../components/ui";
import { MoveLessonForm } from "./MoveLessonForm";

interface LessonCardProps {
  lesson: Lesson;
  /** Pinned local now, `YYYY-MM-DDTHH:mm`: lessons that have started can no longer be moved. */
  now: string;
  onMoved: (lesson: Lesson) => void;
}

function changeText(change: LessonChange): string {
  if (change.kind === "cancelled") return "Cancelled after cut-off";
  if (change.kind === "booked") return "Booked after cut-off";
  const { before, reason } = change;
  const was = before ? ` — was ${before.startTime} ${before.roomCode} (${before.tutorName})` : "";
  return `Changed after cut-off${was}${reason ? ` · ${reason}` : ""}`;
}

export function LessonCard({ lesson, now, onMoved }: LessonCardProps) {
  const [moving, setMoving] = useState(false);
  const cancelled = lesson.status === "cancelled";
  const started = `${lesson.date}T${lesson.startTime}` <= now;
  const studentNames = lesson.students.map((student) => student.fullName).join(" & ");
  const isPair = lesson.students.length > 1;

  return (
    <li
      className={`rounded-md border border-slate-200 bg-white p-2 text-sm ${
        cancelled ? "bg-slate-50 text-slate-500" : ""
      } ${moving ? "col-span-full" : ""}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold tabular-nums">
          {lesson.startTime}–{lesson.endTime}
        </span>
        <span className="flex items-center gap-1">
          {cancelled ? (
            <span className="rounded bg-slate-200 px-1.5 text-xs text-slate-700">Cancelled</span>
          ) : null}
          {lesson.status === "no_show" ? (
            <span className="rounded bg-rose-100 px-1.5 text-xs text-rose-800">No-show</span>
          ) : null}
          {lesson.sourceRef ? (
            <span className="text-xs text-slate-400">{lesson.sourceRef}</span>
          ) : null}
        </span>
      </div>

      <p className={`mt-0.5 font-medium ${cancelled ? "line-through" : ""}`}>
        {studentNames}
        {isPair ? (
          <span className="ml-1 rounded bg-violet-100 px-1.5 text-xs font-normal text-violet-800">
            exam pair
          </span>
        ) : null}
      </p>
      <p className={`text-slate-600 ${cancelled ? "line-through" : ""}`}>{lesson.tutor.name}</p>

      {lesson.importIssue ? (
        <p className="mt-1 text-xs text-amber-700">⚠ Imported: {lesson.importIssue}</p>
      ) : null}
      {lesson.changesAfterCutoff.map((change, index) => (
        // History is append-only and never reordered, so the index is a stable key.
        // biome-ignore lint/suspicious/noArrayIndexKey: append-only list
        <p key={index} className="mt-1 text-xs text-blue-700">
          ↻ {changeText(change)}
        </p>
      ))}

      {lesson.status === "booked" && !started && !moving ? (
        <Button
          variant="secondary"
          className="mt-2 px-2 py-1 text-xs"
          aria-label={`Move ${studentNames} at ${lesson.startTime}`}
          onClick={() => setMoving(true)}
        >
          Move
        </Button>
      ) : null}
      {moving ? (
        <div className="mt-3 border-t border-slate-200 pt-3">
          <MoveLessonForm
            lesson={lesson}
            onMoved={(moved) => {
              setMoving(false);
              onMoved(moved);
            }}
            onCancel={() => setMoving(false)}
          />
        </div>
      ) : null}
    </li>
  );
}
