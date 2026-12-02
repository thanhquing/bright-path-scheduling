import { CENTRE_RULES, type Lesson, type MoveLessonInput, moveLessonSchema } from "@app/shared";
import { type FormEvent, useState } from "react";
import { Button, Field, Input, Select, Spinner } from "../../../components/ui";
import { useMoveLesson, useRooms, useTutors } from "../api";
import { type FormProblems, problemsFrom } from "../errors";
import { RuleViolations } from "./RuleViolations";

interface MoveLessonFormProps {
  lesson: Lesson;
  onMoved: (lesson: Lesson) => void;
  onCancel: () => void;
}

const NO_PROBLEMS: FormProblems = { fields: {}, rules: [], message: null };

export function MoveLessonForm({ lesson, onMoved, onCancel }: MoveLessonFormProps) {
  const tutors = useTutors();
  const rooms = useRooms();
  const move = useMoveLesson(lesson.id);

  const [date, setDate] = useState(lesson.date);
  const [startTime, setStartTime] = useState(lesson.startTime);
  const [roomId, setRoomId] = useState(lesson.room.id);
  const [tutorId, setTutorId] = useState(lesson.tutor.id);
  const [durationMin, setDurationMin] = useState(
    String(lesson.durationMin === 90 ? 90 : CENTRE_RULES.durationsMin[0]),
  );
  const [reason, setReason] = useState("");
  const [problems, setProblems] = useState<FormProblems>(NO_PROBLEMS);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    // Only send what changes: omitted fields keep the lesson's current value.
    const input: Record<keyof MoveLessonInput, unknown> = {
      date: date === "" ? undefined : date,
      startTime: startTime === "" ? undefined : startTime,
      durationMin: Number(durationMin) === lesson.durationMin ? undefined : Number(durationMin),
      roomId: roomId === lesson.room.id ? undefined : roomId,
      tutorId: tutorId === lesson.tutor.id ? undefined : tutorId,
      reason,
    };
    const parsed = moveLessonSchema.safeParse(input);
    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        if (!fields[key]) fields[key] = issue.message;
      }
      setProblems({ fields, rules: [], message: null });
      return;
    }

    setProblems(NO_PROBLEMS);
    move.mutate(parsed.data, {
      onSuccess: (moved) => onMoved(moved),
      onError: (error) => setProblems(problemsFrom(error, "Could not move the lesson.")),
    });
  }

  if (tutors.isPending || rooms.isPending) {
    return <Spinner label="Loading tutors and rooms" />;
  }
  if (tutors.isError || rooms.isError) {
    return (
      <p role="alert" className="text-sm text-red-700">
        Could not load tutors and rooms. Cancel and try again.
      </p>
    );
  }

  const { fields } = problems;

  return (
    <form onSubmit={handleSubmit} noValidate aria-label="Move lesson" className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Date" error={fields.date}>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Start time" error={fields.startTime}>
          <Input
            type="time"
            step={900}
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
          />
        </Field>
        <Field label="Room" error={fields.roomId}>
          <Select value={roomId} onChange={(e) => setRoomId(e.target.value)}>
            {rooms.data.map((room) => (
              <option key={room.id} value={room.id}>
                {room.code}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Tutor" error={fields.tutorId}>
          <Select value={tutorId} onChange={(e) => setTutorId(e.target.value)}>
            {tutors.data.map((tutor) => (
              <option key={tutor.id} value={tutor.id}>
                {tutor.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Duration" error={fields.durationMin}>
          <Select value={durationMin} onChange={(e) => setDurationMin(e.target.value)}>
            {CENTRE_RULES.durationsMin.map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes} min
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Reason" error={fields.reason}>
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={200}
            autoComplete="off"
          />
        </Field>
      </div>

      <RuleViolations heading="Can't move this lesson:" issues={problems.rules} />
      {problems.message ? (
        <p role="alert" className="text-sm text-red-700">
          {problems.message}
        </p>
      ) : null}

      <div className="flex gap-2">
        <Button type="submit" disabled={move.isPending}>
          {move.isPending ? "Moving…" : "Move lesson"}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
