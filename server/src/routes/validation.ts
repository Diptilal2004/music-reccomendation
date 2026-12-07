import type { Response } from "express";
import type { ZodError } from "zod";

interface ValidationDetail {
  path: string;
  message: string;
}

export function sendValidationError(
  response: Response,
  error: ZodError,
): void {
  const details: ValidationDetail[] = error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
  response
    .status(400)
    .json({ error: "Validation failed", details });
}
