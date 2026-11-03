import { z } from "zod";

export const optionKeys = ["A", "B", "C", "D", "E"] as const;
export type OptionKey = (typeof optionKeys)[number];

export const difficulties = ["easy", "medium", "hard"] as const;
export const statuses = ["draft", "published"] as const;

export const questionFieldNames = [
  "subjectId",
  "chapterId",
  "stem",
  "optionA",
  "optionB",
  "optionC",
  "optionD",
  "optionE",
  "correct",
  "explanation",
  "difficulty",
  "status",
] as const;

// Absent counts as empty, so a form that leaves optional options out still parses.
const optionText = z
  .string()
  .trim()
  .max(500, "Use at most 500 characters.")
  .optional()
  .transform((value) => value ?? "");

// Browsers send a textarea's line breaks as CRLF. Store plain LF so the text is the
// same wherever it came from, and so length limits count a break once.
const multiline = z
  .string()
  .transform((value) => value.replace(/\r\n?/g, "\n"));

// Plain text only (DEC-42): no images, no rich text. Line breaks are kept.
export const questionSchema = z
  .object({
    subjectId: z.uuid("Choose a subject."),
    chapterId: z.uuid("Choose a chapter."),
    stem: multiline.pipe(
      z
        .string()
        .trim()
        .min(1, "Enter the question.")
        .max(2000, "Use at most 2000 characters."),
    ),
    optionA: optionText,
    optionB: optionText,
    optionC: optionText,
    optionD: optionText,
    optionE: optionText,
    correct: z.enum(optionKeys, { error: "Choose the correct option." }),
    explanation: multiline.pipe(
      z
        .string()
        .trim()
        .min(1, "Enter an explanation.")
        .max(5000, "Use at most 5000 characters."),
    ),
    difficulty: z.enum(difficulties, { error: "Choose a difficulty." }),
    status: z.enum(statuses, { error: "Choose draft or published." }),
  })
  .check((ctx) => {
    const data = ctx.value;
    const texts = [
      data.optionA,
      data.optionB,
      data.optionC,
      data.optionD,
      data.optionE,
    ];
    const issue = (index: number, message: string) =>
      ctx.issues.push({
        code: "custom",
        message,
        path: [`option${optionKeys[index]}`],
        input: data,
      });

    // 2 to 5 options: A and B are required, C to E are optional.
    if (texts[0] === "") issue(0, "Enter option A.");
    if (texts[1] === "") issue(1, "Enter option B.");

    // No gaps: option D without option C would give keys A, B, D.
    for (let i = 2; i < texts.length; i++) {
      if (texts[i] !== "" && texts[i - 1] === "") {
        issue(i, `Fill in option ${optionKeys[i - 1]} first.`);
      }
    }

    // The same text twice would make the question unanswerable.
    const seen = new Map<string, number>();
    texts.forEach((text, index) => {
      if (text === "") return;
      // "Four  km" and "four km" are the same option to a student.
      const key = text.replace(/\s+/g, " ").toLowerCase();
      if (seen.has(key)) {
        issue(index, `Same as option ${optionKeys[seen.get(key) ?? 0]}.`);
      } else {
        seen.set(key, index);
      }
    });

    // Exactly one correct option, and it must be one that has text.
    const correctIndex = optionKeys.indexOf(data.correct);
    if (texts[correctIndex] === "") {
      ctx.issues.push({
        code: "custom",
        message: `Option ${data.correct} is empty. Choose an option that has text.`,
        path: ["correct"],
        input: data,
      });
    }
  })
  .transform((data) => ({
    subjectId: data.subjectId,
    chapterId: data.chapterId,
    stem: data.stem,
    options: [
      data.optionA,
      data.optionB,
      data.optionC,
      data.optionD,
      data.optionE,
    ]
      .map((text, index) => ({ key: optionKeys[index], text }))
      .filter((option) => option.text !== ""),
    correct: data.correct,
    explanation: data.explanation,
    difficulty: data.difficulty,
    status: data.status,
  }));
