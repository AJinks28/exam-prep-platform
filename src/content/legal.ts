// The text of the eight static pages (section 14, DEC-67, DEC-76, DEC-85).
//
// Six of them (Terms, Privacy, Refund and Cancellation, Disclaimer, Cookie Policy,
// Copyright) are the CLIENT'S OWN DOCUMENTS since 2026-12-15: their text is in
// legal-client.ts, generated from the client's files, and is not ours to reword.
//
// About Us is the client's own page since DEC-86 (about-client.ts).
//
// Contact Us has the client's own details since DEC-87 (contact-client.ts); the rest of
// its text is ours. No page is template text any more: the notice and the placeholder
// below are kept for a page that is added before its text is ready.

import { brand } from "@/content/home";
import { clientAbout } from "@/content/about-client";
import { clientContact } from "@/content/contact-client";
import { clientPolicies } from "@/content/legal-client";

export const placeholder = "[to be provided]";

export const reviewNotice =
  "Template text. This page is a draft for review by the client and their legal adviser. It is not reviewed legal advice and may change before launch.";

// One piece of a block of a client's document, in the document's order: a paragraph,
// a sub-heading, a list or a table (its first row is the header).
export type LegalNode =
  { p: string } | { sub: string } | { items: string[] } | { rows: string[][] };

export type LegalBlock = {
  heading: string;
  paragraphs?: string[];
  items?: string[];
  // A client's document keeps its own order of paragraphs, lists and tables.
  content?: LegalNode[];
  // Label and value pairs, shown as a list (the contact page). With an href the value
  // is a link: a mailto address, or a page on another site.
  details?: { label: string; value: string; href?: string }[];
};

export type LegalPageContent = {
  // The footer link text: the page heading and the browser title use it too.
  title: string;
  description: string;
  intro: string;
  // Further opening paragraphs of a client's document.
  introMore?: string[];
  blocks: LegalBlock[];
  // The client's own text (DEC-85): shown without the template-text notice.
  clientText?: true;
};

const platform = brand.name;

const contact: LegalPageContent = {
  title: "Contact Us",
  description: `How to reach the team behind ${platform}.`,
  intro:
    "Write to us about your account, a payment, a question that looks wrong, or anything on these pages.",
  // The client's own details (DEC-87), so the page carries no template notice.
  clientText: true,
  blocks: [
    {
      heading: "Contact details",
      details: [
        {
          label: "Email",
          value: clientContact.email,
          href: `mailto:${clientContact.email}`,
        },
        {
          label: "Instagram",
          value: clientContact.instagram.handle,
          href: clientContact.instagram.href,
        },
      ],
    },
    {
      heading: "What to include",
      items: [
        "The name and email address of your account.",
        "For a payment problem: the payment number, from the message on the plans page or from Razorpay's confirmation or receipt.",
        "For a wrong question: what it says and what you think is wrong. You can also use the Report button in practice or in the review of a finished test.",
      ],
      paragraphs: [
        "Never send your password. We will not ask for it, or for your card, UPI or bank details.",
      ],
    },
  ],
};

// About Us in the client's words (DEC-86).
const about: LegalPageContent = {
  title: "About Us",
  description: `What ${platform} is and who it is for.`,
  intro: clientAbout.intro,
  blocks: clientAbout.blocks,
  clientText: true,
};

// The six policies in the client's words. The titles are the footer's link texts, as
// before; the client's documents call two of them "... and ...".
const policy = (
  slug: keyof typeof clientPolicies,
  title: string,
  description: string,
): LegalPageContent => ({
  title,
  description,
  intro: clientPolicies[slug].intro,
  introMore: clientPolicies[slug].introMore,
  blocks: clientPolicies[slug].blocks,
  clientText: true,
});

const terms = policy(
  "terms",
  "Terms & Conditions",
  `The terms for using ${platform}.`,
);
const privacy = policy(
  "privacy",
  "Privacy Policy",
  `How ${platform} collects and uses personal information.`,
);
const refundPolicy = policy(
  "refund-policy",
  "Refund & Cancellation Policy",
  `Refunds and cancellations of ${platform} subscriptions.`,
);
const disclaimer = policy(
  "disclaimer",
  "Disclaimer",
  `What ${platform} is and is not responsible for.`,
);
const cookies = policy(
  "cookies",
  "Cookie Policy",
  `How ${platform} uses cookies.`,
);
const copyright = policy(
  "copyright",
  "Copyright & Intellectual Property Rights Policy",
  `Who owns the content of ${platform} and how it may be used.`,
);

export const legalPages = {
  about,
  terms,
  privacy,
  cookies,
  "refund-policy": refundPolicy,
  disclaimer,
  contact,
  copyright,
};

export type LegalSlug = keyof typeof legalPages;
