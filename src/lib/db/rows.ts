import { z } from "zod";
import { CATEGORIES, REPORT_STATUSES } from "@/types";
import { WORKFLOW_STATUSES } from "@/lib/agents/workflow";
import { DbError } from "@/lib/errors";

/**
 * Runtime schemas for database rows. Rows are parsed instead of cast, so a
 * schema drift (e.g. a missing migration) fails loudly with a clear message.
 */

const numeric = z.union([z.number(), z.string()]).transform(Number);

export const itemRowSchema = z.object({
  id: z.string(),
  item_type: z.enum(["lost", "found"]),
  item_name: z.string(),
  category: z.enum(CATEGORIES),
  description: z.string(),
  color: z.string(),
  brand: z.string().nullable(),
  location: z.string(),
  reported_at: z.string(),
  image_url: z.string().nullable(),
  ai_analysis: z.unknown(),
  is_demo: z.boolean().default(false),
  status: z.enum(REPORT_STATUSES),
  created_at: z.string(),
});
export type ItemRow = z.infer<typeof itemRowSchema>;

const signalSchema = z.object({
  score: z.number().nullable(),
  weight: z.number(),
  available: z.boolean(),
  detail: z.string(),
});

export const matchRowSchema = z.object({
  id: z.string(),
  lost_item_id: z.string(),
  found_item_id: z.string(),
  matching_score: numeric,
  matching_explanation: z.string(),
  score_breakdown: z.object({
    visual: signalSchema,
    description: signalSchema,
    category: signalSchema,
    location: signalSchema,
    time: signalSchema,
  }),
  matching_reasons: z.array(z.string()).default([]),
  confidence_label: z.enum(["high", "medium", "low"]),
  coverage: numeric,
  explanation_source: z.enum(["ai", "template"]),
  verification_status: z.enum(["pending", "in_progress", "verified", "rejected"]),
  recovery_status: z.enum(["not_started", "in_progress", "recovered", "cancelled"]),
  workflow_status: z.enum(WORKFLOW_STATUSES),
  attempts_used: z.number(),
  max_attempts: z.number(),
  locked_until: z.string().nullable(),
  created_at: z.string(),
});
export type MatchRow = z.infer<typeof matchRowSchema>;

export const agentRunRowSchema = z.object({
  id: z.string(),
  workflow_id: z.string(),
  agent: z.enum(["orchestrator", "vision", "detective", "verification", "recovery"]),
  operation: z.string(),
  item_id: z.string().nullable(),
  match_id: z.string().nullable(),
  status: z.enum(["started", "ok", "failed", "skipped"]),
  input_summary: z.record(z.string(), z.unknown()).default({}),
  output_summary: z.record(z.string(), z.unknown()).default({}),
  error: z.string().nullable(),
  model: z.string().nullable(),
  duration_ms: z.number().nullable(),
  created_at: z.string(),
});

export const eventRowSchema = z.object({
  id: z.string(),
  match_id: z.string(),
  item_id: z.string().nullable(),
  event_type: z.string(),
  actor: z.enum(["system", "claimant", "admin"]),
  detail: z.record(z.string(), z.unknown()).default({}),
  created_at: z.string(),
});

/** Parses one row or a list of rows; throws DbError naming the table on mismatch. */
export function parseRows<T extends z.ZodType>(schema: T, data: unknown, table: string): z.infer<T>[] {
  const result = z.array(schema).safeParse(data ?? []);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new DbError(`Unexpected ${table} row shape (${issue?.path.join(".")}: ${issue?.message}). Are migrations 001-005 applied?`, 503);
  }
  return result.data;
}

export function parseRow<T extends z.ZodType>(schema: T, data: unknown, table: string): z.infer<T> {
  const [row] = parseRows(schema, [data], table);
  return row as z.infer<T>;
}
