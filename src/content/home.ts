// All homepage copy lives here so it is easy to replace (section 14, DEC-20). Subjects,
// prices and posts are not here: they come from the database.

export const brand = {
  // The client's name and line, as on their logo and brochure (DEC-86).
  name: "PharmQuest",
  tagline: "GPAT Exam Prep",
  // The footer's line under the name, and its closing statement (the client's design).
  footerLine: "GPAT exam prep",
  independence:
    "An independent platform, not affiliated with NBEMS, PCI or any government examination authority.",
};

// The homepage follows the client's design of 2026-12-17 (docs/RELEASE_2_PLAN.md R2-03);
// the words are theirs, from the design files and their "words to change" note. Every
// statement was checked against the platform (DEC-67): every published question has an
// explanation (41,695 of 41,695 on 2026-12-17); a free student has the free chapters and
// the free papers (DEC-87).
export const hero = {
  title: "Crack GPAT with 38,000+ MCQs and 39 years of PYQs",
  subtitle:
    "Practise by subject, take full mock tests and learn from a clear explanation for every answer.",
  primaryCta: "Start free",
  // "Plans from" takes the cheapest active plan's price from the database.
  freeNote: (lowestPrice: string | null) =>
    lowestPrice
      ? `Free chapters + 5 previous-year papers. Plans from ${lowestPrice}.`
      : "Free chapters + 5 previous-year papers.",
};

// The "Try a question" card beside the headline. Written here, not read from the
// question bank: a visitor reads nothing from the database (section 9). The explanation
// is the draft the owner approved (D6).
export const tryQuestion = {
  label: "Try a question",
  subject: "Pharmacology",
  stem: "Which of these drugs is a selective β1-adrenergic blocker?",
  options: ["Propranolol", "Atenolol", "Nadolol", "Timolol"],
  correctIndex: 1,
  prompt: "Choose an answer to see its explanation.",
  correct: "Correct.",
  incorrect: "Not quite. The answer is B, Atenolol.",
  explanation:
    "Atenolol blocks β1 receptors selectively, mainly in the heart. Propranolol, nadolol and timolol block β1 and β2 alike.",
  again: "Try again",
};

// The slides beside the headline (DEC-86). The first is the client's offer, as the owner
// gave it on 2026-12-16; the rest are the points of the client's own video, in its words.
// The client's statements, not checked by us: DEC-86 lists what the platform does not
// yet do (the ₹1 offer is not something that can be bought, and 34 papers are loaded,
// not 39).
export const heroSlides = [
  {
    eyebrow: "Offer",
    title: "Get 50 questions for ₹1",
    text: "Start your GPAT practice today.",
  },
  {
    eyebrow: "Preparing for GPAT 2027?",
    title: "Stop studying without a strategy!",
    text: "Too many study materials, no consistent practice. PharmQuest brings it together.",
  },
  {
    eyebrow: "Question bank",
    title: "38,000+ MCQs for Practice",
    text: "Plus the last 39 years of previous-year question papers.",
  },
  {
    eyebrow: "Learn from every answer",
    title: "Detailed Explanations",
    text: "Every MCQ and every PYQ explained. Know why, not just what.",
  },
  {
    eyebrow: "The real format",
    title: "GPAT-Pattern Mock Tests",
    text: "Practise the real format: 125 questions in 180 minutes.",
  },
  {
    eyebrow: "Know where you stand",
    title: "Performance Analysis",
    text: "Track scores, accuracy, correct and incorrect answers.",
  },
  {
    eyebrow: "Your way",
    title: "Flexible Practice Modes",
    text: "Subject-wise, topic-wise, mixed and full-length practice.",
  },
  {
    eyebrow: "Plans for 3, 6 and 12 months",
    title: "Quality GPAT preparation at student-friendly prices.",
    text: "Your GPAT journey starts here. Practice. Analyse. Improve.",
  },
] as const;

// The amber band under the headline.
export const stats = [
  { value: "38,000+", label: "practice MCQs" },
  { value: "39 years", label: "of previous papers" },
  { value: "Every answer", label: "explained" },
  { value: "Experts", label: "write and review questions" },
] as const;

export const about = {
  title: "Built only for GPAT",
  description:
    "Pick a subject, solve questions, then test yourself in the real format: 125 questions in 180 minutes.",
  features: [
    {
      // The design says "a chapter or a random mix"; practice needs a subject since
      // DEC-84, and "all chapters" of it is the mix.
      title: "Practise your way",
      text: "Choose a subject or one of its chapters, and filter by difficulty.",
    },
    {
      title: "Real GPAT-style mocks",
      text: "Skip, mark and return to questions, as you would in the exam.",
    },
    {
      title: "Learn from every mistake",
      text: "See your score right away, with the correct answer and why it is right.",
    },
    {
      title: "Know what to revise",
      text: "Track your accuracy by subject and bookmark questions to solve again.",
    },
  ],
};

export const subjectsSection = {
  title: "Subjects",
  description: "Choose a subject and start practicing.",
  empty: "Subjects will appear here soon.",
  error: "We could not load the subjects right now. Please try again later.",
};

export const howItWorks = {
  title: "How it works",
  steps: [
    {
      title: "Create a free account",
      text: "Register and verify your email address.",
    },
    {
      title: "Try it free",
      text: "Solve selected chapters and 5 previous-year papers.",
    },
    {
      title: "Find weak areas",
      text: "Review your results and focus on what needs work.",
    },
    {
      title: "Upgrade when ready",
      text: "Unlock everything with UPI, card or net banking.",
    },
  ],
};

