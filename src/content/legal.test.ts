import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEVICE_COOKIE_MAX_AGE_SECONDS,
  deviceCookieOptions,
} from "@/lib/auth/device-token";
import { authCookieOptions } from "@/lib/supabase/cookie-options";
import { footer } from "@/content/home";
import { GPAT } from "@/lib/tests/gpat";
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
      // A run of digits with the usual separators, counted by its digits, so
      // "(022) 1234.5678" and "98765 4321" are caught as well as "9876543210".
      for (const run of text.match(/\d[\d\s().+-]{6,}\d/g) ?? []) {
        expect(run.replace(/\D/g, "").length, `${slug}: "${run}"`).toBeLessThan(
          8,
        );
      }
      expect(text, slug).not.toMatch(/https?:\/\//i);
      expect(text, slug).not.toMatch(/\bwww\./i);
      expect(text, slug).not.toMatch(
        /\b[a-z0-9-]+\.(com|in|org|net|co|io|edu|gov|info)\b/i,
      );
    }
  });

  it("leaves the contact details of the client as placeholders, and no placeholder inside another", () => {
    const details = legalPages.contact.blocks.flatMap(
      (block) => block.details ?? [],
    );
    expect(details.map((d) => d.label)).toEqual([
      "Email",
      "Phone",
      "Address",
      "Hours",
    ]);
    // Exactly the placeholder: a real value followed by one would not pass.
    for (const detail of details) {
      expect(detail.value).toBe(placeholder);
    }
    for (const slug of slugs) {
      expect(textOf(legalPages[slug]), slug).not.toMatch(/\[[^\]]*\[/);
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
    // The payment number is not shown after a successful payment (buy-button.tsx).
    expect(textOf(legalPages.contact) + refund).not.toMatch(
      /shown (on the screen )?after (you )?pa(y|id|ying)/i,
    );
  });

  it("keeps the wording of the facts DEC-67 lists (the wording only: the next test checks the code)", () => {
    const terms = textOf(legalPages.terms);
    expect(terms).toMatch(/one device at a time/i);
    expect(terms).toMatch(/ticking a box on the register page/i);
    // DEC-74: a plan that can be bought once per student, and what happens to a second payment.
    expect(terms).toMatch(/Some plans can be bought once per student/);
    expect(terms).toMatch(/no second plan is started/);
    // DEC-73: the marking rule of a test, and no claim of "no negative marking".
    expect(terms).toMatch(
      /\+4 for each correct answer, -1 for each incorrect answer and 0 for a skipped question/,
    );
    expect(terms).not.toMatch(/no negative marking/i);
    // DEC-72: the register form asks for these, so the Terms say so.
    expect(terms).toMatch(/college name, city and state/i);
    expect(terms).toMatch(/Razorpay/);
    expect(terms).toMatch(/not received or stored by the platform/i);

    const privacy = textOf(legalPages.privacy);
    for (const stored of [
      "full name",
      "email address",
      "mobile number",
      "college name, city and state",
      "referral code",
      "user-agent",
      "order and payment numbers",
    ]) {
      expect(privacy.toLowerCase(), stored).toContain(stored);
    }
    // DEC-72: the database lets administrators read the three student details, so the
    // sentence about what they can see names them (the console shows them with item 7).
    expect(privacy).toMatch(
      /Administrators of the platform can see your name, email address, mobile number, college name, city and state, the referral code you entered/,
    );
    // DEC-75: the admin can download the student details, and each download is recorded.
    expect(privacy).toMatch(/download these student details/);
    expect(privacy).toMatch(
      /Each download is recorded with who made it, when and how many students it held/,
    );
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

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
      ? [path]
      : [];
  });
}

describe("the pages still match the code they describe (DEC-67)", () => {
  it("has a page file for every static page, showing its own content", () => {
    for (const slug of slugs) {
      const file = join(process.cwd(), "src/app/(marketing)", slug, "page.tsx");
      expect(existsSync(file), file).toBe(true);
      expect(readFileSync(file, "utf8"), slug).toContain(
        `legalPages["${slug}"]`,
      );
    }
  });

  it("has no analytics, advertising or browser-storage code, which the privacy page says", () => {
    const packageJson = JSON.parse(
      readFileSync(join(process.cwd(), "package.json"), "utf8"),
    ) as { dependencies?: object; devDependencies?: object };
    const names = Object.keys({
      ...packageJson.dependencies,
      ...packageJson.devDependencies,
    });
    expect(
      names.filter((name) =>
        /analytics|gtag|segment|posthog|hotjar|mixpanel|sentry|fullstory|plausible|amplitude|clarity|pixel/i.test(
          name,
        ),
      ),
    ).toEqual([]);

    const offenders: string[] = [];
    const hosts = new Set<string>();
    for (const file of sourceFiles(join(process.cwd(), "src"))) {
      const code = readFileSync(file, "utf8");
      if (
        /localStorage|sessionStorage|document\.cookie|googletagmanager|google-analytics|gtag\(/.test(
          code,
        )
      ) {
        offenders.push(file);
      }
      for (const match of code.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) {
        hosts.add(match[1].toLowerCase());
      }
    }
    expect(offenders).toEqual([]);
    // The only outside services the code talks to by a fixed address: Razorpay.
    expect(
      [...hosts].filter((host) => !/^localhost$|razorpay\.com$/.test(host)),
    ).toEqual([]);
  });

  it("mentions the box the Terms describe in the register form and the action (a wording guard: the rule itself is proved by auth.test.ts and the browser test)", () => {
    const form = readFileSync(
      join(process.cwd(), "src/components/auth/register-form.tsx"),
      "utf8",
    );
    expect(form).toContain('href="/terms"');
    expect(form).toContain('href="/privacy"');
    expect(form).toContain('name="acceptTerms"');
    const action = readFileSync(
      join(process.cwd(), "src/lib/auth/actions.ts"),
      "utf8",
    );
    expect(action).toContain('"acceptTerms"');
  });

  it("sets the cookies the privacy page describes: httpOnly, and the device cookie for about 13 months", () => {
    expect(authCookieOptions.httpOnly).toBe(true);
    expect(authCookieOptions.sameSite).toBe("lax");
    expect(deviceCookieOptions.httpOnly).toBe(true);
    expect(deviceCookieOptions.sameSite).toBe("lax");
    const months = DEVICE_COOKIE_MAX_AGE_SECONDS / (60 * 60 * 24 * 30.44);
    expect(months).toBeGreaterThan(12);
    expect(months).toBeLessThan(14);
  });
});

describe("About Us, the Cookie Policy and the Copyright and Intellectual Property Rights Policy (DEC-76)", () => {
  it("About Us states the GPAT pattern with the numbers the product uses", () => {
    const about = textOf(legalPages.about);
    // The numbers written out, so the test fails if the pattern or the sentence changes (the
    // constants are pinned to these numbers in gpat.test.ts).
    expect(about).toContain(
      "180 minutes, 125 questions, 4 marks for a correct answer",
    );
    expect(about).toContain("1 mark off for an incorrect answer");
    expect(about).toContain(`${GPAT.durationMinutes} minutes`);
    expect(about).toContain(`${GPAT.questionCount} questions`);
    expect(about).toMatch(/nothing for a skipped question/);
    // It says who runs the platform only through a placeholder: that is the client's text.
    expect(about).toMatch(/\[Client to provide:/);
  });

  it("About Us says the plans are paid once, through Razorpay", () => {
    const about = textOf(legalPages.about);
    expect(about).toMatch(/pay for once/);
    // The review of a question needs a plan, as the Terms say.
    expect(about).toMatch(
      /review of each question \(this needs an active plan\)/,
    );
    expect(about).toMatch(/Razorpay/);
  });

  it("the Cookie Policy says what the code does: sign-in cookies, a device cookie of about 13 months, not readable by scripts, sent only to this site", () => {
    const cookies = textOf(legalPages.cookies);
    expect(cookies).toMatch(/sign-in cookies/i);
    expect(cookies).toMatch(/about 13 months/);
    expect(cookies).toMatch(/not readable by scripts/);
    expect(cookies).toMatch(/sent only to this site/);
    // Own pages only: the payment screen is Razorpay's and is said to be the exception.
    expect(cookies).toMatch(
      /own pages do not use analytics, advertising or tracking cookies or scripts\. The payment screen is the one exception/,
    );
    expect(cookies).not.toMatch(/The platform does not use analytics/);
    // Students only: administrators are exempt from the one-device rule (DEC-13).
    expect(cookies).toMatch(/For students, a device cookie/);
    expect(cookies).toMatch(/Administrators are not under that rule/);
    // The code the sign-up and reset flows use keeps a short code in a cookie.
    expect(cookies).toMatch(/short code in a cookie/);
    expect(cookies).toMatch(/Razorpay may set its own cookies/);
    // The same facts as the code (the privacy page's test above reads the options).
    expect(authCookieOptions.httpOnly).toBe(true);
    expect(deviceCookieOptions.httpOnly).toBe(true);
    const months = DEVICE_COOKIE_MAX_AGE_SECONDS / (60 * 60 * 24 * 30.44);
    expect(months).toBeGreaterThan(12);
    expect(months).toBeLessThan(14);
  });

  it("the Cookie Policy and the Privacy Policy tell the same story about cookies", () => {
    const cookies = textOf(legalPages.cookies);
    const privacy = textOf(legalPages.privacy);
    for (const fact of [
      "about 13 months",
      "not readable by scripts",
      "Razorpay may set its own cookies",
    ]) {
      expect(cookies, fact).toContain(fact);
      expect(privacy, fact).toContain(fact);
    }
  });

  it("the Copyright page is the Copyright and Intellectual Property Rights Policy, at its old address", () => {
    expect(legalPages.copyright.title).toBe(
      "Copyright & Intellectual Property Rights Policy",
    );
    const copyright = textOf(legalPages.copyright);
    expect(copyright).toMatch(/intellectual property rights/i);
    expect(copyright).toMatch(/Your licence to use the content/);
    expect(copyright).toMatch(/automated tools/);
    // The client's list puts blog posts (item 2) in this policy, in both places they matter.
    expect(copyright).toMatch(/explanations, blog posts, text/);
    expect(copyright).toMatch(/any question, blog post or previous year paper/);
    expect(copyright).toMatch(
      /When you report a question, you allow us to use what you wrote to check and correct it/,
    );
    expect(
      footer.legalLinks.find((link) => link.href === "/copyright")?.label,
    ).toBe("Copyright & Intellectual Property Rights Policy");
  });

  it("the footer lists the eight pages the client asked for, About Us first", () => {
    expect(footer.legalLinks.map((link) => link.label)).toEqual([
      "About Us",
      "Terms & Conditions",
      "Privacy Policy",
      "Cookie Policy",
      "Refund & Cancellation Policy",
      "Disclaimer",
      "Contact Us",
      "Copyright & Intellectual Property Rights Policy",
    ]);
  });
});
