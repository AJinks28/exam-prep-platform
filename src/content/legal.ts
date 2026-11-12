// The text of the six static pages (section 14, DEC-67). It is TEMPLATE TEXT for review by
// the client and their legal adviser, not reviewed legal advice, and every page says so.
// The statements about what the platform does were checked against the code (the list is
// in DEC-67); anything that is a business or legal decision is a placeholder for the
// client, written as "[... to be provided]" or "[client to confirm: ...]". Replace the
// text here; the pages and the footer links need no change.

import { brand } from "@/content/home";

export const placeholder = "[to be provided]";

export const reviewNotice =
  "Template text. This page is a draft for review by the platform owner and their legal adviser. It is not reviewed legal advice and may change before launch.";

export type LegalBlock = {
  heading: string;
  paragraphs?: string[];
  items?: string[];
  // Label and value pairs, shown as a list (the contact page).
  details?: { label: string; value: string }[];
};

export type LegalPageContent = {
  // The footer link text: the page heading and the browser title use it too.
  title: string;
  description: string;
  intro: string;
  blocks: LegalBlock[];
};

const platform = brand.name;

const terms: LegalPageContent = {
  title: "Terms & Conditions",
  description: `The terms for using ${platform}.`,
  intro: `These terms apply when you register for, subscribe to or use ${platform} (the platform). By creating an account you agree to them. [Client to confirm: the legal name of the operator, ${placeholder}.]`,
  blocks: [
    {
      heading: "Your account",
      paragraphs: [
        "To register you give your full name, email address, an Indian mobile number and a password. You must verify your email address before you can log in. Keep your details correct and your password private: your account is for you alone and must not be shared.",
        "Your account can be used on one device at a time. If you log in on a new device, the device you used before is signed out the next time it makes a request.",
        "[Client to confirm: minimum age and any rules for students under 18.]",
      ],
    },
    {
      heading: "Plans and payment",
      paragraphs: [
        "Access to practice questions, mock tests and the per-question review of finished tests needs an active plan. A plan is a one-time payment for a fixed period. It does not renew by itself and nothing is charged again unless you buy again.",
        "The price and length of each plan are shown on the plans page. The amount charged is the plan's price at the moment you start the payment, and it is shown on the payment screen before you pay. Payment is made through Razorpay. Your card, UPI or bank details are entered on Razorpay's own payment screen and are not received or stored by the platform.",
        "A plan starts when the payment is confirmed. If you buy another plan while one is still running, the end date moves later by the length of the new plan; the days left on the running plan are not lost.",
        "When a plan ends you keep your results and your totals, but you cannot practice, start tests or open the per-question review until you buy a plan again. Your bookmarks are kept.",
        "[Client to confirm: whether prices include taxes.]",
      ],
    },
    {
      heading: "Refunds",
      paragraphs: [
        "Refunds are described on the Refund & Cancellation Policy page.",
      ],
    },
    {
      heading: "Using the platform",
      items: [
        "Use the questions, tests and explanations for your own exam preparation only.",
        "Do not copy, resell, publish or share the platform's content, or share your account.",
        "Do not try to get around the timer of a test, the limit of one device, or the access rules of a plan.",
        "Do not interfere with the platform or try to reach another person's data.",
      ],
      paragraphs: [
        "If you think a question is wrong, use the report button on the question.",
      ],
    },
    {
      heading: "Tests and results",
      paragraphs: [
        "A timed test is timed by the platform's server. It is handed in automatically when the time runs out, and what you had saved by then is what is marked.",
      ],
    },
    {
      heading: "Availability and changes",
      paragraphs: [
        "We try to keep the platform available but do not promise that it will always work without interruption. We may change the platform, its content and these terms; the page will show the current version. [Client to confirm: how users are told of changes to the terms.]",
        "We may suspend or close an account that breaks these terms. [Client to confirm: what happens to the remaining plan period in that case.]",
      ],
    },
    {
      heading: "Law and disputes",
      paragraphs: [
        `These terms are governed by the laws of [country and state, ${placeholder}]. Disputes are for the courts of [city, ${placeholder}].`,
        "Questions about these terms can be sent through the Contact Us page.",
      ],
    },
  ],
};

