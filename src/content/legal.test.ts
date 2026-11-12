import { describe, expect, it } from "vitest";
import { footer } from "@/content/home";
import {
  legalPages,
  placeholder,
  reviewNotice,
  type LegalPageContent,
  type LegalSlug,
} from "@/content/legal";

function textOf(page: LegalPageContent): string {
  return [
    page.title,
    page.description,
    page.intro,
    ...page.blocks.flatMap((block) => [
      block.heading,
      ...(block.paragraphs ?? []),
      ...(block.items ?? []),
      ...(block.details?.flatMap((d) => [d.label, d.value]) ?? []),
    ]),
  ].join("\n");
}

const slugs = Object.keys(legalPages) as LegalSlug[];

describe("the footer and the static pages (DEC-67)", () => {
  it("has a page for every footer link, under the same name", () => {
    expect(footer.legalLinks.map((link) => link.href).sort()).toEqual(
      slugs.map((slug) => `/${slug}`).sort(),
    );
    for (const link of footer.legalLinks) {
      const page = legalPages[link.href.slice(1) as LegalSlug];
      expect(page.title).toBe(link.label);
    }
  });

  it("gives every page text, headings and no empty block", () => {
    for (const slug of slugs) {
      const page = legalPages[slug];
      expect(page.intro.length, slug).toBeGreaterThan(20);
      expect(page.blocks.length, slug).toBeGreaterThan(0);
      const headings = page.blocks.map((block) => block.heading);
      expect(new Set(headings).size, `${slug}: headings repeat`).toBe(
        headings.length,
      );
      for (const block of page.blocks) {
        const count =
          (block.paragraphs?.length ?? 0) +
          (block.items?.length ?? 0) +
          (block.details?.length ?? 0);
        expect(count, `${slug}: ${block.heading}`).toBeGreaterThan(0);
      }
    }
  });
});

describe("the template-text rule (DEC-67)", () => {
  it("says on every page's notice that it is template text and not legal advice", () => {
    expect(reviewNotice).toMatch(/template text/i);
    expect(reviewNotice).toMatch(/not reviewed legal advice/i);
  });

  it("holds no real email address, phone number or web address", () => {
    for (const slug of slugs) {
      const text = textOf(legalPages[slug]);
      expect(text, slug).not.toMatch(/[\w.+-]+@[\w-]+\.[a-z]{2,}/i);
      expect(text, slug).not.toMatch(/(\+?\d[\s-]?){10,}/);
      expect(text, slug).not.toMatch(/https?:\/\//i);
    }
  });

  it("leaves the contact details of the client as placeholders", () => {
    const details = legalPages.contact.blocks.flatMap(
      (block) => block.details ?? [],
    );
    expect(details.map((d) => d.label)).toEqual([
      "Email",
      "Phone",
      "Address",
      "Hours",
    ]);
    for (const detail of details) {
      expect(detail.value).toContain(placeholder);
    }
  });

  it("promises nothing the product does not do", () => {
    const refund = textOf(legalPages["refund-policy"]);
    // Refunds are manual and carry no timeline (OQ-13, RISK-28b).
    expect(refund).not.toMatch(
      /\bwithin\s+\d+\s+(business\s+|working\s+)?days?\b/i,
    );
    expect(refund).not.toMatch(
      /\b\d+\s*(-|to)\s*\d+\s+(business\s+|working\s+)?days?\b/i,
    );
    expect(refund).not.toMatch(/automatically (refund|cancel|end)/i);
    expect(refund).toMatch(/not automatic/i);
    expect(refund).toMatch(/does not by itself end access/i);
    // No GST invoice (OQ-14).
    expect(refund).toMatch(/does not issue tax invoices/i);
    // A plan is a one-time payment, not a subscription that renews (DEC-59).
    expect(refund).toMatch(/does not renew|Nothing renews/i);
    expect(textOf(legalPages.terms)).toMatch(/does not renew by itself/i);
  });

  it("states the facts the code establishes, so a change to them is noticed", () => {
    const terms = textOf(legalPages.terms);
    expect(terms).toMatch(/one device at a time/i);
    expect(terms).toMatch(/Razorpay/);
    expect(terms).toMatch(/not received or stored by the platform/i);

    const privacy = textOf(legalPages.privacy);
    for (const stored of [
      "full name",
      "email address",
      "mobile number",
      "referral code",
      "user-agent",
      "order and payment numbers",
    ]) {
      expect(privacy.toLowerCase(), stored).toContain(stored);
    }
    expect(privacy).toMatch(/does not use analytics, advertising or tracking/i);
    expect(privacy).toMatch(/Razorpay may set its own cookies/i);
    // Students cannot edit or delete their account in the app yet.
    expect(privacy).toMatch(/cannot yet change your profile/i);
    // Nothing the product does not decide: no region and no retention period.
    expect(privacy).not.toMatch(
      /\b(stored|kept|held) in (india|mumbai|the eu)\b/i,
    );
    expect(privacy).not.toMatch(/\b(kept|retained|stored) for \d+/i);
  });
});
