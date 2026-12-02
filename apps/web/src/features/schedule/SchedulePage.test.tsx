import type { DaySchedule, Lesson } from "@app/shared";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { jsonResponse, mockFetch, renderWithRouter } from "../../test-utils";
import { SchedulePage } from "./SchedulePage";
import {
  IDS,
  LESSON_FLAGGED,
  LESSON_MOVED,
  LESSON_PAIR,
  makeDay,
  ROOMS,
  STUDENTS,
  TUTORS,
} from "./test-fixtures";

const list = (data: unknown[]) => jsonResponse({ data, page: 1, limit: 100, total: data.length });

/** Answers the schedule plus the pick-lists the forms need. */
function mockApi(
  day: DaySchedule | (() => DaySchedule),
  onOther?: (url: string, init?: RequestInit) => Response,
) {
  return mockFetch((url, init) => {
    if (url.startsWith("/api/v1/schedule")) {
      return jsonResponse({ data: typeof day === "function" ? day() : day });
    }
    if (url.startsWith("/api/v1/tutors")) return list(TUTORS);
    if (url.startsWith("/api/v1/rooms")) return list(ROOMS);
    if (url.startsWith("/api/v1/students")) return list(STUDENTS);
    return onOther?.(url, init) ?? jsonResponse({}, { status: 404 });
  });
}

