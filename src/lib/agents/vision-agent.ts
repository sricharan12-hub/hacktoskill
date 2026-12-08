import { ApiError, GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { CATEGORIES } from "@/types";
import { getGeminiEnv } from "@/lib/env";
import { GEMINI_LIMITS } from "@/lib/config";
import { GeminiTimeoutError, withModelFallback } from "./gemini-call";
import { visionResultSchema, type VisionData, type VisionErrorCode, type VisionResult } from "./schemas";
import { log } from "@/lib/log";

/**
 * VISION AGENT
 * Sends one item photo to Gemini and returns validated, structured attributes.
 * Model: stable Gemini 4 Hydrogen (image input + structured output), per
 * https://aistudio.google.com/docs/models. Default: DEFAULT_GEMINI_MODEL in
 * src/lib/env.ts; override with GEMINI_MODEL.
 */
/** Per-model time limits: the primary may hang when overloaded, so it gets less time. */
const LIMITS = GEMINI_LIMITS.vision;

const SYSTEM_INSTRUCTION = `You are the Vision Agent of a campus lost-and-found system.
Describe ONLY what is clearly visible in the photo of a single item.
Rules:
- Never invent details. If something cannot be seen, use "Unknown" (or an empty list).
- brand: only when a logo or brand name is clearly readable; otherwise "Unknown".
- distinguishing_features: only concrete visible marks (stickers, scratches, keychains, text, damage).
- category must be one of: ${CATEGORIES.join(", ")}.
- If several objects appear, describe the most prominent one.
- confidence reflects how certain you are about the whole description.`;

const RESPONSE_JSON_SCHEMA = z.toJSONSchema(visionResultSchema);

export class InvalidOutputError extends Error {}
export class BlockedError extends Error {}

function fail(code: VisionErrorCode, message: string): VisionResult {
  return { ok: false, error: { code, message } };
}

/** Minimal shape of a Gemini response that the Vision Agent reads. */
export interface GeminiLikeResponse {
  text?: string;
  promptFeedback?: { blockReason?: string };
  candidates?: { finishReason?: string }[];
}

type GenerateFn = (model: string, signal: AbortSignal) => Promise<GeminiLikeResponse>;

/**
 * Turns a Gemini response into validated VisionData.
 * Throws BlockedError for safety blocks, InvalidOutputError for empty,
 * non-JSON or schema-invalid output (the caller retries once).
 */
export function parseVisionResponse(response: GeminiLikeResponse): VisionData {
  const blockReason = response.promptFeedback?.blockReason;
  if (blockReason) throw new BlockedError(`Request blocked by safety filters (${blockReason})`);
  const text = response.text;
  if (!text) {
    const finish = response.candidates?.[0]?.finishReason;
    if (finish === "SAFETY" || finish === "PROHIBITED_CONTENT") throw new BlockedError("Response blocked by safety filters");
    throw new InvalidOutputError(`Empty response from model (finish reason: ${finish ?? "unknown"})`);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new InvalidOutputError("Model did not return valid JSON");
  }
  const parsed = visionResultSchema.safeParse(json);
  if (!parsed.success) throw new InvalidOutputError(`Model JSON failed validation: ${parsed.error.issues[0]?.message}`);
  return parsed.data;
}

/**
 * Analyses one item photo. Returns a discriminated result and never throws.
 * `deps` lets tests inject the Gemini call and settings (no network).
 */
export async function analyzeItemImage(
  { bytes, mimeType }: { bytes: Uint8Array; mimeType: string },
  deps: { generate?: GenerateFn; env?: { apiKey: string; model: string; fallbackModel: string } | null } = {},
): Promise<VisionResult> {
  const env = deps.env !== undefined ? deps.env : getGeminiEnv();
  if (!env) return fail("not_configured", "GEMINI_API_KEY is not set. Add it to .env.local and restart the server.");
  if (bytes.length === 0) return fail("invalid_image", "Image is empty");

  const base64 = Buffer.from(bytes).toString("base64");
  const generate: GenerateFn =
    deps.generate ??
    ((model, signal) => {
      const ai = new GoogleGenAI({ apiKey: env.apiKey });
      return ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              { inlineData: { mimeType, data: base64 } },
              { text: "Analyse this item photo and return the JSON object." },
            ],
          },
        ],
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseJsonSchema: RESPONSE_JSON_SCHEMA,
          abortSignal: signal,
        },
      });
    });

  const attempt = async (model: string, signal: AbortSignal) => parseVisionResponse(await generate(model, signal));

  try {
    // Overload (429/5xx) or slow: fallback model. Malformed output: one retry on the same model.
    const { value: data, model } = await withModelFallback(
      env,
      async (m, signal) => {
        try {
          return await attempt(m, signal);
        } catch (err) {
          if (!(err instanceof InvalidOutputError)) throw err;
          return attempt(m, signal);
        }
      },
      LIMITS,
    );
    return { ok: true, data, model, analysedAt: new Date().toISOString() };
  } catch (err) {
    return toFailure(err);
  }
}

function toFailure(err: unknown): VisionResult {
  if (err instanceof BlockedError) return fail("blocked", err.message);
  if (err instanceof InvalidOutputError) return fail("invalid_response", err.message);
  if (err instanceof GeminiTimeoutError || (err instanceof Error && (err.name === "AbortError" || /abort/i.test(err.message)))) {
    return fail("timeout", "Gemini did not respond in time (primary and fallback model). Retry or fill the details manually.");
  }
  if (err instanceof ApiError) {
    if (err.status === 429) return fail("rate_limited", "Gemini rate limit reached. Wait a minute and retry.");
    if (err.status >= 500) return fail("api_error", "Gemini is overloaded right now (primary and fallback model). Retry in a minute or fill the details manually.");
    if (err.status === 401 || err.status === 403) return fail("api_error", "Gemini rejected the API key. Check GEMINI_API_KEY.");
    if (err.status === 404) return fail("api_error", "Gemini model not found. Check GEMINI_MODEL.");
    return fail("api_error", `Gemini API error ${err.status}`);
  }
  log.error("vision", "unexpected failure", err);
  return fail("api_error", "Unexpected error while calling Gemini");
}
