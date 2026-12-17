// The client's own About Us page (DEC-86), received as a PDF on 2026-12-15 and typed
// out from it: its headings, paragraphs and prices in the document's order, with nothing
// added or reworded. The PDF is a designed page, so unlike the six policies
// (legal-client.ts) this was transcribed by hand, not converted by a script: check it
// against the client's file when either changes.
//
// These are the client's statements, not ours: DEC-86 lists the ones that do not match
// the platform today.

import { clientContact } from "@/content/contact-client";
import type { LegalBlock } from "@/content/legal";

export const clientAbout: { intro: string; blocks: LegalBlock[] } = {
  intro:
    "PharmQuest is an online practice platform for pharmacy students and graduates preparing for GPAT.",
  blocks: [
    {
      heading: "GPAT practice that explains every answer",
      content: [
        {
          items: [
            "38,000+ practice MCQs",
            "39 years of previous question papers",
            "Every question comes with an explanation",
          ],
        },
      ],
    },
    {
      heading: "Why PharmQuest",
      content: [
        {
          p: "Reading the textbook is only half of GPAT preparation. The other half is solving questions, finding out where you went wrong, and fixing it before exam day.",
        },
        {
          p: "PharmQuest brings that practice together in one place. Every question has an explanation, so a wrong answer becomes something you learn from.",
        },
      ],
    },
    {
      heading: "What you get",
      content: [
        { sub: "Practice MCQs" },
        { p: "More than 38,000 questions covering all GPAT subjects." },
        { sub: "Previous question papers" },
        { p: "The last 39 years of papers, with explanations." },
        { sub: "Subject-wise and chapter-wise practice" },
        { p: "Work on one topic at a time." },
        { sub: "Mixed practice and mock exams" },
        { p: "Test yourself across the syllabus." },
        { sub: "Performance analysis" },
        { p: "See where you stand and what to revise." },
      ],
    },
    {
      heading: "How we prepare our questions",
      content: [
        {
          p: "Our practice questions are written by pharmacy industry experts using leading pharmacy reference books, with the level of GPAT in mind. Experts also evaluate the questions before you see them.",
        },
        { sub: "Found a mistake?" },
        {
          p: "Email founder@pharmquest.in with the question and what looks wrong. We'll review it and correct it if needed.",
        },
      ],
    },
    {
      heading: "Start free, upgrade when you're ready",
      content: [
        {
          p: "Try selected chapters and 5 previous-year papers for free. Every premium plan unlocks all features. The only difference is how long you have access.",
        },
        {
          rows: [
            ["Plan", "Price"],
            ["3 months", "₹349"],
            ["6 months", "₹549"],
            ["12 months", "₹749 (about ₹62 a month)"],
          ],
        },
      ],
    },
    {
      heading: "Our mission",
      content: [
        {
          p: "To make good GPAT preparation affordable and accessible for every pharmacy student in India.",
        },
        {
          p: "We will keep improving our questions, and we are committed to protecting your personal information.",
        },
      ],
    },
    {
      heading: "Contact us",
      // The PDF's two lines, as links (the owner's smoke test, 2026-12-17).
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
      heading: "Important notice",
      content: [
        {
          p: "PharmQuest is an independent educational platform. It is not affiliated with, endorsed by, sponsored by or officially associated with the National Board of Examinations in Medical Sciences (NBEMS), the Pharmacy Council of India (PCI) or any government examination authority. PharmQuest does not guarantee admission, qualification, a particular score or any specific examination outcome.",
        },
      ],
    },
  ],
};
