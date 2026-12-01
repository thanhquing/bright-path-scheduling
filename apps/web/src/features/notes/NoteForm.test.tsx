import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { jsonResponse, mockFetch, renderWithClient } from "../../test-utils";
import { NoteForm } from "./components/NoteForm";

const NOTE = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Hello",
  body: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("NoteForm", () => {
  it("shows a field error and does not call the API when the title is empty", async () => {
    const fetchMock = mockFetch(() => jsonResponse({ data: NOTE }, { status: 201 }));
    renderWithClient(<NoteForm />);

    await userEvent.click(screen.getByRole("button", { name: "Add note" }));

    expect(await screen.findByText("Title is required")).toBeInTheDocument();
    expect(screen.getByLabelText("Title")).toBeInvalid();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a title longer than 120 chars", async () => {
    mockFetch(() => jsonResponse({ data: NOTE }, { status: 201 }));
    renderWithClient(<NoteForm />);

    await userEvent.click(screen.getByLabelText("Title"));
    await userEvent.paste("x".repeat(121));
    await userEvent.click(screen.getByRole("button", { name: "Add note" }));

    expect(await screen.findByText("Title must be at most 120 characters")).toBeInTheDocument();
  });

  it("submits a valid note and clears the form", async () => {
    const fetchMock = mockFetch(() => jsonResponse({ data: NOTE }, { status: 201 }));
    renderWithClient(<NoteForm />);

    await userEvent.type(screen.getByLabelText("Title"), "Hello");
    await userEvent.click(screen.getByRole("button", { name: "Add note" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toBe("/api/v1/notes");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ title: "Hello" });
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue(""));
  });

  it("shows server-side field errors from a 422 response", async () => {
    mockFetch(() =>
      jsonResponse(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Validation failed",
            details: [{ path: "title", message: "Title is already taken" }],
            requestId: "req-1",
          },
        },
        { status: 422 },
      ),
    );
    renderWithClient(<NoteForm />);

    await userEvent.type(screen.getByLabelText("Title"), "Dup");
    await userEvent.click(screen.getByRole("button", { name: "Add note" }));

    expect(await screen.findByText("Title is already taken")).toBeInTheDocument();
  });
});
