import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal-page";
import { legalPages } from "@/content/legal";

const page = legalPages["disclaimer"];

export const metadata: Metadata = {
  title: page.title,
  description: page.description,
};

export default function DisclaimerPage() {
  return <LegalPage page={page} />;
}