const privacy: LegalPageContent = {
  title: "Privacy Policy",
  description: `What ${platform} collects, why, and who can see it.`,
  intro: `This page explains what personal information ${platform} collects and how it is used. [Client to confirm: the legal name and address of the operator, ${placeholder}.]`,
  blocks: [
    {
      heading: "What we collect",
      items: [
        "Your full name, email address and mobile number, and a referral code if you enter one when you register.",
        "Your password. It is held by our sign-in provider and is not stored in the platform's own tables.",
        "Your practice and test history: the sessions you start, the answers you give, your scores and totals, your bookmarks and the questions you report, with your reason.",
        "Your payment records: the plan, the Razorpay order and payment numbers, the amount, the status and the payment method type (for example UPI or card). We do not keep your card, UPI or bank details, or the email and phone number you give on the payment screen.",
        "Your plan dates.",
        "For the one-device rule: a code that identifies the browser you logged in on (stored in a scrambled form), the browser's user-agent text, and when the browser was last used.",
      ],
    },
    {
      heading: "What we do not collect",
      paragraphs: [
        "The platform does not use analytics, advertising or tracking scripts. Your card, UPI and bank details never reach the platform: they go to Razorpay.",
      ],
    },
    {
      heading: "How we use it",
      paragraphs: [
        "To create and protect your account, give you access according to your plan, show your progress, take and confirm payments, keep one device logged in at a time, send the emails needed to verify your address and reset your password, and look into questions you report or problems you tell us about.",
      ],
    },
    {
      heading: "Cookies",
      paragraphs: [
        "The platform sets only the cookies it needs to keep you logged in: the sign-in cookies, and a cookie that identifies your device for the one-device rule (it lasts about 13 months unless you log out or clear it). They are not readable by scripts on the page and are sent only to this site.",
        "On the plans page the platform loads Razorpay's payment script, and Razorpay may set its own cookies or similar storage for the payment. Their handling is described in Razorpay's own privacy policy.",
      ],
    },
    {
      heading: "Who can see your information",
      paragraphs: [
        "Administrators of the platform can see your name, email address, mobile number, plan and payment records, and the results and answers of tests, in order to run the service and help you.",
        "We use these services to run the platform: Razorpay (payments), a database and sign-in provider (Supabase), [email provider, " +
          placeholder +
          "] and [hosting provider, " +
          placeholder +
          "]. They handle your information on our behalf. [Client to confirm: the countries where data is stored.]",
        "We do not sell your information. [Client to confirm: any other sharing, and what is disclosed if the law requires it.]",
      ],
    },
    {
      heading: "Your choices",
      paragraphs: [
        "You cannot yet change your profile details, or delete your account, yourself in the platform. To correct your details, ask to have your account closed, or ask what we hold about you, use the Contact Us page. [Client to confirm: how long information is kept after an account is closed, and the time to answer such requests.]",
      ],
    },
    {
      heading: "Children",
      paragraphs: ["[Client to confirm: the rules for students under 18.]"],
    },
    {
      heading: "Grievances and changes",
      paragraphs: [
        `[Client to provide: the name and contact of the person who handles privacy complaints, ${placeholder}.]`,
        "We may update this page; the current version is the one shown here.",
      ],
    },
  ],
};

