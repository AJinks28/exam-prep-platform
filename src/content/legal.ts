// The text of the eight static pages (section 14, DEC-67, DEC-76). It is TEMPLATE TEXT for review by
// the client and their legal adviser, not reviewed legal advice, and every page says so.
// The statements about what the platform does were checked against the code (the list is
// in DEC-67); anything that is a business or legal decision is a placeholder for the
// client, written as "[... to be provided]" or "[client to confirm: ...]". Replace the
// text here; the pages and the footer links need no change.

import { brand } from "@/content/home";
import { GPAT } from "@/lib/tests/gpat";

export const placeholder = "[to be provided]";

export const reviewNotice =
  "Template text. This page is a draft for review by the client and their legal adviser. It is not reviewed legal advice and may change before launch.";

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
  intro: `These terms apply when you register for, subscribe to or use ${platform} (the platform). By creating an account you accept them: you confirm this by ticking a box on the register page, which links to these terms and to the Privacy Policy. [Client to confirm: the legal name of the operator.]`,
  blocks: [
    {
      heading: "Your account",
      paragraphs: [
        "To register you give your full name, email address, an Indian mobile number, your college name, city and state, and a password. You must verify your email address before you can log in. Keep your details correct and your password private: your account is for you alone and must not be shared.",
        "Your account can be used on one device at a time. If you log in on a new device, the device you used before is signed out the next time it makes a request.",
        "An account whose email address was never verified can be replaced if someone else registers with the same mobile number.",
        "[Client to confirm: minimum age and any rules for students under 18.]",
      ],
    },
    {
      heading: "Plans and payment",
      paragraphs: [
        "Access to practice questions, mock tests and the per-question review of finished tests needs an active plan. A plan is a one-time payment for a fixed period. It does not renew by itself and nothing is charged again unless you buy again.",
        "The price and length of each plan are shown on the plans page. The amount charged is the plan's price at the moment you start the payment, and it is shown on the payment screen before you pay. Payment is made through Razorpay. Your card, UPI or bank details are entered on Razorpay's own payment screen and are not received or stored by the platform.",
        "Some plans can be bought once per student. The same email address counts as the same student however it is written (capitals, dots in a Gmail address, anything after a plus sign). If you pay for such a plan again, no second plan is started: contact us with the payment id to have that payment refunded.",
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
        "If you think a question is wrong, use the Report button in practice or in the review of a finished test.",
      ],
    },
    {
      heading: "Tests and results",
      paragraphs: [
        "A timed test is timed by the platform's server. When the time runs out the test is closed: at once if you have it open, or the next time you open the platform if you had closed the browser. What you had saved by then is what is marked. A test is marked out of 500: +4 for each correct answer, -1 for each incorrect answer and 0 for a skipped question, so the marks can be below zero. A question you answered and then cleared counts as skipped.",
      ],
    },
    {
      heading: "Availability and changes",
      paragraphs: [
        "We try to keep the platform available but do not promise that it will always work without interruption. We may change the platform, its content and these terms; the page will show the current version. [Client to confirm: how users are told of changes to the terms.]",
        "[Client to confirm: when an account may be suspended or closed, and what happens to the remaining plan period.]",
      ],
    },
    {
      heading: "Law and disputes",
      paragraphs: [
        `These terms are governed by the laws of [country and state: to be provided]. Disputes are for the courts of [city: to be provided].`,
        "Questions about these terms can be sent through the Contact Us page.",
      ],
    },
  ],
};

