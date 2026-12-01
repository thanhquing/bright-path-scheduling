import { useEffect, useState } from "react";
import { Button, Card, EmptyState, ErrorState, Spinner } from "../../components/ui";
import { ApiError } from "../../lib/api-client";
import { NOTES_PAGE_SIZE, useNotes } from "./api";
import { NoteForm } from "./components/NoteForm";
import { NoteList } from "./components/NoteList";

export function NotesPage() {
  const [page, setPage] = useState(1);
  const { data, isPending, isError, error, refetch } = useNotes(page);

  // After deleting the last note on a page, step back instead of showing an empty page.
  useEffect(() => {
    if (data && data.data.length === 0 && page > 1) setPage(page - 1);
  }, [data, page]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / NOTES_PAGE_SIZE)) : 1;

  return (
    <div className="space-y-8">
      <section aria-labelledby="new-note-heading">
        <h1 id="new-note-heading" className="mb-3 text-xl font-semibold">
          New note
        </h1>
        <Card>
          <NoteForm />
        </Card>
      </section>

      <section aria-labelledby="notes-heading">
        <h2 id="notes-heading" className="mb-3 text-xl font-semibold">
          Your notes
          {data ? (
            <span className="ml-2 text-sm font-normal text-slate-500">({data.total})</span>
          ) : null}
        </h2>

        {isPending ? (
          <Spinner label="Loading notes" />
        ) : isError ? (
          <ErrorState
            message="Could not load notes."
            requestId={error instanceof ApiError ? error.requestId : undefined}
            onRetry={() => void refetch()}
          />
        ) : data.data.length === 0 ? (
          <EmptyState title="No notes yet">Add your first note with the form above.</EmptyState>
        ) : (
          <>
            <NoteList notes={data.data} />
            {totalPages > 1 ? (
              <nav aria-label="Pagination" className="mt-4 flex items-center justify-between">
                <Button
                  variant="secondary"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <span className="text-sm text-slate-600">
                  Page {page} of {totalPages}
                </span>
                <Button
                  variant="secondary"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </nav>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}
