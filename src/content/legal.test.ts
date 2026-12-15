import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEVICE_COOKIE_MAX_AGE_SECONDS,
  deviceCookieOptions,
} from "@/lib/auth/device-token";
import { authCookieOptions } from "@/lib/supabase/cookie-options";
import { footer } from "@/content/home";
import { clientAbout } from "@/content/about-client";
import { clientPolicies } from "@/content/legal-client";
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
    ...(page.introMore ?? []),
    ...page.blocks.flatMap((block) => [
      block.heading,
      ...(block.content ?? []).flatMap((node) =>
        "p" in node
          ? [node.p]
          : "sub" in node
            ? [node.sub]
            : "items" in node
              ? node.items
              : node.rows.flat(),
      ),
      ...(block.paragraphs ?? []),
      ...(block.items ?? []),
      ...(block.details?.flatMap((d) => [d.label, d.value]) ?? []),
    ]),
  ].join("\n");
}

const slugs = Object.keys(legalPages) as LegalSlug[];
// The six policies are the client's own documents since DEC-85; About Us and Contact Us
// are still our template text, and the template rules below are about those two.
const clientSlugs = slugs.filter((slug) => legalPages[slug].clientText);
const templateSlugs = slugs.filter((slug) => !legalPages[slug].clientText);
// The six converted documents; About Us is the client's too, typed out from a PDF.
const policySlugs = clientSlugs.filter(
  (slug) => slug !== "about" && slug !== "contact",
);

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
          (block.content?.length ?? 0) +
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
    for (const slug of templateSlugs) {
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

  it("shows the client's contact details: an email address and their Instagram page, and nothing else (DEC-87)", () => {
    const details = legalPages.contact.blocks.flatMap(
      (block) => block.details ?? [],
    );
    expect(details).toEqual([
      {
        label: "Email",
        value: "founder@pharmquest.in",
        href: "mailto:founder@pharmquest.in",
      },
      {
        label: "Instagram",
        value: "@pharmquest_india",
        // The page's own address, without the tracking part of the link that was sent.
        href: "https://www.instagram.com/pharmquest_india",
      },
    ]);
    expect(legalPages.contact.clientText).toBe(true);
    expect(textOf(legalPages.contact)).not.toContain(placeholder);
    for (const slug of slugs) {
      expect(textOf(legalPages[slug]), slug).not.toMatch(/\[[^\]]*\[/);
    }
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
      // The client's own text and details name the client's site and their Instagram
      // page; they are words and links for the reader, not services the code talks to.
      if (file.endsWith("-client.ts")) continue;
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
  it("the Copyright page keeps its title and its place in the footer", () => {
    expect(legalPages.copyright.title).toBe(
      "Copyright & Intellectual Property Rights Policy",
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

// DEC-85: the six policies are the client's own documents, converted by a script and
// shown as they are. These tests hold the conversion in place; they do not judge what
// the client wrote (DEC-85 lists the statements that do not match the product).
describe("the client's own policy documents (DEC-85)", () => {
  it("are the six policies, About Us (DEC-86) and Contact Us (DEC-87): no page is template text", () => {
    expect([...clientSlugs].sort()).toEqual(
      [
        "about",
        "contact",
        "cookies",
        "copyright",
        "disclaimer",
        "privacy",
        "refund-policy",
        "terms",
      ].sort(),
    );
    expect([...templateSlugs].sort()).toEqual([]);
  });

  it("come from the generated file, section for section, with nothing of ours added", () => {
    for (const slug of policySlugs) {
      const source = clientPolicies[slug as keyof typeof clientPolicies];
      const page = legalPages[slug];
      expect(page.intro, slug).toBe(source.intro);
      expect(page.introMore, slug).toEqual(source.introMore);
      expect(page.blocks, slug).toBe(source.blocks);
      // No template placeholder of ours is left in a client's page.
      expect(textOf(page), slug).not.toMatch(/\[(client|to be provided)/i);
      expect(textOf(page), slug).not.toContain(placeholder);
    }
  });

  it("keep each document's numbered sections in order, with text under every one", () => {
    for (const slug of policySlugs) {
      const headings = legalPages[slug].blocks.map((block) => block.heading);
      expect(
        headings.map((heading) => Number(heading.match(/^(\d+)\./)?.[1])),
        slug,
      ).toEqual(headings.map((_, index) => index + 1));
      for (const block of legalPages[slug].blocks) {
        expect(
          block.content?.length ?? 0,
          `${slug}: ${block.heading}`,
        ).toBeGreaterThan(0);
      }
    }
  });

  it("name the client's own title in each document, and their contact address", () => {
    expect(clientPolicies.terms.documentTitle).toMatch(/^Terms and Conditions/);
    expect(clientPolicies["refund-policy"].documentTitle).toMatch(
      /^Refund and Cancellation Policy/,
    );
    for (const slug of clientSlugs) {
      expect(textOf(legalPages[slug]), slug).toContain("founder@pharmquest.in");
    }
  });

  it("keep the tables of plans as tables: a header row and the client's four rows", () => {
    for (const slug of ["terms", "refund-policy"] as const) {
      const tables = legalPages[slug].blocks.flatMap((block) =>
        (block.content ?? []).flatMap((node) =>
          "rows" in node ? [node.rows] : [],
        ),
      );
      expect(tables, slug).toHaveLength(1);
      expect(tables[0], slug).toHaveLength(5);
      expect(
        tables[0].every((row) => row.length === 2),
        slug,
      ).toBe(true);
    }
  });
});

describe("About Us in the client's words (DEC-86)", () => {
  it("is the client's page: its sections in order, their prices as a table, no notice of ours", () => {
    const about = legalPages.about;
    expect(about.clientText).toBe(true);
    expect(about.blocks).toBe(clientAbout.blocks);
    expect(about.blocks.map((block) => block.heading)).toEqual([
      "GPAT practice that explains every answer",
      "Why PharmQuest",
      "What you get",
      "How we prepare our questions",
      "Start free, upgrade when you're ready",
      "Our mission",
      "Contact us",
      "Important notice",
    ]);
    const text = textOf(about);
    expect(text).toContain("founder@pharmquest.in");
    expect(text).toContain("@pharmquest_india");
    for (const price of ["₹349", "₹549", "₹749"]) expect(text).toContain(price);
    expect(text).not.toMatch(/\[(client|to be provided)/i);
  });
});
