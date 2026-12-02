import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { jsonResponse, mockFetch, renderWithClient } from "../../../test-utils";
import { IDS, LESSON_FLAGGED, ROOMS, TUTORS } from "../test-fixtures";
import { MoveLessonForm } from "./MoveLessonForm";

const list = (data: unknown[]) => jsonResponse({ data, page: 1, limit: 100, total: data.length });

function mockApi(onMove: () => Response) {
  return mockFetch((url, init) => {
    if (url.startsWith("/api/v1/tutors")) return list(TUTORS);
    if (url.startsWith("/api/v1/rooms")) return list(ROOMS);
    if (url === `/api/v1/lessons/${IDS.lessonB}/move` && init?.method === "POST") return onMove();
    return jsonResponse({}, { status: 404 });
  });
}

describe("MoveLessonForm", () => {
  it("requires a reason and does not call the API without one", async () => {
    const fetchMock = mockApi(() => jsonResponse({ data: LESSON_FLAGGED }));
    renderWithClient(
      <MoveLessonForm lesson={LESSON_FLAGGED} onMoved={vi.fn()} onCancel={vi.fn()} />,
    );

    await userEvent.click(await screen.findByRole("button", { name: "Move lesson" }));

    expect(await screen.findByText("Say why the lesson moves")).toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
  });

  it("sends only what changed, plus the reason", async () => {
    const fetchMock = mockApi(() => jsonResponse({ data: LESSON_FLAGGED }));
    const onMoved = vi.fn();
    renderWithClient(
      <MoveLessonForm lesson={LESSON_FLAGGED} onMoved={onMoved} onCancel={vi.fn()} />,
    );

    await userEvent.selectOptions(await screen.findByLabelText("Room"), "R3");
    fireEvent.change(screen.getByLabelText("Start time"), { target: { value: "14:30" } });
    await userEvent.type(screen.getByLabelText("Reason"), "family asked");
    await userEvent.click(screen.getByRole("button", { name: "Move lesson" }));

    await waitFor(() => expect(onMoved).toHaveBeenCalledWith(LESSON_FLAGGED));
    const [, init] = fetchMock.mock.calls.find(([, i]) => i?.method === "POST") ?? [];
    expect(JSON.parse(String(init?.body))).toEqual({
      date: "2026-03-06",
      startTime: "14:30",
      roomId: IDS.roomR3,
      reason: "family asked",
    });
  });

  it("lists the broken rules from a 409 refusal", async () => {
    mockApi(() =>
      jsonResponse(
        {
          error: {
            code: "CONFLICT",
            message: "Move breaks scheduling rules",
            details: [{ rule: "ROOM_BUSY", message: "R1 is taken 16:00–17:00 by Le Thu" }],
            requestId: "req-4",
          },
        },
        { status: 409 },
      ),
    );
    renderWithClient(
      <MoveLessonForm lesson={LESSON_FLAGGED} onMoved={vi.fn()} onCancel={vi.fn()} />,
    );

    await userEvent.type(await screen.findByLabelText("Reason"), "swap");
    await userEvent.click(screen.getByRole("button", { name: "Move lesson" }));

    expect(await screen.findByText("Can't move this lesson:")).toBeInTheDocument();
    expect(screen.getByText("R1 is taken 16:00–17:00 by Le Thu")).toBeInTheDocument();
  });
});
