import { describe, expect, it } from "vitest";
import {
  reportDecisionSchema,
  reportQuestionSchema,
  reportStatusFilterSchema,
} from "@/lib/validation/reports";

const questionId = "0fdce553-9add-4088-8a7a-68634290acff";

describe("reportQuestionSchema", () => {
  it("trims the reason and keeps its line breaks as LF", () => {
    expect(
      reportQuestionSchema.parse({
        questionId,
        reason: "  Option B\r\nis wrong\rtoo  ",
      }),
    ).toEqual({ questionId, reason: "Option B\nis wrong\ntoo" });
  });

  it("rejects an empty or blank reason with a message the student can act on", () => {
    for (const reason of ["", "   ", "\r\n \n"]) {
      const result = reportQuestionSchema.safeParse({ questionId, reason });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe(
        "Tell us what is wrong with this question.",
      );
    }
  });

  it("accepts exactly 1000 characters and rejects 1001", () => {
    expect(
      reportQuestionSchema.safeParse({ questionId, reason: "x".repeat(1000) })
        .success,
    ).toBe(true);
    expect(
      reportQuestionSchema.safeParse({ questionId, reason: "x".repeat(1001) })
        .success,
    ).toBe(false);
  });

  it("counts a CRLF line break once, as the stored text will", () => {
    // 999 characters and one CRLF in the middle: 1000 once the break is one character.
    const reason = `${"x".repeat(499)}\r\n${"y".repeat(500)}`;
    expect(reportQuestionSchema.safeParse({ questionId, reason }).success).toBe(
      true,
    );
  });

  it("counts an emoji as one character, as the database does", () => {
    // 600 emoji are 1,200 UTF-16 units but 600 characters: valid. The textarea's own
    // maxLength counts units, so it is stricter than this, never looser.
    expect(
      reportQuestionSchema.safeParse({ questionId, reason: "😀".repeat(600) })
        .success,
    ).toBe(true);
    expect(
      reportQuestionSchema.safeParse({ questionId, reason: "😀".repeat(1001) })
        .success,
    ).toBe(false);
  });

  it("does not count the spaces around the reason", () => {
    expect(
      reportQuestionSchema.safeParse({
        questionId,
        reason: `  ${"x".repeat(1000)}  `,
      }).success,
    ).toBe(true);
  });

  it("rejects an id that is not a uuid and a missing reason", () => {
    expect(
      reportQuestionSchema.safeParse({ questionId: "1; drop", reason: "x" })
        .success,
    ).toBe(false);
    expect(reportQuestionSchema.safeParse({ questionId }).success).toBe(false);
  });
});

describe("reportDecisionSchema and the status filter", () => {
  it("accepts resolved or dismissed for a report id, nothing else", () => {
    expect(
      reportDecisionSchema.safeParse({ id: questionId, decision: "resolved" })
        .success,
    ).toBe(true);
    for (const decision of ["open", "closed", "", undefined]) {
      expect(
        reportDecisionSchema.safeParse({ id: questionId, decision }).success,
      ).toBe(false);
    }
  });

  it("filters by the three statuses only", () => {
    for (const status of ["open", "resolved", "dismissed"]) {
      expect(reportStatusFilterSchema.safeParse(status).success).toBe(true);
    }
    expect(reportStatusFilterSchema.safeParse("all").success).toBe(false);
  });
});