export const pricingSection = {
  title: "Every paid plan unlocks everything",
  description:
    "Just choose how long you need. One-time payment. No auto-renewal.",
  free: {
    name: "Free",
    price: "₹0",
    text: "Selected chapters and 5 previous-year papers",
    cta: "Start free",
  },
  // "Get 3 months": the plan's length, worked out from its days.
  cta: (months: number | null, name: string) =>
    months
      ? `Get ${months} ${months === 1 ? "month" : "months"}`
      : `Get ${name}`,
  perMonth: (rupees: string) => `About ${rupees} a month`,
  saving: (percent: number, times: string, shortestMonths: number) =>
    `${percent}% less than ${times} ${shortestMonths}-month plans.`,
  includesLabel: "Every paid plan includes:",
  includes:
    "all 38,000+ MCQs, 39 years of previous papers, an explanation for every question, full mock tests and performance analysis.",
  empty: "Pricing will be announced soon.",
  error: "We could not load the plans right now. Please try again later.",
};

// The client's people preparing for GPAT (the owner's decision D3, 2026-12-17: shown as
// written; each named person agrees to the words under their name).
export const testimonials = {
  title: "What students say",
  items: [
    {
      quote:
        "The explanation under every question is what I use most. I finally understand why an option is wrong, not just which one is right.",
      name: "Neha Sharma",
      detail: "GPAT aspirant",
    },
    {
      quote:
        "Solving previous-year papers in the real 180-minute format made the exam pattern feel familiar.",
      name: "V Sai Kiran Reddy",
      detail: "GPAT aspirant",
    },
    {
      quote:
        "Subject-wise practice showed me exactly which chapters of pharmacology I kept getting wrong.",
      name: "Anshika Arora",
      detail: "GPAT aspirant",
    },
    {
      quote:
        "Mock tests with negative marking taught me when to skip a question instead of guessing.",
      name: "Pulkit Jain",
      detail: "GPAT aspirant",
    },
    {
      quote:
        "I practise a chapter every evening and bookmark the hard ones to solve again before the exam.",
      name: "Pranavi Patil",
      detail: "GPAT aspirant",
    },
  ],
};

export const faq = {
  title: "Questions students ask",
  contactLead: "Something else? Email",
  items: [
    {
      question: "Who is PharmQuest for?",
      answer: "B.Pharm students and graduates preparing for GPAT.",
    },
    {
      question: "What can I use for free?",
      answer:
        "Selected chapters and 5 previous-year papers. Upgrade when you want everything.",
    },
    {
      question: "Are previous-year questions explained?",
      answer:
        "Yes. Every practice MCQ and every previous-year question has an explanation.",
    },
    {
      question: "Do plans renew automatically?",
      answer:
        "No. You pay once, and access ends when your plan does. Buy another plan only if you want to continue.",
    },
    {
      question: "Can I get a refund?",
      answer:
        "Fees are generally non-refundable once premium access is active. If you were charged twice, or paid but did not get access, email founder@pharmquest.in and we will check it. See the refund policy for full details.",
      link: { label: "refund policy", href: "/refund-policy" },
    },
    {
      question: "How can I pay?",
      answer:
        "UPI, debit and credit cards, and net banking. Access starts once your payment is confirmed.",
    },
    {
      question: "Can I use more than one device?",
      answer:
        "Yes, one at a time. Logging in on a new device signs you out of the previous one.",
    },
    {
      question: "What if I find a mistake in a question?",
      answer:
        "Use the Report button on the question and our team will review it.",
    },
  ],
};

// Three of the client's posts, by slug; a card whose post is not published is left out.
export const guidesSection = {
  title: "Plan your preparation",
  cta: "See all guides",
  items: [
    {
      slug: "complete-gpat-preparation-guide-strategy-syllabus-books-and-timeline",
      title: "Complete GPAT preparation guide",
      text: "Strategy, syllabus, books and timeline.",
    },
    {
      slug: "complete-gpat-syllabus-subject-wise-and-topic-wise-breakdown",
      title: "Complete GPAT syllabus",
      text: "A subject-wise and topic-wise breakdown.",
    },
    {
      slug: "3-month-gpat-study-plan-week-by-week-preparation-schedule",
      title: "3-month GPAT study plan",
      text: "A week-by-week preparation schedule.",
    },
  ],
};

export const finalCta = {
  title: "Solve your first GPAT questions today, free.",
  cta: "Start free",
};

export const footer = {
  legalLinks: [
    { label: "About Us", href: "/about" },
    { label: "Terms & Conditions", href: "/terms" },
    { label: "Privacy Policy", href: "/privacy" },
    { label: "Cookie Policy", href: "/cookies" },
    { label: "Refund & Cancellation Policy", href: "/refund-policy" },
    { label: "Disclaimer", href: "/disclaimer" },
    { label: "Contact Us", href: "/contact" },
    {
      label: "Copyright & Intellectual Property Rights Policy",
      href: "/copyright",
    },
  ],
};

export const blogPage = {
  title: "Blog",
  description: "Guides and tips for your preparation.",
  empty: "No posts yet. Please check back soon.",
};

export const navLinks = [
  { label: "Subjects", href: "/#subjects" },
  { label: "How it works", href: "/#how-it-works" },
  { label: "Pricing", href: "/#pricing" },
  { label: "FAQ", href: "/#faq" },
  { label: "Blog", href: "/blog" },
];
