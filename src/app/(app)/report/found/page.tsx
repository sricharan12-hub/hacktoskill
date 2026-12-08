import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { ReportForm } from "@/components/reports/report-form";

export const metadata: Metadata = { title: "Report found item · Lost & Found AI Detective" };

export default function ReportFoundPage() {
  return (
    <>
      <PageHeader
        title="Report a found item"
        description="Thanks for helping. Upload a photo and the AI agents will look for the owner."
      />
      <ReportForm initialType="found" />
    </>
  );
}
