import type { ZodIssueLike } from "../lib/types.ts";

interface FieldIssuesProps {
  issues: ZodIssueLike[];
  field: string;
}

export function FieldIssues({ issues, field }: FieldIssuesProps) {
  const matches = issues.filter((issue) => String(issue.path[0] ?? "") === field);
  if (matches.length === 0) return null;
  return (
    <ul className="mt-1 space-y-0.5 text-xs text-red-700">
      {matches.map((issue, idx) => {
        const subPath = issue.path.slice(1).join(".");
        return (
          <li key={`${issue.message}-${idx}`}>
            {subPath ? `${subPath}: ` : ""}
            {issue.message}
          </li>
        );
      })}
    </ul>
  );
}
