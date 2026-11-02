import Papa from "papaparse";
import { TEMPLATE_COLUMNS } from "@/lib/import/rows";

// The downloadable template (section 13): the header and two example rows. The
// byte order mark makes Excel open the file as UTF-8, so accents and the rupee sign
// survive. The subjects in the examples are made up: they must be replaced by
// subjects and chapters that exist, or the rows are reported as errors.
const EXAMPLES: Record<(typeof TEMPLATE_COLUMNS)[number], string>[] = [
  {
    subject: "Example subject",
    chapter: "Example chapter",
    question: "What is 2 + 2?",
    option_a: "3",
    option_b: "4",
    option_c: "5",
    option_d: "",
    option_e: "",
    correct_option: "B",
    explanation: "Adding 2 and 2 gives 4.",
    difficulty: "easy",
    status: "published",
  },
  {
    subject: "Example subject",
    chapter: "Example chapter",
    question: "Which of these is a prime number?",
    option_a: "9",
    option_b: "15",
    option_c: "17",
    option_d: "21",
    option_e: "",
    correct_option: "C",
    explanation: "17 has no divisors other than 1 and itself.",
    difficulty: "medium",
    status: "draft",
  },
];

export const TEMPLATE_FILE_NAME = "question-import-template.csv";

export function templateCsv(): string {
  const body = Papa.unparse(
    {
      fields: [...TEMPLATE_COLUMNS],
      data: EXAMPLES.map((example) => TEMPLATE_COLUMNS.map((c) => example[c])),
    },
    { newline: "\r\n" },
  );
  return `\uFEFF${body}\r\n`;
}