const refundPolicy: LegalPageContent = {
  title: "Refund & Cancellation Policy",
  description: `How refunds and cancellation work on ${platform}.`,
  intro:
    "This page says how refunds and cancellation work. The rules that need a business decision are marked for the platform owner to complete.",
  blocks: [
    {
      heading: "Cancellation",
      paragraphs: [
        "A plan is a one-time payment for a fixed period. Nothing renews by itself, so there is nothing to cancel to stop being charged. Your plan simply ends on its end date.",
      ],
    },
    {
      heading: "Refunds",
      paragraphs: [
        "Refunds are handled by us by hand, case by case, and are returned through the payment provider (Razorpay). They are not automatic, and this page does not promise a processing time.",
        "[Client to confirm: whether refunds are offered, in which cases (for example a payment taken twice, or a payment taken without a plan being started), any time limit for asking, and how long a refund takes to appear.]",
        "A refund does not by itself end access to a plan. [Client to confirm: whether access ends when a refund is made.]",
      ],
    },
    {
      heading: "Paid but no plan",
      paragraphs: [
        "If your payment was taken but your plan did not start, keep the payment number (it is shown on the screen after paying) and write to us through the Contact Us page with it. Do not pay a second time.",
      ],
    },
    {
      heading: "Invoices",
      paragraphs: [
        "The platform does not issue tax invoices at present. [Client to confirm.]",
      ],
    },
  ],
};

const disclaimer: LegalPageContent = {
  title: "Disclaimer",
  description: `The limits of what ${platform} promises.`,
  intro: `${platform} is a practice service. Please read what it does and does not promise.`,
  blocks: [
    {
      heading: "Practice material",
      paragraphs: [
        "The questions, mock tests and explanations are for practice. We work to make them correct, but a question or an explanation can contain a mistake. If you find one, use the report button on the question.",
        "Mock tests may differ from the real exam in length, difficulty and style.",
      ],
    },
    {
      heading: "No guarantee of results",
      paragraphs: [
        "We do not promise any score, rank or pass in any exam. Your result depends on your own preparation.",
      ],
    },
    {
      heading: "Not an official source",
      paragraphs: [
        "The platform is not an official publication of any exam conducting body. [Client to confirm: any affiliation with an exam body or publisher.]",
      ],
    },
    {
      heading: "Availability and links",
      paragraphs: [
        "We try to keep the platform running but do not promise that it will be free of interruption or errors. To the extent the law allows, we are not responsible for loss that comes from relying on the platform. [Client and legal adviser to confirm.]",
      ],
    },
  ],
};

const contact: LegalPageContent = {
  title: "Contact Us",
  description: `How to reach the team behind ${platform}.`,
  intro:
    "Write to us about your account, a payment, a question that looks wrong, or anything on these pages. The contact details below will be filled in by the platform owner.",
  blocks: [
    {
      heading: "Contact details",
      details: [
        { label: "Email", value: `[support email, ${placeholder}]` },
        { label: "Phone", value: `[phone number, ${placeholder}]` },
        { label: "Address", value: `[postal address, ${placeholder}]` },
        { label: "Hours", value: `[support hours, ${placeholder}]` },
      ],
    },
    {
      heading: "What to include",
      items: [
        "The name and email address of your account.",
        "For a payment problem: the payment number shown after you paid.",
        "For a wrong question: what it says and what you think is wrong. You can also use the report button on the question.",
      ],
      paragraphs: [
        "Never send your password. We will not ask for it, or for your card, UPI or bank details.",
      ],
    },
  ],
};

const copyright: LegalPageContent = {
  title: "Copyright",
  description: `Who owns the content of ${platform}.`,
  intro: `The content of ${platform} is protected by copyright.`,
  blocks: [
    {
      heading: "Ownership",
      paragraphs: [
        `The questions, answers, explanations, text, design and software of ${platform} belong to [owner or licensor, ${placeholder}] or are used with permission. [Client to confirm the owner and any licensed content.]`,
        "All rights are reserved.",
      ],
    },
    {
      heading: "What you may and may not do",
      paragraphs: [
        "You may use the content for your own study while you have access. You may not copy, republish, sell, share or build a collection of it without written permission.",
      ],
    },
    {
      heading: "Reporting a copyright concern",
      paragraphs: [
        "If you believe something on the platform infringes your copyright, tell us through the Contact Us page, say what it is and why, and how we can reach you.",
      ],
    },
  ],
};

export const legalPages = {
  terms,
  privacy,
  "refund-policy": refundPolicy,
  disclaimer,
  contact,
  copyright,
};

export type LegalSlug = keyof typeof legalPages;
