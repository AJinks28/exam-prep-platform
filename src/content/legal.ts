// The text of the eight static pages (section 14, DEC-67, DEC-76, DEC-85).
//
// Six of them (Terms, Privacy, Refund and Cancellation, Disclaimer, Cookie Policy,
// Copyright) are the CLIENT'S OWN DOCUMENTS since 2026-12-15: their text is in
// legal-client.ts, generated from the client's files, and is not ours to reword.
//
// About Us and Contact Us are still TEMPLATE TEXT for review by the client, and say so
// on the page: statements about the platform were checked against the code, and what is
// the client's to decide is a placeholder written as "[... to be provided]" or
// "[client to confirm: ...]".

import { brand } from "@/content/home";
import { clientPolicies } from "@/content/legal-client";
import { GPAT } from "@/lib/tests/gpat";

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
  // Label and value pairs, shown as a list (the contact page).
  details?: { label: string; value: string }[];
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
    "Write to us about your account, a payment, a question that looks wrong, or anything on these pages. The contact details below will be filled in by the platform owner.",
  blocks: [
    {
      heading: "Contact details",
      details: [
        { label: "Email", value: placeholder },
        { label: "Phone", value: placeholder },
        { label: "Address", value: placeholder },
        { label: "Hours", value: placeholder },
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

const about: LegalPageContent = {
  title: "About Us",
  description: `What ${platform} is and who is behind it.`,
  intro: `${platform} is a place to practise multiple-choice questions and take timed mock tests.`,
  blocks: [
    {
      heading: "Who we are",
      paragraphs: [
        "[Client to provide: who runs the platform, a short story of how it began and what it aims to do for students.]",
      ],
    },
    {
      heading: "What the platform offers",
      items: [
        "Practice questions by subject, by chapter or at random, with the correct answer and an explanation.",
        `Timed mock tests that follow the GPAT pattern: ${GPAT.durationMinutes} minutes, ${GPAT.questionCount} questions, ${GPAT.correctMarks} marks for a correct answer, ${Math.abs(GPAT.incorrectMarks)} mark off for an incorrect answer and nothing for a skipped question.`,
        "Your results after every test, a review of each question (this needs an active plan) and a dashboard that shows how you are doing.",
        "Bookmarks for the questions you want to come back to, and a way to report a question that looks wrong.",
        "Plans that you pay for once, for a fixed period, through Razorpay.",
      ],
    },
    {
      heading: "Get in touch",
      paragraphs: [
        "Questions, feedback or a problem with your account or a payment: use the Contact Us page.",
      ],
    },
  ],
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
