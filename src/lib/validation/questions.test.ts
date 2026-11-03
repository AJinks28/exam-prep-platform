import { describe, expect, it } from "vitest";
import { questionSchema } from "@/lib/validation/questions";

const subjectId = "0fdce553-9add-4088-8a7a-68634290acff";
const chapterId = "5e0df9fa-280b-4840-b4e4-eaa8b766fd4f";

const valid = {
  subjectId,
  chapterId,
  stem: "What is 2 + 2?",
  optionA: "3",
  optionB: "4",
  optionC: "5",
  optionD: "",
  optionE: "",
  correct: "B",
  explanation: "Adding two and two gives four.",
  difficulty: "easy",
  status: "draft",
};

// The field-error messages of a failed parse, keyed by field.
function errorsOf(input: Record<string, unknown>) {
  const result = questionSchema.safeParse(input);
  if (result.success) return null;
  const errors: Record<string, string[]> = {};
  for (const issue of result.error.issues) {
    const key = String(issue.path[0]);
    (errors[key] ??= []).push(issue.message);
  }
  return errors;
}

describe("questionSchema: a valid question", () => {
  it("keeps only the filled options, with their keys", () => {
    const result = questionSchema.parse(valid);
    expect(result.options).toEqual([
      { key: "A", text: "3" },
      { key: "B", text: "4" },
      { key: "C", text: "5" },
    ]);
    expect(result.correct).toBe("B");
  });

  it("accepts two options and five options", () => {
    expect(
      questionSchema.parse({
        ...valid,
        optionC: "",
        correct: "A",
      }).options,
    ).toHaveLength(2);
    expect(
      questionSchema.parse({ ...valid, optionD: "6", optionE: "7" }).options,
    ).toHaveLength(5);
  });

  it("trims text and treats missing optional options as empty", () => {
    const rest: Record<string, unknown> = { ...valid };
    for (const key of ["optionC", "optionD", "optionE"]) delete rest[key];
    const result = questionSchema.parse({ ...rest, optionA: "  3  " });
    expect(result.options).toEqual([
      { key: "A", text: "3" },
      { key: "B", text: "4" },
    ]);
  });

  it("keeps line breaks inside the stem and explanation", () => {
    const result = questionSchema.parse({
      ...valid,
      stem: "Line one\nLine two",
      explanation: "Step 1\n\nStep 2",
    });
    expect(result.stem).toBe("Line one\nLine two");
    expect(result.explanation).toBe("Step 1\n\nStep 2");
  });

  it("stores line breaks as LF whatever the browser sent (CRLF or CR)", () => {
    const result = questionSchema.parse({
      ...valid,
      stem: "One\r\nTwo\rThree",
      explanation: "A\r\nB",
    });
    expect(result.stem).toBe("One\nTwo\nThree");
    expect(result.explanation).toBe("A\nB");
  });

  it("counts a CRLF break once against the length limit", () => {
    const stem = `${"x".repeat(998)}\r\n${"y".repeat(1000)}`; // 1999 characters stored
    expect(questionSchema.safeParse({ ...valid, stem }).success).toBe(true);
  });
});

describe("questionSchema: options", () => {
  it("requires options A and B", () => {
    expect(errorsOf({ ...valid, optionA: "", correct: "B" })).toMatchObject({
      optionA: ["Enter option A."],
    });
    expect(errorsOf({ ...valid, optionB: "  ", correct: "A" })).toMatchObject({
      optionB: ["Enter option B."],
    });
  });

  it("rejects a gap between options", () => {
    expect(
      errorsOf({ ...valid, optionC: "", optionD: "6", correct: "A" }),
    ).toMatchObject({ optionD: ["Fill in option C first."] });
  });

  it("rejects the same text twice, whatever the case or spacing", () => {
    expect(errorsOf({ ...valid, optionC: " 3 " })).toMatchObject({
      optionC: ["Same as option A."],
    });
    expect(
      errorsOf({ ...valid, optionA: "Yes", optionB: "yes" }),
    ).toMatchObject({ optionB: ["Same as option A."] });
  });

  it("treats different spacing inside an option as the same text", () => {
    expect(
      errorsOf({ ...valid, optionA: "Four  km", optionB: "four km" }),
    ).toMatchObject({
      optionB: ["Same as option A."],
    });
  });

  it("rejects an option over 500 characters", () => {
    expect(errorsOf({ ...valid, optionA: "x".repeat(501) })).toHaveProperty(
      "optionA",
    );
  });
});

describe("questionSchema: the correct option", () => {
  it("is required and must be A to E", () => {
    expect(errorsOf({ ...valid, correct: undefined })).toMatchObject({
      correct: ["Choose the correct option."],
    });
    expect(errorsOf({ ...valid, correct: "F" })).toHaveProperty("correct");
    expect(errorsOf({ ...valid, correct: "b" })).toHaveProperty("correct");
  });

  it("must point at an option that has text", () => {
    expect(errorsOf({ ...valid, correct: "D" })).toMatchObject({
      correct: ["Option D is empty. Choose an option that has text."],
    });
  });
});

describe("questionSchema: the other fields", () => {
  it("requires a non-blank stem and explanation (AC-ADM-02)", () => {
    expect(errorsOf({ ...valid, stem: "  " })).toMatchObject({
      stem: ["Enter the question."],
    });
    expect(errorsOf({ ...valid, explanation: " \n " })).toMatchObject({
      explanation: ["Enter an explanation."],
    });
  });

  it("limits the length of the stem and the explanation", () => {
    expect(errorsOf({ ...valid, stem: "x".repeat(2001) })).toHaveProperty(
      "stem",
    );
    expect(
      errorsOf({ ...valid, explanation: "x".repeat(5001) }),
    ).toHaveProperty("explanation");
  });

  it("requires uuids for subject and chapter, and known difficulty and status", () => {
    expect(errorsOf({ ...valid, subjectId: "" })).toMatchObject({
      subjectId: ["Choose a subject."],
    });
    expect(errorsOf({ ...valid, chapterId: "nope" })).toMatchObject({
      chapterId: ["Choose a chapter."],
    });
    expect(errorsOf({ ...valid, difficulty: "extreme" })).toHaveProperty(
      "difficulty",
    );
    expect(errorsOf({ ...valid, status: "archived" })).toHaveProperty("status");
  });

  it("reports every problem at once", () => {
    const errors = errorsOf({
      ...valid,
      stem: "",
      explanation: "",
      optionA: "",
    });
    expect(Object.keys(errors ?? {}).sort()).toEqual(
      ["explanation", "optionA", "stem"].sort(),
    );
  });
});
