/**
 * Errors that carry an HTTP status and a message that is safe to show to the
 * user. Anything else is treated as unexpected and reported generically.
 */
export class AppError extends Error {
  readonly status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = "AppError";
    this.status = status;
  }
}

/** Database or storage failure (message is safe to show). */
export class DbError extends AppError {
  constructor(message: string, status = 500) {
    super(message, status);
    this.name = "DbError";
  }
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
