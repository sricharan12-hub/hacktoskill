/**
 * Minimal structured server logger. One place to change log format or send
 * logs elsewhere. Never pass secrets or private details.
 */
type Level = "warn" | "error";

function write(level: Level, scope: string, message: string, detail?: unknown) {
  const entry = { level, scope, message, ...(detail === undefined ? {} : { detail: detail instanceof Error ? detail.message : detail }) };
  (level === "error" ? console.error : console.warn)(JSON.stringify(entry));
}

export const log = {
  warn: (scope: string, message: string, detail?: unknown) => write("warn", scope, message, detail),
  error: (scope: string, message: string, detail?: unknown) => write("error", scope, message, detail),
};