describe("SchedulePage", () => {
  it("shows a loading state first", () => {
    mockFetch(() => new Promise<Response>(() => {}));
    renderWithRouter(<SchedulePage />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading schedule");
  });

  it("shows the empty state when the day has no lessons", async () => {
    mockApi(makeDay({ lessons: [] }));
    renderWithRouter(<SchedulePage />, "/?date=2026-03-06");

    expect(await screen.findByText("No lessons on this day")).toBeInTheDocument();
  });

  it("shows an error state with a working retry", async () => {
    let calls = 0;
    mockFetch(() => {
      calls += 1;
      if (calls === 1) {
        return jsonResponse(
          { error: { code: "INTERNAL_ERROR", message: "boom", requestId: "req-9" } },
          { status: 500 },
        );
      }
      return jsonResponse({ data: makeDay() });
    });
    renderWithRouter(<SchedulePage />);

    expect(await screen.findByText("Could not load the schedule.")).toBeInTheDocument();
    expect(screen.getByText("Reference: req-9")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Friday 6 March 2026")).toBeInTheDocument();
  });

  it("asks for the pinned today when there is no date in the URL, then shows what came back", async () => {
    const fetchMock = mockApi(makeDay({ date: "2026-03-05" }));
    renderWithRouter(<SchedulePage />);

    expect(
      await screen.findByRole("heading", { name: "Thursday 5 March 2026" }),
    ).toBeInTheDocument();
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe("/api/v1/schedule");
    expect(screen.getByText("Now: Thu 5 Mar 2026, 17:00 (pinned)")).toBeInTheDocument();
  });

  it("links to the previous and next day and badges a final day", async () => {
    const fetchMock = mockApi(makeDay());
    renderWithRouter(<SchedulePage />, "/?date=2026-03-06");

    expect(await screen.findByRole("link", { name: /Previous day/ })).toHaveAttribute(
      "href",
      "/?date=2026-03-05",
    );
    expect(screen.getByRole("link", { name: /Next day/ })).toHaveAttribute(
      "href",
      "/?date=2026-03-07",
    );
    expect(screen.getByText("Final — changes now show to tutors")).toBeInTheDocument();
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe("/api/v1/schedule?date=2026-03-06");
  });

  it("flags a closed day", async () => {
    mockApi(makeDay({ date: "2026-03-09", isClosedDay: true, isFinal: false, lessons: [] }));
    renderWithRouter(<SchedulePage />, "/?date=2026-03-09");

    expect(await screen.findByText("Closed (Monday)")).toBeInTheDocument();
    expect(screen.queryByText(/Final —/)).not.toBeInTheDocument();
  });

  it("lists lessons under their room, with a dash for an empty room", async () => {
    mockApi(makeDay({ lessons: [LESSON_PAIR, LESSON_FLAGGED] }));
    renderWithRouter(<SchedulePage />, "/?date=2026-03-06");

    const r1 = await screen.findByRole("region", { name: "R1" });
    expect(within(r1).getByText("11:00–12:30")).toBeInTheDocument();
    expect(within(r1).getByText(/Tran Bao Long & Nguyen Thi Ha/)).toBeInTheDocument();
    expect(within(r1).getByText("exam pair")).toBeInTheDocument();
    expect(within(r1).getByText("L009+L010")).toBeInTheDocument();

    const r2 = screen.getByRole("region", { name: "R2" });
    expect(within(r2).getByText("09:00–10:00")).toBeInTheDocument();
    expect(within(r2).getByText("Pham Duc")).toBeInTheDocument();

    expect(within(screen.getByRole("region", { name: "R3" })).getByText("—")).toBeInTheDocument();
  });

  it("warns about an imported row that broke a rule", async () => {
    mockApi(makeDay({ lessons: [LESSON_FLAGGED] }));
    renderWithRouter(<SchedulePage />, "/?date=2026-03-06");

    expect(
      await screen.findByText(
        "⚠ Imported: Tran Bao Long already has a lesson 09:00–10:30 (R1, Le Thu)",
      ),
    ).toBeInTheDocument();
  });

  it("shows what changed after the cut-off", async () => {
    const cancelled = {
      ...LESSON_PAIR,
      id: IDS.lessonB,
      status: "cancelled" as const,
      changesAfterCutoff: [
        {
          kind: "cancelled" as const,
          before: null,
          after: {
            date: "2026-03-06",
            startTime: "11:00",
            durationMin: 90,
            roomCode: "R1",
            tutorName: "Le Thu",
            status: "cancelled" as const,
          },
          afterCutoff: true,
          reason: null,
          changedAt: "2026-03-05T10:00:00.000Z",
        },
      ],
    };
    mockApi(makeDay({ lessons: [LESSON_MOVED, cancelled] }));
    renderWithRouter(<SchedulePage />, "/?date=2026-03-06");

    expect(
      await screen.findByText("↻ Changed after cut-off — was 09:00 R3 (Le Thu) · family asked"),
    ).toBeInTheDocument();
    expect(screen.getByText("↻ Cancelled after cut-off")).toBeInTheDocument();
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
    // A cancelled lesson cannot be moved.
    expect(screen.getAllByRole("button", { name: /^Move / })).toHaveLength(1);
  });

  it("books a lesson from the panel, shows the confirmation and refetches", async () => {
    let day = makeDay({ lessons: [] });
    mockApi(
      () => day,
      (url, init) => {
        if (url !== "/api/v1/lessons" || init?.method !== "POST") {
          return jsonResponse({}, { status: 404 });
        }
        day = makeDay({ lessons: [LESSON_PAIR] });
        return jsonResponse({ data: LESSON_PAIR }, { status: 201 });
      },
    );
    renderWithRouter(<SchedulePage />, "/?date=2026-03-06");

    await userEvent.click(await screen.findByRole("button", { name: "Book a lesson" }));
    const form = await screen.findByRole("form", { name: "Book a lesson" });
    await userEvent.selectOptions(within(form).getByLabelText("Tutor"), "Le Thu");
    await userEvent.selectOptions(within(form).getByLabelText("Room"), "R1");
    await userEvent.selectOptions(within(form).getByLabelText("Student"), "Tran Bao Long");
    fireEvent.change(within(form).getByLabelText("Start time"), { target: { value: "11:00" } });
    await userEvent.click(within(form).getByRole("button", { name: "Book lesson" }));

    expect(
      await screen.findByText("Booked Tran Bao Long & Nguyen Thi Ha 11:00–12:30 in R1"),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "Book a lesson" })).not.toBeInTheDocument(),
    );
    // The schedule was refetched and now shows the lesson.
    expect(await screen.findByRole("region", { name: "R1" })).toHaveTextContent("11:00–12:30");
  });

  it("opens a block to show it in full and folds it away with Escape", async () => {
    mockApi(makeDay({ lessons: [LESSON_FLAGGED] }));
    renderWithRouter(<SchedulePage />, "/?date=2026-03-06");

    const r2 = await screen.findByRole("region", { name: "R2" });
    const toggle = within(r2).getByRole("button", { expanded: false });
    await userEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    // Still the same list item: nothing is duplicated into a second popup.
    expect(within(r2).getAllByRole("listitem")).toHaveLength(1);

    await userEvent.keyboard("{Escape}");

    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("shows lessons that overlap in one room side by side", async () => {
    const takeover = {
      ...LESSON_MOVED,
      id: IDS.lessonA,
      sourceRef: "L099",
      room: ROOMS[1] as Lesson["room"],
    };
    const cancelled = { ...LESSON_MOVED, status: "cancelled" as const, sourceRef: "L098" };
    mockApi(makeDay({ lessons: [cancelled, takeover] }));
    renderWithRouter(<SchedulePage />, "/?date=2026-03-06");

    const r2 = await screen.findByRole("region", { name: "R2" });
    const items = within(r2).getAllByRole("listitem");

    expect(items).toHaveLength(2);
    expect(items.map((item) => item.style.width)).toEqual(["calc(50% - 4px)", "calc(50% - 4px)"]);
  });

  it("moves a lesson from its block and confirms with a friendly notice", async () => {
    const moved = {
      ...LESSON_FLAGGED,
      room: ROOMS[2] as Lesson["room"],
      startTime: "14:30",
      endTime: "15:30",
    };
    mockApi(makeDay({ lessons: [LESSON_FLAGGED] }), (url, init) => {
      if (url !== `/api/v1/lessons/${IDS.lessonB}/move` || init?.method !== "POST") {
        return jsonResponse({}, { status: 404 });
      }
      return jsonResponse({ data: moved });
    });
    renderWithRouter(<SchedulePage />, "/?date=2026-03-06");

    const item = within(await screen.findByRole("region", { name: "R2" })).getByRole("listitem");
    await userEvent.click(
      within(item).getByRole("button", { name: "Move Tran Bao Long at 09:00" }),
    );
    const form = await within(item).findByRole("form", { name: "Move lesson" });
    await userEvent.type(within(form).getByLabelText("Reason"), "family asked");
    await userEvent.click(within(form).getByRole("button", { name: "Move lesson" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Moved Tran Bao Long to Fri 6 Mar, 14:30–15:30 in R3",
    );
  });
});
