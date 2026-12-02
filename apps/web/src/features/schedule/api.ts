import {
  type BookLessonInput,
  dayScheduleResponseSchema,
  type Lesson,
  lessonResponseSchema,
  type MoveLessonInput,
  roomListResponseSchema,
  studentListResponseSchema,
  tutorListResponseSchema,
} from "@app/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../lib/api-client";

const scheduleKey = ["schedule"] as const;
const LIST_STALE_MS = 5 * 60 * 1000;

/** `date` omitted means the API's pinned today. */
export function useSchedule(date?: string) {
  return useQuery({
    queryKey: [...scheduleKey, date ?? "today"],
    queryFn: async ({ signal }) => {
      const path = date ? `/api/v1/schedule?date=${encodeURIComponent(date)}` : "/api/v1/schedule";
      const { data } = await apiClient.get(path, dayScheduleResponseSchema, signal);
      return data;
    },
  });
}

export function useTutors() {
  return useQuery({
    queryKey: ["tutors"],
    queryFn: async ({ signal }) =>
      (await apiClient.get("/api/v1/tutors?limit=100", tutorListResponseSchema, signal)).data,
    staleTime: LIST_STALE_MS,
  });
}

export function useRooms() {
  return useQuery({
    queryKey: ["rooms"],
    queryFn: async ({ signal }) =>
      (await apiClient.get("/api/v1/rooms?limit=100", roomListResponseSchema, signal)).data,
    staleTime: LIST_STALE_MS,
  });
}

export function useStudents() {
  return useQuery({
    queryKey: ["students"],
    queryFn: async ({ signal }) =>
      (await apiClient.get("/api/v1/students?limit=100", studentListResponseSchema, signal)).data,
    staleTime: LIST_STALE_MS,
  });
}

export function useBookLesson() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: BookLessonInput): Promise<Lesson> => {
      const { data } = await apiClient.post("/api/v1/lessons", input, lessonResponseSchema);
      return data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: scheduleKey }),
  });
}

export function useMoveLesson(lessonId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: MoveLessonInput): Promise<Lesson> => {
      const { data } = await apiClient.post(
        `/api/v1/lessons/${lessonId}/move`,
        input,
        lessonResponseSchema,
      );
      return data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: scheduleKey }),
  });
}
