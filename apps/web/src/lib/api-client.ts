import type { ApiErrorBody, ErrorCode, FieldIssue, RuleIssue } from "@app/shared";
import type { ZodType } from "zod";

/** Error thrown for every failed request: API error bodies and network failures alike. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | "NETWORK_ERROR" | "UNEXPECTED_RESPONSE",
    message: string,
    readonly requestId?: string,
    /** Field problems for VALIDATION_ERROR, broken business rules for CONFLICT. */
    readonly details?: FieldIssue[] | RuleIssue[],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface RequestOptions<T> {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  /** Validates and types the 2xx JSON body. Omit for 204 responses. */
  schema?: ZodType<T>;
  signal?: AbortSignal;
}

const GENERIC_MESSAGE = "Something went wrong. Please try again.";

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== "object" || value === null || !("error" in value)) return false;
  const { error } = value as { error: unknown };
  return (
    typeof error === "object" &&
    error !== null &&
    typeof (error as { code?: unknown }).code === "string" &&
    typeof (error as { message?: unknown }).message === "string"
  );
}

export async function request<T = void>(path: string, options: RequestOptions<T> = {}): Promise<T> {
  const { method = "GET", body, schema, signal } = options;

  let response: Response;
  try {
    response = await fetch(path, {
      method,
      signal,
      headers: {
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
    throw new ApiError(0, "NETWORK_ERROR", "Cannot reach the server. Check your connection.");
  }

  if (!response.ok) {
    const requestId = response.headers.get("x-request-id") ?? undefined;
    const payload: unknown = await response.json().catch(() => undefined);
    if (isApiErrorBody(payload)) {
      const { code, details, requestId: bodyRequestId } = payload.error;
      // The server's message is only safe to show for field-level problems; otherwise stay generic.
      // A CONFLICT keeps its details: the UI lists each rule message (plain business text).
      const message = code === "VALIDATION_ERROR" ? payload.error.message : GENERIC_MESSAGE;
      throw new ApiError(response.status, code, message, bodyRequestId ?? requestId, details);
    }
    throw new ApiError(response.status, "INTERNAL_ERROR", GENERIC_MESSAGE, requestId);
  }

  if (response.status === 204 || !schema) return undefined as T;

  const json: unknown = await response.json().catch(() => undefined);
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new ApiError(
      response.status,
      "UNEXPECTED_RESPONSE",
      GENERIC_MESSAGE,
      response.headers.get("x-request-id") ?? undefined,
    );
  }
  return parsed.data;
}

export const apiClient = {
  get: <T>(path: string, schema: ZodType<T>, signal?: AbortSignal) =>
    request(path, { schema, signal }),
  post: <T>(path: string, body: unknown, schema: ZodType<T>) =>
    request(path, { method: "POST", body, schema }),
  delete: (path: string) => request(path, { method: "DELETE" }),
};
