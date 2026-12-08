/** Matching types, weights and limits shared by the scorer and its signals. Pure module. */
import type { Category, ReportStatus, ReportType } from "../../types";
import type { VisionData } from "../agents/schemas";
import { MATCHING } from "../config";

export const SCORING_VERSION = "v1";
export const MIN_MATCH_SCORE = MATCHING.minScore;
export const LOW_COVERAGE = MATCHING.lowCoverage;
export const LOW_COVERAGE_CAP = MATCHING.lowCoverageCap;

export const WEIGHTS = {
  visual: 35,
  description: 25,
  category: 15,
  location: 15,
  time: 10,
} as const;

export type SignalKey = keyof typeof WEIGHTS;

export const SIGNAL_LABELS: Record<SignalKey, string> = {
  visual: "Attribute-based visual compatibility",
  description: "Description similarity",
  category: "Category",
  location: "Location",
  time: "Time",
};

export interface MatchableItem {
  id: string;
  type: ReportType;
  status: ReportStatus;
  category: Category | null;
  itemName: string;
  description: string | null;
  colour: string | null;
  brand: string | null;
  location: string | null;
  latitude?: number | null;
  longitude?: number | null;
  /** ISO timestamp of when it was lost/found. */
  occurredAt: string | null;
  vision: VisionData | null;
}

export interface SignalScore {
  /** 0..1, or null when the signal is unavailable. */
  score: number | null;
  weight: number;
  available: boolean;
  detail: string;
}

export type ConfidenceLabel = "high" | "medium" | "low";

export interface MatchResult {
  lost_item_id: string;
  found_item_id: string;
  matching_score: number;
  score_breakdown: Record<SignalKey, SignalScore>;
  matching_reasons: string[];
  status: "potential_match";
  confidence_label: ConfidenceLabel;
  coverage: number;
  signals_used: SignalKey[];
  scoring_version: string;
}
