// Supporting modules: claim codes, environment parsing, errors, DB row parsing,
// stored AI analysis and the geo/time matching signals.
import { test } from "node:test";
import assert from "node:assert/strict";
import { claimCodeMatches, generateClaimCode, hashClaimCode } from "@/lib/auth/claim";
import { DEFAULT_GEMINI_FALLBACK_MODEL, DEFAULT_GEMINI_MODEL, SupabaseNotConfiguredError, getAdminPasscode, getGeminiEnv, getPublicEnv, getServerEnv } from "@/lib/env";
import { AppError, DbError, errorMessage } from "@/lib/errors";
import { itemRowSchema, parseRows, parseRow } from "@/lib/db/rows";
import { parseStoredAnalysis, toStoredAnalysis } from "@/lib/agents/schemas";
import { locationSignal, timeSignal, categorySignal } from "@/lib/matching/signals";

function withEnv(vars, fn) {
  const saved = {};
  for (const k of Object.keys(vars)) {
    saved[k] = process.env[k];
    if (vars[k] === undefined) delete process.env[k];
    else process.env[k] = vars[k];
  }
  try {
    return fn();
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

test("claim codes: format, case-insensitive hash match, wrong code rejected", () => {
  const code = generateClaimCode();
  assert.match(code, /^LF-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  const hash = hashClaimCode(code);
  assert.equal(hash.length, 64);
  assert.ok(!hash.includes(code));
  assert.equal(claimCodeMatches(code.toLowerCase(), hash), true);
  assert.equal(claimCodeMatches("LF-AAAA-AAAA", hash), false);
  assert.equal(claimCodeMatches(code, null), false);
  assert.equal(claimCodeMatches("", hash), false);
});

test("env: missing Supabase config throws a clear, typed error", () => {
  withEnv({ NEXT_PUBLIC_SUPABASE_URL: undefined, NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: undefined }, () => {
    assert.throws(() => getPublicEnv(), SupabaseNotConfiguredError);
  });
});

test("env: publishable key is accepted as the anon key; service key required on server", () => {
  const base = { NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_xxxxxxxxxxxxxxxxxxxx" };
  withEnv({ ...base, SUPABASE_SERVICE_ROLE_KEY: undefined }, () => {
    assert.equal(getPublicEnv().NEXT_PUBLIC_SUPABASE_ANON_KEY, base.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    assert.throws(() => getServerEnv(), /SUPABASE_SERVICE_ROLE_KEY/);
  });
});

test("env: Gemini defaults and admin passcode minimum length", () => {
  withEnv({ GEMINI_API_KEY: "test-key-1234567890", GEMINI_MODEL: undefined, GEMINI_FALLBACK_MODEL: undefined }, () => {
    assert.deepEqual(getGeminiEnv(), { apiKey: "test-key-1234567890", model: DEFAULT_GEMINI_MODEL, fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL });
  });
  withEnv({ GEMINI_API_KEY: undefined }, () => assert.equal(getGeminiEnv(), null));
  withEnv({ ADMIN_PASSCODE: "short" }, () => assert.equal(getAdminPasscode(), null));
  withEnv({ ADMIN_PASSCODE: "long-enough-passcode" }, () => assert.equal(getAdminPasscode(), "long-enough-passcode"));
});

test("errors carry a status; DbError is an AppError", () => {
  const e = new DbError("nope", 404);
  assert.ok(e instanceof AppError);
  assert.equal(e.status, 404);
  assert.equal(new AppError("x").status, 500);
  assert.equal(errorMessage(new Error("boom")), "boom");
  assert.equal(errorMessage("plain"), "plain");
});

test("DB rows are validated; schema drift fails with a helpful message", () => {
  const row = { id: "1", item_type: "lost", item_name: "Bag", category: "bags", description: "Black bag here", color: "Black", brand: null, location: "Library", reported_at: "t", image_url: null, ai_analysis: {}, status: "open", created_at: "t" };
  assert.equal(parseRow(itemRowSchema, row, "items").is_demo, false);
  assert.throws(() => parseRows(itemRowSchema, [{ ...row, status: "teleported" }], "items"), (err) => err instanceof DbError && err.status === 503 && /items row shape/.test(err.message));
  assert.deepEqual(parseRows(itemRowSchema, null, "items"), []);
});

test("stored AI analysis round-trips and rejects junk", () => {
  const data = { category: "bags", object_type: "Backpack", color: ["Black"], brand: "Unknown", shape: "x", material: "x", distinguishing_features: [], additional_observations: [], confidence: 0.5 };
  const ok = toStoredAnalysis({ ok: true, data, model: "m", analysedAt: "t" });
  assert.deepEqual(parseStoredAnalysis(ok), ok);
  const failed = toStoredAnalysis({ ok: false, error: { code: "timeout", message: "slow" } });
  assert.equal(parseStoredAnalysis(failed).status, "failed");
  assert.equal(parseStoredAnalysis({}), null);
  assert.equal(parseStoredAnalysis("junk"), null);
});

const item = (over) => ({ id: "x", type: "lost", status: "open", category: "bags", itemName: "Bag", description: "", colour: null, brand: null, location: null, occurredAt: null, vision: null, ...over });

test("location: GPS distance decays; text containment counts as close", () => {
  const near = locationSignal(item({ latitude: 17.385, longitude: 78.4867 }), item({ latitude: 17.3851, longitude: 78.4868 }));
  assert.ok(near.score > 0.9);
  const far = locationSignal(item({ latitude: 17.385, longitude: 78.4867 }), item({ latitude: 17.4, longitude: 78.5 }));
  assert.ok(far.score < 0.01);
  assert.ok(locationSignal(item({ location: "Library" }), item({ location: "Central Library 2nd floor" })).score >= 0.85);
  assert.equal(locationSignal(item({}), item({ location: "Library" })).available, false);
});

test("time: found long before the loss is penalised; missing time is unavailable", () => {
  const before = timeSignal(item({ occurredAt: "2026-12-07T10:00:00Z" }), item({ occurredAt: "2026-12-06T10:00:00Z" }));
  assert.equal(before.score, 0.05);
  assert.equal(timeSignal(item({}), item({ occurredAt: "2026-12-06T10:00:00Z" })).available, false);
  assert.ok(timeSignal(item({ occurredAt: "2026-12-07T10:00:00Z" }), item({ occurredAt: "2026-12-07T10:30:00Z" })).score > 0.99);
});

test("category: related groups score partially", () => {
  assert.equal(categorySignal(item({ category: "wallets_cards" }), item({ category: "id_documents" })).score, 0.5);
  assert.equal(categorySignal(item({ category: "keys" }), item({ category: "clothing" })).score, 0);
  assert.equal(categorySignal(item({ category: null }), item({ category: null })).available, false);
});
