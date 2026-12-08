import { randomUUID } from "node:crypto";
import type { MatchView, Report } from "@/types";
import type { UploadedImage } from "@/lib/db/items";
import { getMatchView } from "@/lib/db/matches";
import { logAgentRun } from "@/lib/db/agent-runs";
import type { StoredAnalysis } from "./schemas";
import { runVisionForItem } from "./run-vision";
import { findMatchesForItem } from "./detective-agent";
import { adminDecision, markRecovered } from "./recovery-agent";
import { geminiModel, imageSummary, step, type StepReport } from "./step-runner";
import { startVerification } from "./orchestrator";

/**
 * Orchestrator operations started by staff or retry buttons. Callers (route
 * handlers) check authorization first.
 */

/** Runs one admin-triggered Recovery Agent operation and logs it. Throws on failure so routes can report it. */
async function adminStep(
  matchId: string,
  operation: string,
  input: Record<string, unknown>,
  fn: (view: MatchView) => Promise<MatchView>,
): Promise<MatchView | null> {
  const view = await getMatchView(matchId);
  if (!view) return null;
  const started = Date.now();
  const workflowId = randomUUID();
  try {
    const updated = await fn(view);
    await logAgentRun({
      workflowId,
      agent: "recovery",
      operation,
      matchId,
      status: "ok",
      input: { from: view.match.workflowStatus, actor: "admin", ...input },
      output: { workflow_status: updated.match.workflowStatus },
      durationMs: Date.now() - started,
    });
    return updated;
  } catch (err) {
    await logAgentRun({
      workflowId,
      agent: "recovery",
      operation,
      matchId,
      status: "failed",
      input: { from: view.match.workflowStatus, actor: "admin", ...input },
      error: err instanceof Error ? err.message : "Unknown error",
      durationMs: Date.now() - started,
    });
    throw err;
  }
}

/** Admin-only (checked by the route). */
export function runAdminDecision(matchId: string, decision: "approve" | "reject", note: string): Promise<MatchView | null> {
  return adminStep(matchId, `admin_${decision}`, { decision }, (view) => adminDecision(view, decision, note));
}

/** Admin-only (checked by the route). */
export function runAdminRecovered(matchId: string, note: string): Promise<MatchView | null> {
  return adminStep(matchId, "mark_recovered", {}, (view) => markRecovered(view, note));
}

/** Admin-only: (re)generate questions for a match in potential_match or manual_review. */
export async function runStartVerification(matchId: string): Promise<MatchView | null> {
  const view = await getMatchView(matchId);
  if (!view) return null;
  const steps: StepReport[] = [];
  const updated = await startVerification(view, randomUUID(), steps);
  const failed = steps.find((s) => s.status === "failed");
  if (failed) throw new Error(failed.error ?? "Verification could not start");
  return updated;
}

/** Re-runs the Vision Agent on a stored photo (retry button). */
export async function runReanalyze(item: Report, image: UploadedImage): Promise<StoredAnalysis | null> {
  const steps: StepReport[] = [];
  return step(
    steps,
    {
      workflowId: randomUUID(),
      agent: "vision",
      operation: "reanalyze_image",
      itemId: item.id,
      input: { item_id: item.id, item_type: item.type, image: imageSummary(image) },
      output: (a) =>
        a.status === "completed"
          ? { category: a.result.category, object_type: a.result.object_type, color: a.result.color, confidence: a.result.confidence }
          : { status: "failed", code: a.error.code },
      failedIf: (a) => (a.status === "failed" ? a.error.message : null),
      model: geminiModel(),
    },
    () => runVisionForItem(item.id, image),
  );
}

/** Admin: re-runs the Detective Agent for one report. Throws on failure. */
export async function runRematch(itemId: string) {
  const steps: StepReport[] = [];
  const run = await step(
    steps,
    {
      workflowId: randomUUID(),
      agent: "detective",
      operation: "find_matches",
      itemId,
      input: { item_id: itemId, trigger: "admin re-run" },
      output: (r) => ({ candidates_checked: r.candidatesScored, matches_saved: r.matches.length, top_score: r.matches[0]?.matching_score ?? null }),
    },
    () => findMatchesForItem(itemId),
  );
  if (!run) throw new Error(steps[0]?.error ?? "Matching failed");
  return run;
}
