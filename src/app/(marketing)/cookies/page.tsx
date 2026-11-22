import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal-page";
import { legalPages } from "@/content/legal";

const page = legalPages["cookies"];

export const metadata: Metadata = {
  title: page.title,
  description: page.description,
};

export default function CookiesPage() {
  return <LegalPage page={page} />;
}
