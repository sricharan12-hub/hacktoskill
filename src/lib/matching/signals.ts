/**
 * The five matching signals. Each returns a 0..1 score, or null when the
 * information needed to compare is missing (never counted as a mismatch).
 */
import type { Category } from "../../types";
import { WEIGHTS, type MatchableItem, type SignalScore } from "./model";
import { colourSet, intersection, known, round2, setCosine, tokens } from "./text";

interface Part {
  weight: number;
  score: number;
}

function weighted(parts: Part[]): number | null {
  const total = parts.reduce((s, p) => s + p.weight, 0);
  return total === 0 ? null : parts.reduce((s, p) => s + p.weight * p.score, 0) / total;
}

export interface Signal extends SignalScore {
  reasons?: string[];
}

export function visualSignal(lost: MatchableItem, found: MatchableItem): Signal {
  const parts: Part[] = [];
  const notes: string[] = [];
  const reasons: string[] = [];

  const typeA = tokens(lost.vision?.object_type ?? lost.itemName);
  const typeB = tokens(found.vision?.object_type ?? found.itemName);
  if (typeA.size && typeB.size) {
    const s = setCosine(typeA, typeB);
    parts.push({ weight: 0.35, score: s });
    notes.push(`object type ${round2(s)}`);
  }

  const coloursA = colourSet(lost.vision?.color ?? (lost.colour ? [lost.colour] : []));
  const coloursB = colourSet(found.vision?.color ?? (found.colour ? [found.colour] : []));
  let sharedColours: string[] = [];
  if (coloursA.size && coloursB.size) {
    sharedColours = intersection(coloursA, coloursB);
    const s = sharedColours.length / Math.min(coloursA.size, coloursB.size);
    parts.push({ weight: 0.25, score: s });
    notes.push(`colour ${round2(s)}`);
  }

  const brandA = known(lost.vision?.brand) ?? known(lost.brand);
  const brandB = known(found.vision?.brand) ?? known(found.brand);
  if (brandA && brandB) {
    const same = brandA === brandB || brandA.includes(brandB) || brandB.includes(brandA);
    parts.push({ weight: 0.15, score: same ? 1 : 0 });
    notes.push(`brand ${same ? "same" : "different"}`);
    if (same) reasons.push(`Same brand reported (${lost.vision?.brand && known(lost.vision.brand) ? lost.vision.brand : lost.brand})`);
  }

  const materialA = tokens(known(lost.vision?.material));
  const materialB = tokens(known(found.vision?.material));
  if (materialA.size && materialB.size) {
    const s = setCosine(materialA, materialB);
    parts.push({ weight: 0.1, score: s });
    notes.push(`material ${round2(s)}`);
  }

  const featuresA = tokens(lost.vision?.distinguishing_features.join(" "));
  const featuresB = tokens(found.vision?.distinguishing_features.join(" "));
  if (featuresA.size && featuresB.size) {
    const shared = intersection(featuresA, featuresB);
    const s = setCosine(featuresA, featuresB);
    parts.push({ weight: 0.15, score: s });
    notes.push(`features ${round2(s)}`);
    if (shared.length >= 2) reasons.push(`Shared visible features: ${shared.slice(0, 4).join(", ")}`);
  }

  const score = weighted(parts);
  if (score !== null && score >= 0.6) {
    const what = lost.vision?.object_type ?? lost.itemName;
    const colourText = sharedColours.length ? `${sharedColours.join("/")} ` : "";
    reasons.unshift(`Both appear to be ${colourText}${what.toLowerCase()} (attribute-based visual compatibility)`);
  }
  return {
    score,
    weight: WEIGHTS.visual,
    available: score !== null,
    detail: score === null ? "Not enough information" : notes.join(", "),
    reasons,
  };
}

export function descriptionSignal(lost: MatchableItem, found: MatchableItem): Signal {
  const a = tokens(`${lost.itemName} ${lost.description ?? ""}`);
  const b = tokens(`${found.itemName} ${found.description ?? ""}`);
  if (a.size === 0 || b.size === 0) {
    return { score: null, weight: WEIGHTS.description, available: false, detail: "Not enough information" };
  }
  const shared = intersection(a, b);
  const score = setCosine(a, b);
  return {
    score,
    weight: WEIGHTS.description,
    available: true,
    detail: `${shared.length} shared key words`,
    reasons: (shared.length >= 2 && score >= 0.3 ? [`Descriptions share details: ${shared.slice(0, 5).join(", ")}`] : []),
  };
}

