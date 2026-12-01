/** Error codes returned by the API (AGENTS.md §4). Add new codes here first. */
export const ERROR_CODES = [
  "BAD_REQUEST",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "VALIDATION_ERROR",
  "PAYLOAD_TOO_LARGE",
  "RATE_LIMITED",
  "INTERNAL_ERROR",
  "SERVICE_UNAVAILABLE",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** One field-level problem inside a `VALIDATION_ERROR` response. */
export interface FieldIssue {
  /** Dot-separated path to the field, e.g. `title` or `items.0.name`. */
  path: string;
  message: string;
}

/** Shape of every non-2xx response body. */
export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    details?: FieldIssue[];
    requestId: string;
  };
}
