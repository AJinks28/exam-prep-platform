import { describe, expect, it } from "vitest";
import { saveAnswerSchema, submitTestSchema } from "@/lib/validation/attempts";

const id = "0fdce553-9add-4088-8a7a-68634290acff";
const other = "5b1c1f0e-6f5a-4f43-9a3e-0f3f8d1a2b3c";

describe("saveAnswerSchema", () => {
  const valid = {
    attemptId: id,
    questionId: other,
    selected: "B",
    marked: false,
  };

  it("accepts an option, or null to clear the answer", () => {
    expect(saveAnswerSchema.safeParse(valid).success).toBe(true);
    expect(
      saveAnswerSchema.safeParse({ ...valid, selected: null }).success,
    ).toBe(true);
  });

  it("rejects an option that is not A to E, a missing mark and a bad id", () => {
    for (const bad of [
      { ...valid, selected: "F" },
      { ...valid, selected: "" },
      { ...valid, selected: undefined },
      { ...valid, marked: undefined },
      { ...valid, marked: "true" },
      { ...valid, attemptId: "x" },
      { ...valid, questionId: "1; drop table attempts" },
    ]) {
      expect(saveAnswerSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe("submitTestSchema", () => {
  const answer = { questionId: other, selected: "A", marked: true };

  it("accepts the page's answers, including none", () => {
    expect(
      submitTestSchema.safeParse({ attemptId: id, answers: [answer] }).success,
    ).toBe(true);
    expect(
      submitTestSchema.safeParse({ attemptId: id, answers: [] }).success,
    ).toBe(true);
  });

  it("rejects more than 200 answers and a malformed one", () => {
    const many = Array.from({ length: 201 }, () => answer);
    expect(
      submitTestSchema.safeParse({ attemptId: id, answers: many }).success,
    ).toBe(false);
    expect(
      submitTestSchema.safeParse({
        attemptId: id,
        answers: [{ ...answer, selected: "Z" }],
      }).success,
    ).toBe(false);
    expect(submitTestSchema.safeParse({ attemptId: id }).success).toBe(false);
  });
});