const privacy: LegalPageContent = {
  title: "Privacy Policy",
  description: `What ${platform} collects, why, and who can see it.`,
  intro: `This page explains what personal information ${platform} collects and how it is used. [Client to confirm: the legal name and address of the operator.]`,
  blocks: [
    {
      heading: "What we collect",
      items: [
        "Your full name, email address and mobile number, your college name, city and state, and a referral code if you enter one when you register.",
        "Your password, and a copy of your email address and registration details, are held by our sign-in provider, together with your sign-in sessions. The password is not stored in the platform's own tables.",
        "Your practice and test history: the sessions you start, the answers you give, your scores and totals, your bookmarks and the questions you report, with your reason.",
        "Your payment records: the plan, the Razorpay order and payment numbers, the amount and the status. An order is recorded each time you start a payment, even if you do not finish. We do not keep your card, UPI or bank details, or the email and phone number you give on the payment screen.",
        "A log of Razorpay's notifications about each payment attempt: the order and payment numbers, the amount, the status, the payment method type (for example UPI or card) and, for a failed attempt, an error code.",
        "Your plan dates.",
        "For the one-device rule: a record for each browser you log in on, with a code that identifies the browser (stored in a scrambled form), the browser's user-agent text, and when it was started, last used and ended. Earlier records are kept, marked as ended, when you log in on another device.",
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
        "Administrators of the platform can see your name, email address, mobile number, college name, city and state, the referral code you entered, plan and payment records, and the questions you report, with your name and reason, in order to run the service and help you. They can also download these student details (not passwords or payment details) as a spreadsheet file. Each download is recorded with who made it, when and how many students it held. The admin console shows test results only as combined figures, but the database allows administrators to read individual answers and bookmarks.",
        "We use these services to run the platform: Razorpay (payments), a database and sign-in provider (Supabase), [email provider: to be provided] and [hosting provider: to be provided]. They handle your information on our behalf. [Client to confirm: the countries where data is stored, and the server logs kept by the hosting provider, which can include IP addresses.]",
        "We do not sell your information. [Client to confirm: any other sharing, and what is disclosed if the law requires it.]",
      ],
    },
    {
      heading: "Your choices",
      paragraphs: [
        "You cannot yet change your profile details, or delete your account, yourself in the platform. To correct your details, ask to have your account closed, or ask what we hold about you, use the Contact Us page. Records of your payments are kept even if your account is closed. [Client to confirm: how long information is kept after an account is closed, and the time to answer such requests.]",
      ],
    },
    {
      heading: "Children",
      paragraphs: ["[Client to confirm: the rules for students under 18.]"],
    },
    {
      heading: "Grievances and changes",
      paragraphs: [
        `[Client to provide: the name and contact of the person who handles privacy complaints.]`,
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
        "Refunds are not automatic. If a refund is made, it is made by us by hand and returned through the payment provider (Razorpay). This page does not promise a processing time.",
        "[Client to confirm: whether refunds are offered, in which cases (for example a payment taken twice, or a payment taken without a plan being started), any time limit for asking, and how long a refund takes to appear.]",
        "A refund does not by itself end access to a plan. [Client to confirm: whether access ends when a refund is made.]",
      ],
    },
    {
      heading: "Paid but no plan",
      paragraphs: [
        "If your payment was taken but your plan did not start, keep the payment number and write to us through the Contact Us page with it. The number is shown in the message on the plans page if your plan could not be confirmed, and on Razorpay's own confirmation or receipt. Do not pay a second time.",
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
        "The questions, mock tests and explanations are for practice. We work to make them correct, but a question or an explanation can contain a mistake. If you find one, use the Report button in practice or in the review of a finished test.",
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
      heading: "Availability",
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

const cookies: LegalPageContent = {
  title: "Cookie Policy",
  description: `The cookies ${platform} sets and why.`,
  intro: `This page explains the cookies ${platform} sets in your browser, what each is for and how to remove them.`,
  blocks: [
    {
      heading: "What a cookie is",
      paragraphs: [
        "A cookie is a small piece of text that a website asks your browser to keep and send back. This platform uses them only so that you can log in and stay logged in.",
      ],
    },
    {
      heading: "The cookies this platform sets",
      items: [
        "The sign-in cookies: they keep you logged in while you use the platform.",
        "For students, a device cookie: it identifies your browser for the one-device rule (one login at a time). It lasts about 13 months unless you log out or clear it. Administrators are not under that rule and have no device cookie.",
        "While you register or ask for a password reset, the sign-in library may also keep a short code in a cookie, so that the link in the email you receive is matched to your browser.",
        "These cookies are not readable by scripts on the page and are sent only to this site.",
      ],
    },
    {
      heading: "What the platform does not use",
      paragraphs: [
        "The platform's own pages do not use analytics, advertising or tracking cookies or scripts. The payment screen is the one exception to look at: it is Razorpay's, described below. [Client to confirm: whether a notice or a choice about cookies is needed before launch.]",
      ],
    },
    {
      heading: "The payment screen",
      paragraphs: [
        "On the plans page the platform loads Razorpay's payment script, and Razorpay may set its own cookies or similar storage for the payment. Their handling is described in Razorpay's own privacy policy.",
      ],
    },
    {
      heading: "Removing cookies",
      paragraphs: [
        "You can delete or block cookies in your browser's settings. If you delete the sign-in cookies you are logged out, and a student who deletes the device cookie is logged out too. If you block them you cannot log in.",
      ],
    },
  ],
};

const copyright: LegalPageContent = {
  title: "Copyright & Intellectual Property Rights Policy",
  description: `Who owns the content of ${platform} and what you may do with it.`,
  intro: `The content of ${platform} is protected by copyright and other intellectual property rights.`,
  blocks: [
    {
      heading: "Ownership",
      paragraphs: [
        `The questions, answers, explanations, blog posts, text, design, name, logo and software of ${platform} belong to [owner or licensor: to be provided] or are used with permission. [Client to confirm the owner and any licensed content.]`,
        "All rights are reserved.",
      ],
    },
    {
      heading: "Your licence to use the content",
      paragraphs: [
        "While you have access, you may use the content for your own study. This permission is personal: you may not pass it on to anyone else.",
      ],
    },
    {
      heading: "What you may and may not do",
      paragraphs: [
        "You may not copy, republish, sell, share or build a collection of the content without written permission, and you may not use automated tools to copy it.",
      ],
    },
    {
      heading: "Content from other sources",
      paragraphs: [
        "[Client to confirm: whether any question, blog post or previous year paper comes from a third party, and the permission it is used under.]",
      ],
    },
    {
      heading: "What you send us",
      paragraphs: [
        "When you report a question, you allow us to use what you wrote to check and correct it. [Client to confirm.]",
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
