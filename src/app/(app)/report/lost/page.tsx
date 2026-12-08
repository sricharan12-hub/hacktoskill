import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { ReportForm } from "@/components/reports/report-form";

export const metadata: Metadata = { title: "Report lost item · Lost & Found AI Detective" };

export default function ReportLostPage() {
  return (
    <>
      <PageHeader
        title="Report a lost item"
        description="Describe what you lost. The AI agents will compare it with every found report on campus."
      />
      <ReportForm initialType="lost" />
    </>
  );
}
