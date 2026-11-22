// All homepage copy lives here so it is easy to replace (section 14, DEC-20).
// EVERYTHING BELOW IS PLACEHOLDER until the client supplies real text and brand
// details (OQ-11, OQ-12). Subjects and pricing are not here: they come from the
// database.

export const brand = {
  name: "Exam Preparation Platform",
  tagline: "MCQ practice and mock tests for exam preparation.",
};

export const hero = {
  title: "Practice smarter. Walk into the exam ready.",
  subtitle:
    "Subject-wise MCQ practice, timed mock tests and clear explanations for every answer, all in one place.",
  primaryCta: "Start Preparing",
  secondaryCta: "Buy Subscription",
};

export const about = {
  title: "Everything you need to practice",
  description:
    "A focused practice platform for exam students. Pick a subject, work through questions at your own pace, then test yourself under exam conditions.",
  features: [
    {
      title: "Practice your way",
      text: "Choose a subject, a chapter, or a random mix, and filter by difficulty.",
    },
    {
      title: "Timed mock tests",
      text: "Take full tests against the clock with a question navigator and mark-for-review.",
    },
    {
      title: "Instant results",
      text: "See your score right away, with the correct answer and an explanation for every question.",
    },
    {
      title: "Track your progress",
      text: "Follow your accuracy and progress by subject, and bookmark questions to revisit.",
    },
  ],
};

export const prepTips = {
  title: "Preparation tips",
  tips: [
    {
      title: "Practice a little every day",
      text: "Short daily sessions beat last-minute cramming.",
    },
    {
      title: "Learn from every wrong answer",
      text: "Read the explanation, then try a similar question the next day.",
    },
    {
      title: "Test under real conditions",
      text: "Use timed mock tests to build speed and stamina.",
    },
    {
      title: "Revise your weak chapters",
      text: "Use your accuracy by subject to decide what to study next.",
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
      title: "Register",
      text: "Create your account and verify your email address.",
    },
    {
      title: "Subscribe",
      text: "Pick a plan and pay securely with UPI, card or net banking.",
    },
    {
      title: "Practice and test",
      text: "Work through questions, then take timed mock tests.",
    },
    {
      title: "Improve",
      text: "Review your results and focus on the topics that need work.",
    },
  ],
};

export const pricingSection = {
  title: "Pricing",
  description: "Choose the plan that fits your preparation.",
  cta: "Choose plan",
  empty: "Pricing will be announced soon.",
  error: "We could not load the plans right now. Please try again later.",
};

export const testimonials = {
  title: "What students say",
  note: "Sample testimonials. Replace with real student feedback before launch.",
  items: [
    {
      quote:
        "The explanations after each question helped me understand my mistakes.",
      name: "Student name",
      detail: "Exam name",
    },
    {
      quote: "Timed tests made the real exam feel familiar.",
      name: "Student name",
      detail: "Exam name",
    },
    {
      quote: "I could see exactly which chapters needed more practice.",
      name: "Student name",
      detail: "Exam name",
    },
  ],
};

export const faq = {
  title: "Frequently asked questions",
  items: [
    {
      question: "Who is this platform for?",
      answer:
        "Students preparing for exams who want regular MCQ practice and mock tests.",
    },
    {
      question: "How do I get access?",
      answer:
        "Register, verify your email, then choose a subscription plan. Access starts as soon as your payment is confirmed.",
    },
    {
      question: "Which payment methods can I use?",
      answer: "UPI, debit and credit cards, and net banking.",
    },
    {
      question: "Can I log in on more than one device?",
      answer:
        "Your account is active on one device at a time. If you log in on a new device, you are signed out of the previous one.",
    },
    {
      question: "How are the mock tests timed?",
      answer:
        "The timer runs on our server, so refreshing the page does not reset it. The test is submitted automatically when time runs out.",
    },
    {
      question: "What if I find a mistake in a question?",
      answer:
        "Use the report button on any question and our team will review it.",
    },
  ],
};

export const finalCta = {
  title: "Ready to start preparing?",
  text: "Create your account and begin practicing today.",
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

// The latest posts (DEC-78); the section is left out when there are none.
export const blogSection = {
  title: "From the blog",
  description: "Guides and tips for your preparation.",
  cta: "All posts",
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
