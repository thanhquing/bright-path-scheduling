import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { jsonResponse, mockFetch, renderWithClient } from "../../test-utils";
import { NotesPage } from "./NotesPage";

const NOTE = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Buy milk",
  body: "2 liters",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const list = (data: unknown[]) => jsonResponse({ data, page: 1, limit: 20, total: data.length });

describe("NotesPage", () => {
  it("shows a loading state first", () => {
    mockFetch(() => new Promise<Response>(() => {}));
    renderWithClient(<NotesPage />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading notes");
  });

  it("shows the empty state when there are no notes", async () => {
    mockFetch(() => list([]));
    renderWithClient(<NotesPage />);

    expect(await screen.findByText("No notes yet")).toBeInTheDocument();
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
      return list([NOTE]);
    });
    renderWithClient(<NotesPage />);

    expect(await screen.findByText("Could not load notes.")).toBeInTheDocument();
    expect(screen.getByText("Reference: req-9")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Buy milk")).toBeInTheDocument();
  });

  it("lists notes on success", async () => {
    mockFetch(() => list([NOTE]));
    renderWithClient(<NotesPage />);

    expect(await screen.findByText("Buy milk")).toBeInTheDocument();
    expect(screen.getByText("2 liters")).toBeInTheDocument();
  });

  it("deletes a note and refreshes the list", async () => {
    let notes = [NOTE];
    const fetchMock = mockFetch((_url, init) => {
      if (init?.method === "DELETE") {
        notes = [];
        return new Response(null, { status: 204 });
      }
      return list(notes);
    });
    renderWithClient(<NotesPage />);

    await userEvent.click(await screen.findByRole("button", { name: "Delete note: Buy milk" }));

    expect(await screen.findByText("No notes yet")).toBeInTheDocument();
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(true),
    );
  });
});
