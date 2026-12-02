import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { jsonResponse, mockFetch, renderWithClient } from "../../../test-utils";
import { IDS, LESSON_PAIR, ROOMS, STUDENTS, TUTORS } from "../test-fixtures";
import { BookLessonForm } from "./BookLessonForm";

const list = (data: unknown[]) => jsonResponse({ data, page: 1, limit: 100, total: data.length });

/** Pick-lists answer normally; `POST /lessons` is handled by `onBook`. */
function mockApi(onBook: () => Response) {
  return mockFetch((url, init) => {
    if (url.startsWith("/api/v1/tutors")) return list(TUTORS);
    if (url.startsWith("/api/v1/rooms")) return list(ROOMS);
    if (url.startsWith("/api/v1/students")) return list(STUDENTS);
    if (url === "/api/v1/lessons" && init?.method === "POST") return onBook();
    return jsonResponse({}, { status: 404 });
  });
}

async function fillValidForm() {
  await userEvent.selectOptions(await screen.findByLabelText("Tutor"), "Le Thu");
  await userEvent.selectOptions(screen.getByLabelText("Room"), "R2");
  await userEvent.selectOptions(screen.getByLabelText("Student"), "Tran Bao Long");
  fireEvent.change(screen.getByLabelText("Start time"), { target: { value: "10:00" } });
}

const posts = (fetchMock: ReturnType<typeof mockApi>) =>
  fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");

describe("BookLessonForm", () => {
  it("labels every input and starts on the viewed date", async () => {
    mockApi(() => jsonResponse({ data: LESSON_PAIR }, { status: 201 }));
    renderWithClient(
      <BookLessonForm defaultDate="2026-03-07" onBooked={vi.fn()} onCancel={vi.fn()} />,
    );

    for (const label of [
      "Tutor",
      "Room",
      "Student",
      "Second student (exam pair)",
      "Start time",
      "Duration",
    ]) {
      expect(await screen.findByLabelText(label)).toBeInTheDocument();
    }
    expect(screen.getByLabelText("Date")).toHaveValue("2026-03-07");
    expect(screen.getByLabelText("Start time")).toHaveAttribute("step", "900");
  });

  it("shows field errors and does not call the API when nothing is chosen", async () => {
    const fetchMock = mockApi(() => jsonResponse({ data: LESSON_PAIR }, { status: 201 }));
    renderWithClient(
      <BookLessonForm defaultDate="2026-03-07" onBooked={vi.fn()} onCancel={vi.fn()} />,
    );

    await userEvent.click(await screen.findByRole("button", { name: "Book lesson" }));

    // The placeholder options carry the same words, so read the messages from the alerts.
    await screen.findAllByRole("alert");
    const messages = screen.getAllByRole("alert").map((alert) => alert.textContent);
    expect(messages).toEqual([
      "Choose a tutor",
      "Choose a room",
      "Choose a student",
      "Start time is required",
    ]);
    expect(screen.getByLabelText("Tutor")).toBeInvalid();
    expect(posts(fetchMock)).toHaveLength(0);
  });

  it("posts the chosen values and reports the booked lesson", async () => {
    const fetchMock = mockApi(() => jsonResponse({ data: LESSON_PAIR }, { status: 201 }));
    const onBooked = vi.fn();
    renderWithClient(
      <BookLessonForm defaultDate="2026-03-07" onBooked={onBooked} onCancel={vi.fn()} />,
    );

    await fillValidForm();
    await userEvent.selectOptions(
      screen.getByLabelText("Second student (exam pair)"),
      "Nguyen Thi Ha",
    );
    await userEvent.selectOptions(screen.getByLabelText("Duration"), "90 min");
    await userEvent.click(screen.getByRole("button", { name: "Book lesson" }));

    await waitFor(() => expect(onBooked).toHaveBeenCalledWith(LESSON_PAIR));
    const [, init] = posts(fetchMock)[0] ?? [];
    expect(JSON.parse(String(init?.body))).toEqual({
      tutorId: IDS.tutorLe,
      roomId: IDS.roomR2,
      studentIds: [IDS.studentLong, IDS.studentHa],
      date: "2026-03-07",
      startTime: "10:00",
      durationMin: 90,
    });
  });

  it("lists each broken rule from a 409 refusal and keeps the form open", async () => {
    const onBooked = vi.fn();
    mockApi(() =>
      jsonResponse(
        {
          error: {
            code: "CONFLICT",
            message: "Booking breaks scheduling rules",
            details: [
              {
                rule: "STUDENT_BUSY",
                message: "Tran Bao Long already has a lesson 09:00–10:30 (R3, Le Thu)",
                conflictingLessonId: IDS.lessonA,
              },
              { rule: "ROOM_BUSY", message: "R2 is taken 09:30–10:30 by Pham Duc" },
            ],
            requestId: "req-2",
          },
        },
        { status: 409 },
      ),
    );
    renderWithClient(
      <BookLessonForm defaultDate="2026-03-07" onBooked={onBooked} onCancel={vi.fn()} />,
    );

    await fillValidForm();
    await userEvent.click(screen.getByRole("button", { name: "Book lesson" }));

    expect(await screen.findByText("Can't book this lesson:")).toBeInTheDocument();
    expect(
      screen.getByText("Tran Bao Long already has a lesson 09:00–10:30 (R3, Le Thu)"),
    ).toBeInTheDocument();
    expect(screen.getByText("R2 is taken 09:30–10:30 by Pham Duc")).toBeInTheDocument();
    expect(screen.getAllByText("✕")).toHaveLength(2);
    expect(onBooked).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Book lesson" })).toBeEnabled();
  });

  it("shows server-side field messages from a 422", async () => {
    mockApi(() =>
      jsonResponse(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Validation failed",
            details: [{ path: "startTime", message: "Time must be HH:mm (24-hour)" }],
            requestId: "req-3",
          },
        },
        { status: 422 },
      ),
    );
    renderWithClient(
      <BookLessonForm defaultDate="2026-03-07" onBooked={vi.fn()} onCancel={vi.fn()} />,
    );

    await fillValidForm();
    await userEvent.click(screen.getByRole("button", { name: "Book lesson" }));

    expect(await screen.findByText("Time must be HH:mm (24-hour)")).toBeInTheDocument();
  });

  it("disables the submit button while the request is in flight", async () => {
    mockFetch((url, init) => {
      if (url.startsWith("/api/v1/tutors")) return list(TUTORS);
      if (url.startsWith("/api/v1/rooms")) return list(ROOMS);
      if (url.startsWith("/api/v1/students")) return list(STUDENTS);
      if (init?.method === "POST") return new Promise<Response>(() => {}) as unknown as Response;
      return jsonResponse({}, { status: 404 });
    });
    renderWithClient(
      <BookLessonForm defaultDate="2026-03-07" onBooked={vi.fn()} onCancel={vi.fn()} />,
    );

    await fillValidForm();
    await userEvent.click(screen.getByRole("button", { name: "Book lesson" }));

    expect(await screen.findByRole("button", { name: "Booking…" })).toBeDisabled();
  });
});
