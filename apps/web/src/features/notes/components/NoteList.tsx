import type { Note } from "@app/shared";
import { Button, Card } from "../../../components/ui";
import { ApiError } from "../../../lib/api-client";
import { useDeleteNote } from "../api";

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

export function NoteList({ notes }: { notes: Note[] }) {
  const deleteNote = useDeleteNote();
  const deletingId = deleteNote.isPending ? deleteNote.variables : undefined;

  return (
    <div className="space-y-3">
      {deleteNote.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {deleteNote.error instanceof ApiError
            ? deleteNote.error.message
            : "Could not delete the note."}
        </p>
      ) : null}
      <ul className="space-y-3">
        {notes.map((note) => (
          <li key={note.id}>
            <Card className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h3 className="break-words font-medium">{note.title}</h3>
                {note.body ? (
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700">
                    {note.body}
                  </p>
                ) : null}
                <p className="mt-2 text-xs text-slate-500">
                  <time dateTime={note.createdAt}>
                    {dateFormat.format(new Date(note.createdAt))}
                  </time>
                </p>
              </div>
              <Button
                variant="danger"
                aria-label={`Delete note: ${note.title}`}
                disabled={deletingId === note.id}
                onClick={() => deleteNote.mutate(note.id)}
              >
                {deletingId === note.id ? "Deleting…" : "Delete"}
              </Button>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
