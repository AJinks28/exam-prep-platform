import { describe, expect, it } from "vitest";
import { GPAT, marksFor, maxMarks, MARKING_RULE } from "@/lib/tests/gpat";

describe("the GPAT pattern (DEC-73)", () => {
  it("is 180 minutes, 125 questions, +4, -1 and 0", () => {
    expect(GPAT.durationMinutes).toBe(180);
    expect(GPAT.questionCount).toBe(125);
    expect(GPAT.correctMarks).toBe(4);
    expect(GPAT.incorrectMarks).toBe(-1);
    expect(GPAT.skippedMarks).toBe(0);
  });

  it("scores a full test out of 500", () => {
    expect(maxMarks(GPAT.questionCount)).toBe(500);
    expect(marksFor(125, 0)).toBe(500);
  });

  it("gives +4 for each correct answer and -1 for each incorrect one", () => {
    // Distinct counts, so a swap of the two shows.
    expect(marksFor(100, 20)).toBe(380);
    expect(marksFor(20, 100)).toBe(-20);
    expect(marksFor(1, 0)).toBe(4);
    expect(marksFor(0, 1)).toBe(-1);
  });

  it("leaves a skipped question out of the marks: it is not an input", () => {
    // marksFor takes the right and the wrong counts only, so a skipped question cannot
    // move the marks; its rate is the constant checked above.
    expect(marksFor.length).toBe(2);
    expect(GPAT.skippedMarks).toBe(0);
  });

  it("can be below zero, as in the real examination", () => {
    expect(marksFor(0, 125)).toBe(-125);
    expect(marksFor(10, 60)).toBe(-20);
  });

  it("is zero for a test with nothing answered", () => {
    expect(marksFor(0, 0)).toBe(0);
  });

  it("scales the maximum with the number of questions in an older, shorter test", () => {
    expect(maxMarks(10)).toBe(40);
    expect(maxMarks(0)).toBe(0);
  });

  it("states the rule in words that match the numbers", () => {
    expect(MARKING_RULE).toMatch(/\+4 for each correct/);
    expect(MARKING_RULE).toMatch(/-1 for each incorrect/);
    expect(MARKING_RULE).toMatch(/0 for a skipped/);
  });
});
