import { bookLessonSchema, CENTRE_RULES, type Lesson } from "@app/shared";
import { type FormEvent, useState } from "react";
import { Button, Field, Input, Select, Spinner } from "../../../components/ui";
import { useBookLesson, useRooms, useStudents, useTutors } from "../api";
import { type FormProblems, problemsFrom } from "../errors";
import { RuleViolations } from "./RuleViolations";

interface BookLessonFormProps {
  /** The day being viewed; the date field starts here. */
  defaultDate: string;
  onBooked: (lesson: Lesson) => void;
  onCancel: () => void;
}

const NO_PROBLEMS: FormProblems = { fields: {}, rules: [], message: null };

export function BookLessonForm({ defaultDate, onBooked, onCancel }: BookLessonFormProps) {
  const tutors = useTutors();
  const rooms = useRooms();
  const students = useStudents();
  const book = useBookLesson();

  const [tutorId, setTutorId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [secondStudentId, setSecondStudentId] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [startTime, setStartTime] = useState("");
  const [durationMin, setDurationMin] = useState("60");
  const [problems, setProblems] = useState<FormProblems>(NO_PROBLEMS);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    // Same schema the API uses: client and server cannot disagree.
    const parsed = bookLessonSchema.safeParse({
      tutorId,
      roomId,
      studentIds: [studentId, secondStudentId].filter((id) => id !== ""),
      date: date === "" ? undefined : date,
      startTime: startTime === "" ? undefined : startTime,
      durationMin: Number(durationMin),
    });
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
    book.mutate(parsed.data, {
      onSuccess: (booked) => onBooked(booked),
      onError: (error) => setProblems(problemsFrom(error, "Could not book the lesson.")),
    });
  }

  if (tutors.isPending || rooms.isPending || students.isPending) {
    return <Spinner label="Loading tutors, rooms and students" />;
  }
  if (tutors.isError || rooms.isError || students.isError) {
    return (
      <p role="alert" className="text-sm text-red-700">
        Could not load tutors, rooms and students. Close this panel and try again.
      </p>
    );
  }

  const { fields } = problems;

  return (
    <form onSubmit={handleSubmit} noValidate aria-label="Book a lesson" className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Tutor" error={fields.tutorId}>
          <Select value={tutorId} onChange={(e) => setTutorId(e.target.value)}>
            <option value="">Choose a tutor</option>
            {tutors.data.map((tutor) => (
              <option key={tutor.id} value={tutor.id}>
                {tutor.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Room" error={fields.roomId}>
          <Select value={roomId} onChange={(e) => setRoomId(e.target.value)}>
            <option value="">Choose a room</option>
            {rooms.data.map((room) => (
              <option key={room.id} value={room.id}>
                {room.code}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Student" error={fields.studentIds}>
          <Select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
            <option value="">Choose a student</option>
            {students.data.map((student) => (
              <option key={student.id} value={student.id}>
                {student.fullName}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Second student (exam pair)">
          <Select value={secondStudentId} onChange={(e) => setSecondStudentId(e.target.value)}>
            <option value="">None</option>
            {students.data.map((student) => (
              <option key={student.id} value={student.id}>
                {student.fullName}
              </option>
            ))}
          </Select>
        </Field>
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
        <Field label="Duration" error={fields.durationMin}>
          <Select value={durationMin} onChange={(e) => setDurationMin(e.target.value)}>
            {CENTRE_RULES.durationsMin.map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes} min
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <RuleViolations heading="Can't book this lesson:" issues={problems.rules} />
      {problems.message ? (
        <p role="alert" className="text-sm text-red-700">
          {problems.message}
        </p>
      ) : null}

      <div className="flex gap-2">
        <Button type="submit" disabled={book.isPending}>
          {book.isPending ? "Booking…" : "Book lesson"}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
