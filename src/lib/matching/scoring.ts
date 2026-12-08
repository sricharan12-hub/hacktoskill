/**
 * Deterministic matching score between one lost and one found report.
 * Pure: no I/O, no clock, no LLM. Same inputs always give the same output.
 *
 * "Visual" here is ATTRIBUTE-BASED VISUAL COMPATIBILITY: it compares the
 * attributes the Vision Agent extracted (or the user typed). It is not an
 * image-to-image similarity; no image embeddings are used.
 *
 * Split into model.ts (types, weights), text.ts (normalisation) and signals.ts.
 */
import type { ReportStatus } from "../../types";
import { LOW_COVERAGE, LOW_COVERAGE_CAP, MIN_MATCH_SCORE, SCORING_VERSION, SIGNAL_LABELS, WEIGHTS } from "./model";
import type { ConfidenceLabel, MatchableItem, MatchResult, SignalKey, SignalScore } from "./model";
import { categorySignal, descriptionSignal, locationSignal, timeSignal, visualSignal, type Signal } from "./signals";
import { round2 } from "./text";

export * from "./model";
export { setCosine, tokens } from "./text";

const MATCHABLE_STATUSES: ReportStatus[] = ["open", "matched"];

/** Hard rules: lost vs found, different items, both still active. */
export function canCompare(a: MatchableItem, b: MatchableItem): boolean {
  return (
    a.id !== b.id &&
    a.type !== b.type &&
    MATCHABLE_STATUSES.includes(a.status) &&
    MATCHABLE_STATUSES.includes(b.status)
  );
}

export function confidenceLabel(score: number): ConfidenceLabel {
  if (score >= 75) return "high";
  if (score >= 50) return "medium";
  return "low";
}

/** Scores a lost/found pair. Arguments may be given in either order. */
export function scorePair(a: MatchableItem, b: MatchableItem): MatchResult {
  const lost = a.type === "lost" ? a : b;
  const found = a.type === "lost" ? b : a;

  const signals: Record<SignalKey, Signal> = {
    visual: visualSignal(lost, found),
    description: descriptionSignal(lost, found),
    category: categorySignal(lost, found),
    location: locationSignal(lost, found),
    time: timeSignal(lost, found),
  };

  const keys = Object.keys(WEIGHTS) as SignalKey[];
  const used = keys.filter((k) => signals[k].available);
  const availableWeight = used.reduce((s, k) => s + WEIGHTS[k], 0);
  const coverage = availableWeight / 100;

  // Unavailable signals are excluded and the remaining weights renormalised.
  let score =
    availableWeight === 0 ? 0 : (used.reduce((s, k) => s + WEIGHTS[k] * (signals[k].score ?? 0), 0) / availableWeight) * 100;

  const reasons = keys.flatMap((k) => signals[k].reasons ?? []);
  if (coverage < LOW_COVERAGE) {
    score = Math.min(score, LOW_COVERAGE_CAP);
    reasons.push("Limited information: some signals could not be compared");
  }
  for (const k of keys) {
    if (!signals[k].available) reasons.push(`${SIGNAL_LABELS[k]} not available for comparison`);
  }

  const breakdown = Object.fromEntries(
    keys.map((k) => {
      const { score: s, weight, available, detail } = signals[k];
      return [k, { score: s === null ? null : round2(s), weight, available, detail }];
    }),
  ) as Record<SignalKey, SignalScore>;

  const matching_score = Math.round(score);
  return {
    lost_item_id: lost.id,
    found_item_id: found.id,
    matching_score,
    score_breakdown: breakdown,
    matching_reasons: reasons,
    status: "potential_match",
    confidence_label: confidenceLabel(matching_score),
    coverage: round2(coverage),
    signals_used: used,
    scoring_version: SCORING_VERSION,
  };
}

/** Scores one item against candidates and returns ranked matches at or above MIN_MATCH_SCORE. */
export function rankCandidates(item: MatchableItem, candidates: MatchableItem[], limit = 10): MatchResult[] {
  return candidates
    .filter((c) => canCompare(item, c))
    .map((c) => scorePair(item, c))
    .filter((r) => r.matching_score >= MIN_MATCH_SCORE)
    .sort((x, y) => y.matching_score - x.matching_score || x.found_item_id.localeCompare(y.found_item_id) || x.lost_item_id.localeCompare(y.lost_item_id))
    .slice(0, limit);
}
