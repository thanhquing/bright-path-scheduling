import type { Lesson, LessonChange } from "@app/shared";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { MoveLessonForm } from "./MoveLessonForm";

/** Where a lesson sits inside its room column; every number is a percentage of the column. */
export interface LessonPlacement {
  top: number;
  height: number;
  left: number;
  width: number;
  /** Vertical centre is in the lower half: overlays grow upwards so they stay on the board. */
  lowerHalf: boolean;
  /** Column is in the right half: the move popover opens towards the left. */
  rightHalf: boolean;
}

interface LessonCardProps {
  lesson: Lesson;
  placement: LessonPlacement;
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

/** Colour says what needs attention: cancelled, no-show, import warning, post-cut-off change. */
function toneClass(lesson: Lesson): string {
  if (lesson.status === "cancelled") return "border-slate-300 border-l-slate-400 bg-slate-100";
  if (lesson.status === "no_show") return "border-rose-200 border-l-rose-500 bg-rose-50";
  if (lesson.importIssue) return "border-amber-300 border-l-amber-500 bg-amber-50";
  if (lesson.changesAfterCutoff.length > 0) return "border-blue-300 border-l-blue-500 bg-blue-50";
  return "border-slate-200 border-l-indigo-500 bg-white";
}

function blockStyle(
  { top, height, left, width, lowerHalf }: LessonPlacement,
  expanded: boolean,
): CSSProperties {
  if (!expanded) {
    return {
      top: `calc(${top}% + 1px)`,
      height: `calc(${height}% - 2px)`,
      left: `calc(${left}% + 2px)`,
      width: `calc(${width}% - 4px)`,
    };
  }
  // Expanded: full column width, as tall as the content needs, growing away from the board edge.
  return {
    ...(lowerHalf
      ? { bottom: `calc(${100 - top - height}% + 1px)` }
      : { top: `calc(${top}% + 1px)` }),
    minHeight: `calc(${height}% - 2px)`,
    left: "2px",
    width: "calc(100% - 4px)",
  };
}

export function LessonCard({ lesson, placement, now, onMoved }: LessonCardProps) {
  const [moving, setMoving] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const itemRef = useRef<HTMLLIElement>(null);
  const moveButtonRef = useRef<HTMLButtonElement>(null);
  const wasMoving = useRef(false);

  const cancelled = lesson.status === "cancelled";
  const started = `${lesson.date}T${lesson.startTime}` <= now;
  const studentNames = lesson.students.map((student) => student.fullName).join(" & ");
  const isPair = lesson.students.length > 1;
  const movable = lesson.status === "booked" && !started;
  const hasNotes = lesson.importIssue !== null || lesson.changesAfterCutoff.length > 0;
  const open = expanded || moving;
  const narrow = placement.width < 100;

  // Escape closes the form first, then the details; a click elsewhere folds the details away.
  useEffect(() => {
    if (!expanded && !moving) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (moving) setMoving(false);
      else setExpanded(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!moving && !itemRef.current?.contains(event.target as Node)) setExpanded(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [expanded, moving]);

  // Hand focus back to the Move button when the form closes (cancel, Escape or success).
  useEffect(() => {
    if (wasMoving.current && !moving) moveButtonRef.current?.focus();
    wasMoving.current = moving;
  }, [moving]);

  const summary = [
    `${lesson.startTime}–${lesson.endTime}`,
    studentNames,
    lesson.tutor.name,
    ...(lesson.importIssue ? [`⚠ Imported: ${lesson.importIssue}`] : []),
    ...lesson.changesAfterCutoff.map((change) => `↻ ${changeText(change)}`),
  ].join(" · ");

  const lineClamp = expanded ? "" : "line-clamp-1";

  return (
    <li
      ref={itemRef}
      style={blockStyle(placement, expanded)}
      className={`absolute rounded-md border border-l-4 text-[11px] leading-[13px] text-slate-900 shadow-sm transition-shadow ${toneClass(lesson)} ${
        open
          ? "z-40 shadow-lg"
          : "z-10 focus-within:z-20 focus-within:shadow-md hover:z-20 hover:shadow-md"
      }`}
    >
      <button
        type="button"
        aria-expanded={expanded}
        title={summary}
        onClick={() => setExpanded((value) => !value)}
        className={`block w-full rounded-[inherit] px-1.5 py-0.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600 ${
          expanded ? (movable ? "pb-8" : "") : "h-full overflow-hidden"
        } ${cancelled ? "text-slate-600" : ""}`}
      >
        <span className="flex items-center gap-1">
          <span className="shrink-0 font-semibold tabular-nums">
            {lesson.startTime}–{lesson.endTime}
          </span>
          {lesson.importIssue ? (
            <span aria-hidden="true" className="shrink-0 font-semibold text-amber-700">
              ⚠
            </span>
          ) : null}
          {lesson.changesAfterCutoff.length > 0 ? (
            <span aria-hidden="true" className="shrink-0 font-semibold text-blue-700">
              ↻
            </span>
          ) : null}
          {isPair ? (
            <span className="shrink-0 rounded bg-violet-100 px-1 text-[10px] font-medium leading-4 text-violet-800">
              exam pair
            </span>
          ) : null}
          {cancelled ? (
            <span className="shrink-0 rounded bg-slate-200 px-1 text-[10px] font-medium leading-4 text-slate-700">
              Cancelled
            </span>
          ) : null}
          {lesson.status === "no_show" ? (
            <span className="shrink-0 rounded bg-rose-100 px-1 text-[10px] font-medium leading-4 text-rose-800">
              No-show
            </span>
          ) : null}
          {lesson.sourceRef ? (
            <span className="ml-auto min-w-0 truncate text-[10px] text-slate-600">
              {lesson.sourceRef}
            </span>
          ) : null}
        </span>
        <span
          className={`block text-xs font-medium leading-[14px] ${
            expanded ? "" : isPair ? "line-clamp-2" : "line-clamp-1"
          } ${cancelled ? "line-through" : ""}`}
        >
          {studentNames}
        </span>
        <span
          className={`block text-slate-700 ${lineClamp} ${cancelled ? "line-through" : ""} ${
            movable && !expanded ? (narrow ? "pr-5" : "pr-14") : ""
          }`}
        >
          {lesson.tutor.name}
        </span>
        {hasNotes ? (
          // Always in the DOM (screen readers, tests); only shown once the block is opened.
          <span
            className={
              expanded ? "mt-1.5 block space-y-1 border-t border-black/10 pt-1.5" : "sr-only"
            }
          >
            {lesson.importIssue ? (
              <span className="block text-amber-900">⚠ Imported: {lesson.importIssue}</span>
            ) : null}
            {lesson.changesAfterCutoff.map((change, index) => (
              // History is append-only and never reordered, so the index is a stable key.
              // biome-ignore lint/suspicious/noArrayIndexKey: append-only list
              <span key={index} className="block text-blue-900">
                ↻ {changeText(change)}
              </span>
            ))}
          </span>
        ) : null}
      </button>

      {movable && !moving ? (
        <button
          ref={moveButtonRef}
          type="button"
          aria-label={`Move ${studentNames} at ${lesson.startTime}`}
          onClick={() => setMoving(true)}
          className="absolute right-1 bottom-1 z-10 inline-flex items-center gap-0.5 rounded border border-indigo-200 bg-white px-1.5 py-0.5 text-[10px] font-medium leading-3 text-indigo-700 shadow-sm hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="size-2.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M2 5h11M10 2l3 3-3 3M14 11H3M6 8l-3 3 3 3" />
          </svg>
          <span className={narrow && !expanded ? "sr-only" : "max-sm:sr-only"}>Move</span>
        </button>
      ) : null}

      {moving ? (
        <div
          className={`absolute z-50 max-h-[min(34rem,85dvh)] w-80 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3 text-sm leading-normal font-normal text-slate-900 shadow-xl ring-1 ring-black/5 ${
            placement.rightHalf ? "right-full mr-2" : "left-full ml-2"
          } ${placement.lowerHalf ? "bottom-0" : "top-0"}`}
        >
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
