import {
  type CreateNoteInput,
  type Note,
  noteListResponseSchema,
  noteResponseSchema,
} from "@app/shared";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../lib/api-client";

export const NOTES_PAGE_SIZE = 20;

const notesKey = ["notes"] as const;

export function useNotes(page: number) {
  return useQuery({
    queryKey: [...notesKey, "list", page],
    queryFn: ({ signal }) =>
      apiClient.get(
        `/api/v1/notes?page=${page}&limit=${NOTES_PAGE_SIZE}`,
        noteListResponseSchema,
        signal,
      ),
    placeholderData: keepPreviousData,
  });
}

export function useCreateNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateNoteInput): Promise<Note> => {
      const { data } = await apiClient.post("/api/v1/notes", input, noteResponseSchema);
      return data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notesKey }),
  });
}

export function useDeleteNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete(`/api/v1/notes/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notesKey }),
  });
}
