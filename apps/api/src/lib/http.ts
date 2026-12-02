import { randomUUID } from "node:crypto";
import type { ApiErrorBody, ErrorCode, FieldIssue, RuleIssue } from "@app/shared";
import type { ErrorRequestHandler, Request, RequestHandler, Response } from "express";
import { type ZodType, z } from "zod";
import { AppError } from "./errors";
import type { Logger } from "./logger";

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;

/** Honor an incoming `x-request-id` when it is sane, otherwise generate one. */
export function resolveRequestId(header: string | string[] | undefined): string {
  const value = Array.isArray(header) ? header[0] : header;
  return value && REQUEST_ID_PATTERN.test(value) ? value : randomUUID();
}

export function requestIdOf(req: Request): string {
  return String(req.id ?? "unknown");
}

/** Send the standard error body (AGENTS.md §4). */
export function sendError(
  req: Request,
  res: Response,
  status: number,
  code: ErrorCode,
  message: string,
  details?: FieldIssue[] | RuleIssue[],
): void {
  const body: ApiErrorBody = {
    error: { code, message, ...(details ? { details } : {}), requestId: requestIdOf(req) },
  };
  res.status(status).json(body);
}

export function toFieldIssues(error: z.ZodError): FieldIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join("."),
    message: issue.message,
  }));
}

/** Validate `data` with a shared schema; throws a ZodError handled by the error handler. */
export function parse<T>(schema: ZodType<T>, data: unknown): T {
  return schema.parse(data);
}

export const notFoundHandler: RequestHandler = (req, res) => {
  sendError(req, res, 404, "NOT_FOUND", "Route not found");
};

interface HttpLikeError {
  type?: unknown;
  status?: unknown;
}

/** Central error handler: maps every failure onto the §4 taxonomy. Never leaks internals. */
export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (err instanceof AppError) {
      sendError(req, res, err.status, err.code, err.message, err.details);
      return;
    }
    if (err instanceof z.ZodError) {
      sendError(req, res, 422, "VALIDATION_ERROR", "Validation failed", toFieldIssues(err));
      return;
    }
    const { type, status } = (err ?? {}) as HttpLikeError;
    if (type === "entity.parse.failed") {
      sendError(req, res, 400, "BAD_REQUEST", "Malformed JSON body");
      return;
    }
    if (type === "entity.too.large" || status === 413) {
      sendError(req, res, 413, "PAYLOAD_TOO_LARGE", "Request body too large");
      return;
    }
    if (typeof status === "number" && status >= 400 && status < 500) {
      sendError(req, res, 400, "BAD_REQUEST", "Bad request");
      return;
    }
    logger.error({ err, requestId: requestIdOf(req) }, "unhandled error");
    sendError(req, res, 500, "INTERNAL_ERROR", "Something went wrong");
  };
}
