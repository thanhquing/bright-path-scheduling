import type { RuleIssue } from "@app/shared";

interface RuleViolationsProps {
  heading: string;
  issues: RuleIssue[];
}

/** Why the centre's rules refused a booking or move — one line per broken rule. */
export function RuleViolations({ heading, issues }: RuleViolationsProps) {
  if (issues.length === 0) return null;
  return (
    <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm">
      <p className="font-medium text-red-800">{heading}</p>
      <ul className="mt-1 space-y-1 text-red-800">
        {issues.map((issue) => (
          <li key={`${issue.rule}-${issue.message}`}>
            <span aria-hidden="true">✕ </span>
            {issue.message}
          </li>
        ))}
      </ul>
    </div>
  );
}