const RELATED_CATEGORIES: Category[][] = [
  ["bags", "accessories"],
  ["wallets_cards", "id_documents"],
  ["electronics", "accessories"],
  ["books_stationery", "bags"],
];

function categoryScore(a: Category, b: Category): number {
  if (a === b) return 1;
  if (a === "other" || b === "other") return 0.5;
  return RELATED_CATEGORIES.some((g) => g.includes(a) && g.includes(b)) ? 0.5 : 0;
}

export function categorySignal(lost: MatchableItem, found: MatchableItem): Signal {
  const options: number[] = [];
  if (lost.category && found.category) options.push(categoryScore(lost.category, found.category));
  if (lost.vision && found.vision) options.push(categoryScore(lost.vision.category, found.vision.category));
  if (options.length === 0) {
    return { score: null, weight: WEIGHTS.category, available: false, detail: "Not enough information" };
  }
  const score = Math.max(...options);
  const label = (lost.category ?? lost.vision?.category ?? "").replace(/_/g, " ");
  return {
    score,
    weight: WEIGHTS.category,
    available: true,
    detail: score === 1 ? "same category" : score > 0 ? "related category" : "different category",
    reasons: (score === 1 ? [`Same category (${label})`] : []),
  };
}

function haversineMetres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

export function locationSignal(lost: MatchableItem, found: MatchableItem): Signal {
  if (lost.latitude != null && lost.longitude != null && found.latitude != null && found.longitude != null) {
    const metres = haversineMetres(lost.latitude, lost.longitude, found.latitude, found.longitude);
    const score = Math.exp(-metres / 300);
    return {
      score,
      weight: WEIGHTS.location,
      available: true,
      detail: `${Math.round(metres)} m apart`,
      reasons: (score >= 0.5 ? [`Reported about ${Math.round(metres)} m apart`] : []),
    };
  }
  const a = tokens(lost.location);
  const b = tokens(found.location);
  if (a.size === 0 || b.size === 0) {
    return { score: null, weight: WEIGHTS.location, available: false, detail: "Not enough information" };
  }
  const shared = intersection(a, b);
  let score = setCosine(a, b);
  const contained = shared.length > 0 && (shared.length === a.size || shared.length === b.size);
  if (contained) score = Math.max(score, 0.85);
  return {
    score,
    weight: WEIGHTS.location,
    available: true,
    detail: shared.length ? `shared: ${shared.join(", ")}` : "no shared place names",
    reasons: (score >= 0.5 ? [`Reported in a similar place (${lost.location} / ${found.location})`] : []),
  };
}

const HOUR = 3_600_000;

export function timeSignal(lost: MatchableItem, found: MatchableItem): Signal {
  const tLost = lost.occurredAt ? Date.parse(lost.occurredAt) : NaN;
  const tFound = found.occurredAt ? Date.parse(found.occurredAt) : NaN;
  if (Number.isNaN(tLost) || Number.isNaN(tFound)) {
    return { score: null, weight: WEIGHTS.time, available: false, detail: "Not enough information" };
  }
  const hours = (tFound - tLost) / HOUR;
  if (hours < -2) {
    return {
      score: 0.05,
      weight: WEIGHTS.time,
      available: true,
      detail: `found ${Math.round(-hours)} h before reported loss`,
    };
  }
  const score = Math.exp(-Math.max(0, hours) / 72);
  const span = Math.abs(hours) < 1 ? "within an hour" : hours < 48 ? `${Math.round(hours)} h` : `${Math.round(hours / 24)} days`;
  return {
    score,
    weight: WEIGHTS.time,
    available: true,
    detail: `found ${span} after loss`,
    reasons: (score >= 0.5 ? [`Found ${span === "within an hour" ? span : `${span} after`} it was reported lost`] : []),
  };
}
