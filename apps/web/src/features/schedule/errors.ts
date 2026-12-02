import type { RuleIssue } from "@app/shared";
import { ApiError } from "../../lib/api-client";

export interface FormProblems {
  /** First message per top-level field name (`studentIds.0` → `studentIds`). */
  fields: Record<string, string>;
  /** Broken centre rules from a 409, plain business text. */
  rules: RuleIssue[];
  /** Anything else worth showing above the submit button. */
  message: string | null;
}

/** Turns a failed booking/move into what the form can show. */
export function problemsFrom(error: unknown, fallback: string): FormProblems {
  const problems: FormProblems = { fields: {}, rules: [], message: null };
  if (!(error instanceof ApiError)) {
    problems.message = fallback;
    return problems;
  }

  if (error.code === "VALIDATION_ERROR" || error.code === "CONFLICT") {
    for (const issue of error.details ?? []) {
      if ("rule" in issue) {
        problems.rules.push(issue);
      } else {
        const key = issue.path.split(".")[0] ?? issue.path;
        if (!problems.fields[key]) problems.fields[key] = issue.message;
      }
    }
    if (Object.keys(problems.fields).length === 0 && problems.rules.length === 0) {
      problems.message = error.message;
    }
    return problems;
  }

  problems.message =
    error.code === "NOT_FOUND"
      ? "A tutor, room, student or lesson here no longer exists. Reload the page and try again."
      : error.message;
  return problems;
}
