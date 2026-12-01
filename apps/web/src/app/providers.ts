import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "../lib/api-client";

/** Do not retry client errors (4xx): they will not succeed on a second try. */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 10_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) =>
          !(error instanceof ApiError && error.status >= 400 && error.status < 500) &&
          failureCount < 2,
      },
    },
  });
}

export const queryClient = createQueryClient();
