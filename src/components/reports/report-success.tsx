"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Copy, KeyRound, Sparkles } from "lucide-react";
import type { Report } from "@/types";
import { Card } from "@/components/ui/card";
import { Button, ButtonLink } from "@/components/ui/button";

/** Shown after a report is saved: AI result, claim code (lost reports, shown once) and match count. */
export function ReportSuccess({
  report,
  claimCode,
  matchCount,
  onReset,
}: {
  report: Report;
  claimCode: string | null;
  matchCount: number | null;
  onReset: () => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
      <Card role="status" aria-live="polite" className="mx-auto max-w-xl p-8 text-center">
        <CheckCircle2 className="mx-auto size-12 text-brand-500" />
        <h2 className="mt-4 text-lg font-semibold text-ink-950">Report saved</h2>
        <p className="mt-2 text-sm text-ink-600">
          <strong>{report.itemName}</strong> is stored with its photo. The agents analysed it and searched for
          matches.
        </p>
        {report.aiAnalysis?.status === "completed" && (
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-brand-50 px-2 py-1 text-xs font-medium text-brand-800">
            <Sparkles className="size-3.5" /> Vision Agent identified: {report.aiAnalysis.result.object_type}
          </p>
        )}
        {claimCode && (
          <div className="mt-5 rounded-xl bg-ink-950 p-4 text-left text-ink-200">
            <p className="flex items-center gap-2 text-sm font-semibold text-white">
              <KeyRound className="size-4 text-brand-300" /> Your claim code
            </p>
            <div className="mt-2 flex items-center gap-2">
              <code className="flex-1 rounded-md bg-white/10 px-3 py-2 font-mono text-lg tracking-wider text-white">{claimCode}</code>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(claimCode);
                    setCopied(true);
                  } catch {
                    setCopied(false);
                  }
                }}
              >
                <Copy className="size-3.5" /> {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <p className="mt-2 text-xs text-ink-400">
              Save it now: it is shown only once and is needed to answer verification questions for a match. Do not
              share it. It proves the item is yours.
            </p>
          </div>
        )}
        {matchCount !== null && (
          <p className="mt-3 text-sm text-ink-700">
            Detective Agent: {matchCount === 0 ? "no possible matches yet. You will see them when similar reports arrive." : (
              <Link href="/matches" className="font-medium text-brand-700 underline">
                {matchCount} possible {matchCount === 1 ? "match" : "matches"} found
              </Link>
            )}
          </p>
        )}
        {report.aiAnalysis?.status === "failed" && (
          <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
            AI analysis failed ({report.aiAnalysis.error.message}). Your report is saved; retry from the report page.
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <ButtonLink href={`/reports/${report.id}`}>View report & AI analysis</ButtonLink>
          <Button variant="secondary" onClick={onReset}>
            Submit another report
          </Button>
        </div>
      </Card>
  );
}
