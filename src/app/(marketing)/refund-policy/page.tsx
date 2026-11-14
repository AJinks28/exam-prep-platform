import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal-page";
import { legalPages } from "@/content/legal";

const page = legalPages["refund-policy"];

export const metadata: Metadata = {
  title: page.title,
  description: page.description,
};

export default function RefundPolicyPage() {
  return <LegalPage page={page} />;
}
