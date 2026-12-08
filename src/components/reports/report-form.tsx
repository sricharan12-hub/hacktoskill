"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertTriangle, Loader2, Lock, PackagePlus, PackageSearch, Sparkles } from "lucide-react";
import { CATEGORIES, CATEGORY_LABELS, type Report, type ReportType } from "@/types";
import { reportSchema, type ReportInput } from "@/lib/report-schema";
import type { VisionResult } from "@/lib/agents/schemas";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ImageUpload } from "./image-upload";
import { Field, inputClass } from "./form-field";
import { ReportSuccess } from "./report-success";
import { visionPrefill } from "@/lib/report-prefill";
import { cn } from "@/lib/utils";

type FieldErrors = Partial<Record<keyof ReportInput | "image", string>>;

export function ReportForm({ initialType }: { initialType: ReportType }) {
  const [type, setType] = useState<ReportType>(initialType);
  const [image, setImage] = useState<File | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitted, setSubmitted] = useState<Report | null>(null);
  const [matchCount, setMatchCount] = useState<number | null>(null);
  const [claimCode, setClaimCode] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestion, setSuggestion] = useState<string | null>(null);

  /** Asks the Vision Agent to read the photo and pre-fills empty-or-editable fields. */
  async function suggestFromPhoto() {
    if (!image || !formRef.current) return;
    setSuggesting(true);
    setSuggestion(null);
    try {
      const body = new FormData();
      body.set("image", image);
      const res = await fetch("/api/vision/analyze", { method: "POST", body });
      const result = (await res.json().catch(() => null)) as (VisionResult & { error?: string }) | null;
      if (!res.ok || !result || !result.ok) {
        setSuggestion(`AI analysis unavailable: ${result?.error ?? `request failed (${res.status})`}. Fill the fields manually.`);
        return;
      }
      const form = formRef.current.elements;
      const current = (name: string) => {
        const el = form.namedItem(name);
        return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : "";
      };
      const d = result.data;
      for (const [name, value] of Object.entries(visionPrefill(d, { itemName: current("itemName"), description: current("description") }))) {
        const el = form.namedItem(name);
        if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) el.value = value;
      }
      setSuggestion(`Filled from the photo by Gemini (${Math.round(d.confidence * 100)}% confidence). Check and edit before submitting.`);
    } catch {
      setSuggestion("AI analysis unavailable: network error. Fill the fields manually.");
    } finally {
      setSuggesting(false);
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setServerError(null);
    const formData = new FormData(e.currentTarget);
    // datetime-local has no timezone; send an ISO string from the browser's zone.
    const localDate = String(formData.get("occurredAt") ?? "");
    if (localDate && !Number.isNaN(Date.parse(localDate))) {
      formData.set("occurredAt", new Date(localDate).toISOString());
    }
    const data = Object.fromEntries(formData);
    const result = reportSchema.safeParse({ ...data, type });

    const next: FieldErrors = {};
    if (!result.success) {
      for (const issue of result.error.issues) {
        const key = issue.path[0] as keyof ReportInput;
        next[key] ??= issue.message;
      }
    }
    if (!image && !errors.image) next.image = "Add a photo so the Vision Agent can analyse it";
    if (errors.image) next.image = errors.image;

    setErrors(next);
    if (!result.success || Object.keys(next).length > 0 || !image) return;

    formData.set("type", type);
    formData.set("image", image);
    setSubmitting(true);
    try {
      const res = await fetch("/api/reports", { method: "POST", body: formData });
      const body = (await res.json().catch(() => null)) as
        | { item?: Report; error?: string; details?: Record<string, string[]>; matching?: { status: string; count?: number }; claimCode?: string | null }
        | null;
      if (!res.ok || !body?.item) {
        const fieldErrors: FieldErrors = {};
        for (const [key, messages] of Object.entries(body?.details ?? {})) {
          fieldErrors[key as keyof ReportInput] = messages[0];
        }
        setErrors(fieldErrors);
        setServerError(body?.error ?? `Request failed (${res.status})`);
        return;
      }
      setMatchCount(body.matching?.status === "completed" ? (body.matching.count ?? 0) : null);
      setClaimCode(body.claimCode ?? null);
      setSubmitted(body.item);
    } catch {
      setServerError("Network error. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <ReportSuccess
        report={submitted}
        claimCode={claimCode}
        matchCount={matchCount}
        onReset={() => {
          setSubmitted(null);
          setImage(null);
          setClaimCode(null);
        }}
      />
    );
  }

  const isLost = type === "lost";

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="grid gap-6 lg:grid-cols-5">
      <Card className="space-y-6 p-5 sm:p-6 lg:col-span-3">
        <div>
          <span className="mb-1.5 block text-sm font-medium text-ink-800">Report type</span>
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-ink-100 p-1" role="radiogroup">
            {(["lost", "found"] as const).map((t) => {
              const Icon = t === "lost" ? PackageSearch : PackagePlus;
              const active = type === t;
              return (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setType(t)}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium transition",
                    active ? "bg-white text-ink-950 shadow-sm" : "text-ink-500 hover:text-ink-800",
                  )}
                >
                  <Icon className={cn("size-4", active && (t === "lost" ? "text-rose-500" : "text-brand-600"))} />
                  I {t} something
                </button>
              );
            })}
          </div>
        </div>

        <Field label="Item name" name="itemName" error={errors.itemName}>
          <input id="itemName" name="itemName" className={inputClass} placeholder="e.g. Black HP laptop backpack" />
        </Field>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Category" name="category" error={errors.category}>
            <select id="category" name="category" defaultValue="" className={inputClass}>
              <option value="" disabled>
                Select a category
              </option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Colour" name="colour" error={errors.colour}>
            <input id="colour" name="colour" className={inputClass} placeholder="e.g. Black" />
          </Field>
          <Field label="Brand" name="brand" optional error={errors.brand}>
            <input id="brand" name="brand" className={inputClass} placeholder="e.g. HP" />
          </Field>
          <Field
            label={isLost ? "Date & time lost" : "Date & time found"}
            name="occurredAt"
            error={errors.occurredAt}
          >
            <input id="occurredAt" name="occurredAt" type="datetime-local" className={inputClass} />
          </Field>
        </div>

        <Field
          label={isLost ? "Last seen location" : "Where you found it"}
          name="location"
          error={errors.location}
        >
          <input id="location" name="location" className={inputClass} placeholder="e.g. Central Library, 2nd floor" />
        </Field>

        <Field
          label="Description"
          name="description"
          error={errors.description}
          hint="Visible features help matching: stickers, scratches, keychains, contents."
        >
          <textarea id="description" name="description" rows={4} className={inputClass} />
        </Field>

        {isLost && (
          <div className="rounded-xl bg-ink-950 p-4 text-ink-200">
            <Field
              label="Private ownership details"
              name="privateDetails"
              optional
              error={errors.privateDetails}
            >
              <textarea
                id="privateDetails"
                name="privateDetails"
                rows={3}
                className={cn(inputClass, "bg-ink-900 text-white ring-ink-700 placeholder:text-ink-500")}
                placeholder="e.g. Lock-screen photo is a beach; inner pocket has a library card ending 4521"
              />
            </Field>
            <p className="mt-2 flex items-start gap-1.5 text-xs text-ink-400">
              <Lock className="mt-0.5 size-3.5 shrink-0 text-brand-300" />
              Private. Never shown to finders. Used only to create verification questions.
            </p>
          </div>
        )}
      </Card>

      <div className="space-y-6 lg:col-span-2">
        <Card className="p-5 sm:p-6">
          <h2 className="mb-1 text-sm font-semibold text-ink-900">Item photo</h2>
          <p className="mb-4 text-xs text-ink-500">
            {isLost ? "Use any photo of the item you have." : "Take a clear photo of the item you found."}
          </p>
          <ImageUpload
            file={image}
            error={errors.image}
            onChange={(file, error) => {
              setImage(file);
              setSuggestion(null);
              setErrors((prev) => ({ ...prev, image: error ?? undefined }));
            }}
          />
          {image && (
            <Button type="button" variant="secondary" className="mt-3 w-full" onClick={suggestFromPhoto} disabled={suggesting}>
              {suggesting ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4 text-brand-600" />}
              {suggesting ? "Analysing photo…" : "Fill details from photo (AI)"}
            </Button>
          )}
          <p aria-live="polite" className="mt-2 text-xs text-ink-600">
            {suggestion}
          </p>
        </Card>
        {serverError && (
          <div role="alert" className="flex items-start gap-2 rounded-lg bg-rose-50 p-3 text-sm text-rose-700 ring-1 ring-rose-200">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            {serverError}
          </div>
        )}
        <Button type="submit" size="lg" className="w-full" disabled={submitting}>
          {submitting ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Saving report…
            </>
          ) : (
            <>Submit {type} report</>
          )}
        </Button>
        <p className="text-center text-xs text-ink-500">
          Your photo is stored securely. Private details are never shown to other users.{" "}
          <Link href="/dashboard" className="underline">
            Back to dashboard
          </Link>
        </p>
      </div>
    </form>
  );
}
