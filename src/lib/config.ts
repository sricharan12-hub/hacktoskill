/**
 * Tuning values in one place. Pure module (no imports) so pure logic and
 * tests can use it directly.
 */

/** Matching (Detective Agent). */
export const MATCHING = {
  /** Pairs scoring below this are not saved. */
  minScore: 35,
  /** Coverage below this fraction of total weight is "limited information". */
  lowCoverage: 0.5,
  /** Score cap applied when coverage is low. */
  lowCoverageCap: 60,
  /** Saved matches per report. */
  maxMatches: 10,
  /** Lost and found reports further apart than this are not compared. */
  candidateWindowDays: 60,
  /** Candidate rows loaded per run (after SQL pre-filtering). */
  candidateLimit: 200,
  /** How many top pairs get a Gemini-written explanation. */
  aiExplanations: 1,
} as const;

/** Matches at or above this score start ownership verification automatically. */
export const VERIFICATION_TRIGGER_SCORE = 50;

/** Ownership verification. */
export const VERIFICATION = {
  maxAttempts: 3,
  cooldownMinutes: 5,
  /** Share of clear matches needed to pass (e.g. 2 of 3). */
  passRatio: 2 / 3,
} as const;

/** Login and claim-code attempt limits (shared Supabase counter). */
export const RATE_LIMIT = {
  windowSeconds: 60,
  maxPerWindow: 5,
} as const;

/** Gemini time limits per model attempt (primary may hang when overloaded). */
export const GEMINI_LIMITS = {
  vision: { primaryMs: 15_000, fallbackMs: 25_000 },
  json: { primaryMs: 12_000, fallbackMs: 20_000 },
  explanation: { primaryMs: 8_000, fallbackMs: 10_000 },
} as const;

/** Uploads. */
export const UPLOADS = {
  maxImageBytes: 5 * 1024 * 1024,
  allowedImageTypes: ["image/jpeg", "image/png", "image/webp"] as const,
} as const;
