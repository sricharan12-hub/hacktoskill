import type { z } from "zod";
import type { AgentRun, AgentRunAgent, AgentRunStatus } from "@/types";
import { getServiceClient } from "@/lib/supabase/server";
import { sanitizeRecord } from "@/lib/agents/sanitize";
import { DbError } from "@/lib/errors";
import { agentRunRowSchema, parseRows } from "./rows";
import { log } from "@/lib/log";

/** SERVER ONLY. agent_runs has RLS with no policies. */

const COLUMNS =
  "id, workflow_id, agent, operation, item_id, match_id, status, input_summary, output_summary, error, model, duration_ms, created_at";

export interface NewAgentRun {
  workflowId: string;
  agent: AgentRunAgent;
  operation: string;
  itemId?: string | null;
  matchId?: string | null;
  status: AgentRunStatus;
  input?: Record<string, unknown>;
  output?: Record<string, unknown>;
  error?: string | null;
  model?: string | null;
  durationMs?: number | null;
}

/** Writes one log row. Never throws: logging must not break the workflow. */
export async function logAgentRun(run: NewAgentRun): Promise<void> {
  try {
    const { error } = await getServiceClient()
      .from("agent_runs")
      .insert({
        workflow_id: run.workflowId,
        agent: run.agent,
        operation: run.operation,
        item_id: run.itemId ?? null,
        match_id: run.matchId ?? null,
        status: run.status,
        input_summary: sanitizeRecord(run.input ?? {}),
        output_summary: sanitizeRecord(run.output ?? {}),
        error: run.error ? run.error.slice(0, 500) : null,
        model: run.model ?? null,
        duration_ms: run.durationMs ?? null,
      });
    if (error) log.warn("agent-runs", "insert failed", error.message);
  } catch (err) {
    log.warn("agent-runs", "insert failed", err);
  }
}

function toRun(r: z.infer<typeof agentRunRowSchema>): AgentRun {
  return {
    id: r.id,
    workflowId: r.workflow_id,
    agent: r.agent,
    operation: r.operation,
    itemId: r.item_id,
    matchId: r.match_id,
    status: r.status,
    input: r.input_summary,
    output: r.output_summary,
    error: r.error,
    model: r.model,
    durationMs: r.duration_ms,
    createdAt: r.created_at,
  };
}

function fail(error: { message: string; code?: string }): DbError {
  if (error.code === "42P01" || error.code === "PGRST205") {
    return new DbError("Agent activity unavailable: run supabase/migrations/004_agent_runs_demo.sql in the Supabase SQL Editor", 503);
  }
  return new DbError(`Could not load agent activity: ${error.message}`);
}

async function query(filter: { column?: "item_id" | "match_id" | "workflow_id"; value?: string; limit: number }): Promise<AgentRun[]> {
  let q = getServiceClient().from("agent_runs").select(COLUMNS).order("created_at", { ascending: !filter.column ? false : true }).limit(filter.limit);
  if (filter.column && filter.value) q = q.eq(filter.column, filter.value);
  const { data, error } = await q;
  if (error) throw fail(error);
  return parseRows(agentRunRowSchema, data, "agent_runs").map(toRun);
}

/** Runs for an item, including the whole workflows that item started. */
export async function listRunsForItem(itemId: string): Promise<AgentRun[]> {
  const direct = await query({ column: "item_id", value: itemId, limit: 50 });
  const workflowIds = [...new Set(direct.map((r) => r.workflowId))];
  if (workflowIds.length === 0) return [];
  const { data, error } = await getServiceClient()
    .from("agent_runs")
    .select(COLUMNS)
    .in("workflow_id", workflowIds)
    .order("created_at")
    .limit(100);
  if (error) throw fail(error);
  return parseRows(agentRunRowSchema, data, "agent_runs").map(toRun);
}

export const listRunsForMatch = (matchId: string) => query({ column: "match_id", value: matchId, limit: 100 });
export const listRecentRuns = (limit = 40) => query({ limit });
