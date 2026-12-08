// Vision Agent: response parsing and model fallback with an injected fake Gemini (no network).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "@google/genai";
import { analyzeItemImage, parseVisionResponse, BlockedError, InvalidOutputError } from "@/lib/agents/vision-agent";

const valid = {
  category: "bags",
  object_type: "Laptop backpack",
  color: ["Black"],
  brand: "Unknown",
  shape: "Rectangular",
  material: "Nylon",
  distinguishing_features: ["Front zip pocket"],
  additional_observations: [],
  confidence: 0.9,
};
const env = { apiKey: "test-key", model: "primary-model", fallbackModel: "fallback-model" };
const image = { bytes: new Uint8Array([1, 2, 3]), mimeType: "image/png" };

test("parses valid JSON into VisionData", () => {
  assert.deepEqual(parseVisionResponse({ text: JSON.stringify(valid) }), valid);
});

test("rejects safety blocks, empty, non-JSON and schema-invalid output", () => {
  assert.throws(() => parseVisionResponse({ promptFeedback: { blockReason: "SAFETY" } }), BlockedError);
  assert.throws(() => parseVisionResponse({ candidates: [{ finishReason: "SAFETY" }] }), BlockedError);
  assert.throws(() => parseVisionResponse({ text: "" }), InvalidOutputError);
  assert.throws(() => parseVisionResponse({ text: "not json" }), InvalidOutputError);
  assert.throws(() => parseVisionResponse({ text: JSON.stringify({ ...valid, confidence: 7 }) }), InvalidOutputError);
  assert.throws(() => parseVisionResponse({ text: JSON.stringify({ ...valid, category: "spaceship" }) }), InvalidOutputError);
});

test("success reports the model that answered", async () => {
  const r = await analyzeItemImage(image, { env, generate: async () => ({ text: JSON.stringify(valid) }) });
  assert.equal(r.ok, true);
  assert.equal(r.model, "primary-model");
});

test("overloaded primary falls back to the fallback model", async () => {
  const calls = [];
  const generate = async (model) => {
    calls.push(model);
    if (model === "primary-model") throw new ApiError({ message: "overloaded", status: 503 });
    return { text: JSON.stringify(valid) };
  };
  const r = await analyzeItemImage(image, { env, generate });
  assert.deepEqual(calls, ["primary-model", "fallback-model"]);
  assert.equal(r.ok && r.model, "fallback-model");
});

test("malformed output is retried once on the same model, then reported", async () => {
  let n = 0;
  const r = await analyzeItemImage(image, { env, generate: async () => (n++, { text: "{bad" }) });
  assert.equal(r.ok, false);
  assert.equal(r.error.code, "invalid_response");
  assert.equal(n, 2);
});

test("clear error codes: not configured, empty image, rate limit, bad key", async () => {
  assert.equal((await analyzeItemImage(image, { env: null })).error.code, "not_configured");
  assert.equal((await analyzeItemImage({ bytes: new Uint8Array(), mimeType: "image/png" }, { env })).error.code, "invalid_image");
  const rate = await analyzeItemImage(image, { env: { ...env, fallbackModel: env.model }, generate: async () => { throw new ApiError({ message: "x", status: 429 }); } });
  assert.equal(rate.error.code, "rate_limited");
  const auth = await analyzeItemImage(image, { env, generate: async () => { throw new ApiError({ message: "x", status: 403 }); } });
  assert.equal(auth.error.code, "api_error");
  assert.match(auth.error.message, /API key/);
});
