import { z } from "zod";

const withMessage = z.object({ message: z.string() });

export function messageOf(error: unknown): string {
  const parsed = withMessage.safeParse(error);
  return parsed.success ? parsed.data.message : "Unknown error";
}

function formatPath(path: ReadonlyArray<PropertyKey>): string {
  return path
    .map((key, index) => {
      if (typeof key === "number") {
        return `[${key}]`;
      }
      const name = typeof key === "symbol" ? key.toString() : key;
      return index === 0 ? name : `.${name}`;
    })
    .join("");
}

export function formatIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) =>
      issue.path.length === 0 ? issue.message : `${formatPath(issue.path)}: ${issue.message}`,
    )
    .join("; ");
}
