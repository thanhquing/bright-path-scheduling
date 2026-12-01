import { createNoteSchema } from "@app/shared";
import { type FormEvent, useRef, useState } from "react";
import { Button, Field, Input, Textarea } from "../../../components/ui";
import { ApiError } from "../../../lib/api-client";
import { useCreateNote } from "../api";

type FieldErrors = Partial<Record<"title" | "body", string>>;

export function NoteForm() {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const createNote = useCreateNote();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    // Same schema the API uses: client and server cannot disagree.
    const parsed = createNoteSchema.safeParse({ title, body: body === "" ? undefined : body });
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if ((key === "title" || key === "body") && !next[key]) next[key] = issue.message;
      }
      setErrors(next);
      if (next.title) titleRef.current?.focus();
      return;
    }

    setErrors({});
    createNote.mutate(parsed.data, {
      onSuccess: () => {
        setTitle("");
        setBody("");
        titleRef.current?.focus();
      },
      onError: (error) => {
        if (error instanceof ApiError && error.details?.length) {
          const next: FieldErrors = {};
          for (const issue of error.details) {
            if ((issue.path === "title" || issue.path === "body") && !next[issue.path]) {
              next[issue.path as "title" | "body"] = issue.message;
            }
          }
          setErrors(next);
          return;
        }
        setFormError(error instanceof ApiError ? error.message : "Could not save the note.");
      },
    });
  }

  return (
    <form onSubmit={handleSubmit} noValidate aria-label="Create note" className="space-y-4">
      <Field label="Title" error={errors.title}>
        <Input
          ref={titleRef}
          name="title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="What is this note about?"
          autoComplete="off"
        />
      </Field>
      <Field label="Body (optional)" error={errors.body}>
        <Textarea
          name="body"
          rows={3}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Details"
        />
      </Field>
      {formError ? (
        <p role="alert" className="text-sm text-red-700">
          {formError}
        </p>
      ) : null}
      <Button type="submit" disabled={createNote.isPending}>
        {createNote.isPending ? "Adding…" : "Add note"}
      </Button>
    </form>
  );
}
