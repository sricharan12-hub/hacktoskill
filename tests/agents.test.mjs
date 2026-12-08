// Agent logic that does not need the database: question leak filter,
// Detective helpers and the orchestrator's isolated step runner.
import { test } from "node:test";
import assert from "node:assert/strict";
import { filterQuestions } from "@/lib/agents/verification-agent";
import { templateExplanation, toMatchable } from "@/lib/agents/detective-agent";
import { step } from "@/lib/agents/step-runner";
import { scorePair } from "@/lib/matching/scoring";

const publicInfo = "Black HP laptop backpack with a guitar keychain. Central Library 2nd floor.";

test("verification questions that leak public info or repeat are dropped", () => {
  const q = (question, expected_answer) => ({ question, expected_answer, accepted_variants: [], source_field: "ownerNotes" });
  const kept = filterQuestions(
    [
      q("What is attached to the zipper?", "Guitar keychain"),
      q("What sticker is inside the laptop sleeve?", "Blue Spider-Man sticker"),
      q("What sticker is inside the laptop sleeve?", "Blue Spider-Man sticker"),
      q("Is the blue spider-man sticker inside?", "Blue Spider-Man sticker"),
      q("Whose name is on the library card?", "Ananya"),
    ],
    publicInfo,
  );
  assert.deepEqual(kept.map((k) => k.expected_answer), ["Blue Spider-Man sticker", "Ananya"]);
});

const report = (over) => ({
  id: "r1",
  type: "lost",
  itemName: "Black backpack",
  category: "bags",
  description: "Black backpack with zip pocket",
  colour: "Black",
  brand: null,
  location: "Library",
  occurredAt: "2026-12-07T10:00:00Z",
  imageUrl: null,
  status: "open",
  reporterName: null,
  createdAt: "2026-12-07T10:00:00Z",
  ...over,
});

test("Detective uses Vision output only when analysis completed", () => {
  assert.equal(toMatchable(report({ aiAnalysis: null })).vision, null);
  const result = { category: "bags", object_type: "Backpack", color: ["Black"], brand: "Unknown", shape: "x", material: "x", distinguishing_features: [], additional_observations: [], confidence: 0.8 };
  const done = { status: "completed", agent: "vision", model: "m", analysed_at: "t", result };
  assert.deepEqual(toMatchable(report({ aiAnalysis: done })).vision, result);
  const failed = { status: "failed", agent: "vision", attempted_at: "t", error: { code: "timeout", message: "x" } };
  assert.equal(toMatchable(report({ aiAnalysis: failed })).vision, null);
});

test("template explanation is labelled as not AI and never claims ownership", () => {
  const r = scorePair(toMatchable(report({})), toMatchable(report({ id: "f1", type: "found" })));
  const text = templateExplanation(r);
  assert.match(text, /generated without AI/);
  assert.match(text, /Ownership is not confirmed/);
});

test("step runner records success, isolates failures and never throws", async () => {
  const logged = [];
  const logRun = async (run) => void logged.push(run);
  const steps = [];
  const ctx = (agent) => ({ workflowId: "w", agent, operation: "op", input: { private_details: "secret", item_id: "i" }, output: (v) => ({ v }) });

  assert.equal(await step(steps, ctx("vision"), async () => 42, logRun), 42);
  assert.equal(await step(steps, ctx("detective"), async () => { throw new Error("db down"); }, logRun), null);
  const failedIf = { ...ctx("verification"), failedIf: (v) => (v.ok ? null : "agent said no") };
  assert.deepEqual(await step(steps, failedIf, async () => ({ ok: false }), logRun), { ok: false });

  assert.deepEqual(steps.map((s) => `${s.agent}:${s.status}`), ["vision:ok", "detective:failed", "verification:failed"]);
  assert.equal(steps[1].error, "db down");
  assert.equal(logged.length, 3);
  assert.equal(logged[1].status, "failed");
  assert.ok(steps.every((s) => typeof s.durationMs === "number"));
});

test("a failing logger does not break the step", async () => {
  const steps = [];
  const value = await step(steps, { workflowId: "w", agent: "vision", operation: "op", input: {}, output: () => ({}) }, async () => "ok", async () => {});
  assert.equal(value, "ok");
});
