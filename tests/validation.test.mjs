// Input validation and small security helpers used by the API routes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { reportSchema, validateImage } from "@/lib/report-schema";
import { detectImageMime, readImageField } from "@/lib/image-check";
import { safeNextPath } from "@/lib/auth/redirect";
import { createMemoryLimiter } from "@/lib/auth/rate-limit";
import { visionPrefill } from "@/lib/report-prefill";
import { withModelFallback, GeminiTimeoutError } from "@/lib/agents/gemini-call";
import { ApiError } from "@google/genai";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
const WEBP = new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBP")]);

const goodReport = {
  type: "lost",
  itemName: "Black backpack",
  category: "bags",
  description: "Black backpack with a laptop sleeve",
  colour: "Black",
  location: "Central Library",
  occurredAt: "2026-12-07T10:00:00.000Z",
};

test("report schema accepts a valid report and trims", () => {
  const r = reportSchema.safeParse({ ...goodReport, itemName: "  Black backpack  " });
  assert.equal(r.success, true);
  assert.equal(r.data.itemName, "Black backpack");
});

test("report schema rejects bad fields with field messages", () => {
  const r = reportSchema.safeParse({ ...goodReport, category: "spaceship", description: "short", occurredAt: "2999-01-01T00:00:00Z" });
  assert.equal(r.success, false);
  const fields = r.error.issues.map((i) => i.path[0]);
  assert.ok(fields.includes("category") && fields.includes("description") && fields.includes("occurredAt"));
});

test("image type is detected from bytes, not the file name", () => {
  assert.equal(detectImageMime(PNG), "image/png");
  assert.equal(detectImageMime(JPG), "image/jpeg");
  assert.equal(detectImageMime(WEBP), "image/webp");
  assert.equal(detectImageMime(new TextEncoder().encode("<?php echo 1;")), null);
});

test("upload field: missing, oversized, disguised and valid files", async () => {
  const form = (file) => {
    const f = new FormData();
    if (file) f.set("image", file);
    return f;
  };
  assert.equal((await readImageField(form(null))).status, 400);
  const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.png", { type: "image/png" });
  assert.equal((await readImageField(form(big))).status, 413);
  const fake = new File([new TextEncoder().encode("not an image")], "cat.png", { type: "image/png" });
  assert.equal((await readImageField(form(fake))).status, 415);
  const ok = await readImageField(form(new File([PNG], "x.png", { type: "image/png" })));
  assert.equal(ok.ok, true);
  assert.equal(ok.image.mime, "image/png");
  assert.equal(validateImage(new File(["x"], "x.gif", { type: "image/gif" })), "Use a JPG, PNG or WebP image");
});

test("sign-in redirect only allows same-site paths", () => {
  assert.equal(safeNextPath("/matches/1"), "/matches/1");
  assert.equal(safeNextPath(null), "/dashboard");
  assert.equal(safeNextPath("https://evil.example"), "/dashboard");
  assert.equal(safeNextPath("//evil.example"), "/dashboard");
  assert.equal(safeNextPath("/\\evil.example"), "/dashboard");
});

test("in-memory rate limiter fallback allows N per window then blocks", () => {
  const allow = createMemoryLimiter(60_000, 3);
  const t = 1_000;
  assert.deepEqual([1, 2, 3, 4].map(() => allow("ip", t)), [true, true, true, false]);
  assert.equal(allow("other-ip", t), true);
  assert.equal(allow("ip", t + 60_000), true);
});

test("vision prefill never overwrites what the user typed", () => {
  const data = { category: "bags", color: ["Black", "Grey"], brand: "Unknown", object_type: "Backpack", distinguishing_features: ["Zip pocket"] };
  assert.deepEqual(visionPrefill(data, { itemName: "", description: "" }), {
    category: "bags",
    colour: "Black, Grey",
    itemName: "Backpack",
    description: "Backpack. Zip pocket",
  });
  const kept = visionPrefill({ ...data, brand: "HP" }, { itemName: "My bag", description: "Mine" });
  assert.equal(kept.itemName, undefined);
  assert.equal(kept.description, undefined);
  assert.equal(kept.brand, "HP");
});

test("model fallback: transient errors and timeouts move on, real errors stop", async () => {
  const models = { model: "a", fallbackModel: "b" };
  const limits = { primaryMs: 50, fallbackMs: 50 };
  const r1 = await withModelFallback(models, async (m) => { if (m === "a") throw new ApiError({ message: "x", status: 503 }); return m; }, limits);
  assert.deepEqual(r1, { value: "b", model: "b" });
  const r2 = await withModelFallback(models, (m, signal) => m === "a" ? new Promise((_, rej) => signal.addEventListener("abort", () => rej(new Error("aborted")))) : Promise.resolve(m), limits);
  assert.equal(r2.model, "b");
  await assert.rejects(withModelFallback(models, async () => { throw new ApiError({ message: "bad request", status: 400 }); }, limits), /bad request/);
  await assert.rejects(
    withModelFallback(models, (m, signal) => new Promise((_, rej) => signal.addEventListener("abort", () => rej(new Error("aborted")))), limits),
    GeminiTimeoutError,
  );
});
