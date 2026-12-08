import type { AgentRunAgent } from "@/types";
import type { UploadedImage } from "@/lib/db/items";
import { getGeminiEnv } from "@/lib/env";
import { logAgentRun, type NewAgentRun } from "@/lib/db/agent-runs";
import { log } from "@/lib/log";

export type AgentName = Exclude<AgentRunAgent, "orchestrator">;

export interface StepReport {
  agent: AgentName;
  status: "ok" | "failed" | "skipped";
  durationMs: number;
  detail?: string;
  error?: string;
}

export interface StepContext<T> {
  workflowId: string;
  agent: AgentName;
  operation: string;
  itemId?: string | null;
  matchId?: string | null;
  input: Record<string, unknown>;
  /** Builds the logged output summary from the result. */
  output: (value: T) => Record<string, unknown>;
  /** Marks a resolved value as a failure (e.g. Vision returned an error result). */
  failedIf?: (value: T) => string | null;
  model?: string | null;
}

/**
 * Runs one agent step in isolation: measures it, records a sanitised
 * agent_runs row and returns null instead of throwing, so one failing agent
 * never breaks the rest of the workflow. `logRun` is injectable for tests.
 */
export async function step<T>(
  steps: StepReport[],
  ctx: StepContext<T>,
  fn: () => Promise<T>,
  logRun: (run: NewAgentRun) => Promise<void> = logAgentRun,
): Promise<T | null> {
  const started = Date.now();
  try {
    const value = await fn();
    const durationMs = Date.now() - started;
    const failure = ctx.failedIf?.(value) ?? null;
    steps.push({ agent: ctx.agent, status: failure ? "failed" : "ok", durationMs, ...(failure ? { error: failure } : {}) });
    await logRun({
      workflowId: ctx.workflowId,
      agent: ctx.agent,
      operation: ctx.operation,
      itemId: ctx.itemId,
      matchId: ctx.matchId,
      status: failure ? "failed" : "ok",
      input: ctx.input,
      output: ctx.output(value),
      error: failure,
      model: ctx.model,
      durationMs,
    });
    return value;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    const durationMs = Date.now() - started;
    log.error("orchestrator", `${ctx.agent}.${ctx.operation} failed`, message);
    steps.push({ agent: ctx.agent, status: "failed", durationMs, error: message });
    await logRun({
      workflowId: ctx.workflowId,
      agent: ctx.agent,
      operation: ctx.operation,
      itemId: ctx.itemId,
      matchId: ctx.matchId,
      status: "failed",
      input: ctx.input,
      error: message,
      model: ctx.model,
      durationMs,
    });
    return null;
  }
}

export const geminiModel = () => getGeminiEnv()?.model ?? null;

export function imageSummary(image: UploadedImage): string {
  return `present, ${Math.round(image.bytes.length / 1024)} KB ${image.mime.replace("image/", "")}`;
}
