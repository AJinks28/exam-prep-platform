import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal-page";
import { legalPages } from "@/content/legal";

const page = legalPages["copyright"];

export const metadata: Metadata = {
  title: page.title,
  description: page.description,
};

export default function CopyrightPage() {
  return <LegalPage page={page} />;
}
