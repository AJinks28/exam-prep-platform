import { describe, expect, it } from "vitest";
import { testScopeSchema, testSchema } from "@/lib/validation/tests";

const subjectId = "0fdce553-9add-4088-8a7a-68634290acff";
const chapterId = "5b1c1f0e-6f5a-4f43-9a3e-0f3f8d1a2b3c";

const valid = {
  title: "Mechanics 1",
  description: "",
  testType: "chapter",
  subjectId,
  chapterId,
  difficulty: "",
  status: "draft",
};

function fieldsWithErrors(input: Record<string, unknown>): string[] {
  const result = testSchema.safeParse(input);
  if (result.success) return [];
  return result.error.issues.map((issue) => String(issue.path[0]));
}

describe("testSchema", () => {
  it("parses a chapter test and turns empty fields into null", () => {
    expect(testSchema.parse(valid)).toEqual({
      title: "Mechanics 1",
      description: null,
      testType: "chapter",
      subjectId,
      chapterId,
      durationMinutes: 180,
      questionCount: 125,
      difficulty: null,
      isPublished: false,
    });
  });

  it("trims the title, keeps a description and a difficulty, and reads published", () => {
    const parsed = testSchema.parse({
      ...valid,
      title: "  Mechanics 1 ",
      description: " Motion\r\nand force ",
      difficulty: "hard",
      status: "published",
    });
    expect(parsed.title).toBe("Mechanics 1");
    expect(parsed.description).toBe("Motion\nand force");
    expect(parsed.difficulty).toBe("hard");
    expect(parsed.isPublished).toBe(true);
  });

  it("rejects a blank or over-long title and an over-long description", () => {
    expect(fieldsWithErrors({ ...valid, title: "   " })).toEqual(["title"]);
    expect(fieldsWithErrors({ ...valid, title: "x".repeat(121) })).toEqual([
      "title",
    ]);
    expect(
      fieldsWithErrors({ ...valid, description: "x".repeat(501) }),
    ).toEqual(["description"]);
  });

  describe("scope follows the test type", () => {
    it("a chapter test needs a subject and a chapter", () => {
      expect(fieldsWithErrors({ ...valid, subjectId: "" })).toEqual([
        "subjectId",
      ]);
      expect(fieldsWithErrors({ ...valid, chapterId: "" })).toEqual([
        "chapterId",
      ]);
    });

    it("a subject test needs a subject and drops a stale chapter", () => {
      const input = { ...valid, testType: "subject" };
      expect(fieldsWithErrors({ ...input, subjectId: "" })).toEqual([
        "subjectId",
      ]);
      expect(testSchema.parse(input)).toMatchObject({
        subjectId,
        chapterId: null,
      });
    });

    it("a mock test may have a subject or none, and never a chapter", () => {
      const mock = { ...valid, testType: "mock" };
      expect(testSchema.parse(mock)).toMatchObject({
        subjectId,
        chapterId: null,
      });
      expect(
        testSchema.parse({ ...mock, subjectId: "", chapterId: "" }),
      ).toMatchObject({ subjectId: null, chapterId: null });
    });

    it("rejects an unknown type and an id that is not a uuid", () => {
      expect(fieldsWithErrors({ ...valid, testType: "quiz" })).toEqual([
        "testType",
      ]);
      expect(fieldsWithErrors({ ...valid, subjectId: "1; drop" })).toEqual([
        "subjectId",
      ]);
    });
  });

  describe("the GPAT pattern is fixed (DEC-73)", () => {
    it("is 180 minutes and 125 questions, with no field to give them", () => {
      const parsed = testSchema.parse(valid);
      expect(parsed.durationMinutes).toBe(180);
      expect(parsed.questionCount).toBe(125);
    });

    it("ignores whatever a form posts for them, even a valid-looking number", () => {
      for (const [durationMinutes, questionCount] of [
        ["15", "5"],
        ["300", "200"],
        ["1", "1"],
        ["abc", ""],
        ["-5", "1e2"],
        ["9".repeat(400), "0"],
      ]) {
        const parsed = testSchema.parse({
          ...valid,
          durationMinutes,
          questionCount,
        });
        expect(parsed.durationMinutes, durationMinutes).toBe(180);
        expect(parsed.questionCount, questionCount).toBe(125);
      }
    });

    it("does not report the two as missing", () => {
      expect(fieldsWithErrors(valid)).toEqual([]);
    });
  });

  it("rejects an unknown difficulty and an unknown status", () => {
    expect(fieldsWithErrors({ ...valid, difficulty: "extreme" })).toEqual([
      "difficulty",
    ]);
    expect(fieldsWithErrors({ ...valid, status: "archived" })).toEqual([
      "status",
    ]);
  });
});

describe("testScopeSchema", () => {
  it("turns empty fields into null", () => {
    expect(
      testScopeSchema.parse({
        testType: "mock",
        subjectId: "",
        chapterId: "",
        difficulty: "",
      }),
    ).toEqual({
      testType: "mock",
      subjectId: null,
      chapterId: null,
      difficulty: null,
    });
  });

  it("treats null as not chosen (the live count sends null)", () => {
    expect(
      testScopeSchema.parse({
        testType: "mock",
        subjectId: null,
        chapterId: null,
        difficulty: null,
      }),
    ).toEqual({
      testType: "mock",
      subjectId: null,
      chapterId: null,
      difficulty: null,
    });
  });

  it("rejects an unknown type and an id that is not a uuid", () => {
    expect(testScopeSchema.safeParse({ testType: "quiz" }).success).toBe(false);
    expect(
      testScopeSchema.safeParse({ testType: "subject", subjectId: "x" })
        .success,
    ).toBe(false);
  });
});
