/**
 * Returns `next` only if it is a same-site relative path; otherwise the
 * fallback. Prevents open redirects after sign-in ("//evil.com", "https://…").
 */
export function safeNextPath(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
