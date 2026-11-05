import { describe, expect, it } from "vitest";
import { buildReview } from "@/lib/tests/review";

const options = [
  { key: "A", text: "one" },
  { key: "B", text: "two" },
];
const question = (id: string) => ({
  id,
  stem: `Stem ${id}`,
  difficulty: "easy",
  options,
});
const key = (id: string, correct = "A") => ({
  question_id: id,
  correct_option: correct,
  explanation: `Because ${id}`,
});
const row = (
  id: string,
  position: number,
  selected: string | null,
  isCorrect: boolean | null,
  marked = false,
) => ({
  question_id: id,
  position,
  selected_option: selected,
  marked_for_review: marked,
  is_correct: isCorrect,
});

describe("buildReview", () => {
  it("orders by position and gives each question its state, answer and key", () => {
    const { items, unavailable } = buildReview({
      rows: [
        row("q2", 2, "B", false),
        row("q1", 1, "A", true),
        row("q3", 3, null, null),
      ],
      questions: [question("q1"), question("q2"), question("q3")],
      keys: [key("q1"), key("q2"), key("q3")],
      bookmarked: new Set(),
      reported: new Set(),
    });
    expect(unavailable).toBe(0);
    expect(
      items.map((i) => [i.id, i.state, i.selected, i.correctOption]),
    ).toEqual([
      ["q1", "correct", "A", "A"],
      ["q2", "incorrect", "B", "A"],
      ["q3", "unanswered", null, "A"],
    ]);
  });

  it("shows the key and the explanation of a skipped question: the test is over", () => {
    const { items } = buildReview({
      rows: [row("q1", 1, null, null)],
      questions: [question("q1")],
      keys: [key("q1", "B")],
      bookmarked: new Set(),
      reported: new Set(),
    });
    expect(items[0]).toMatchObject({
      state: "unanswered",
      correctOption: "B",
      explanation: "Because q1",
      keyChanged: false,
    });
  });

  it("flags a key corrected after the test was judged, in both directions", () => {
    const { items } = buildReview({
      rows: [
        row("q1", 1, "A", true),
        row("q2", 2, "B", false),
        row("q3", 3, "A", true),
      ],
      // q1: judged right when the key said A, the key now says B.
      // q2: judged wrong, the key now says B.
      // q3: unchanged.
      questions: [question("q1"), question("q2"), question("q3")],
      keys: [key("q1", "B"), key("q2", "B"), key("q3", "A")],
      bookmarked: new Set(),
      reported: new Set(),
    });
    expect(items.map((i) => i.keyChanged)).toEqual([true, true, false]);
  });

  it("copies the question text, difficulty, options and explanation through", () => {
    const { items } = buildReview({
      rows: [row("q1", 1, "A", true)],
      questions: [{ ...question("q1"), difficulty: "hard", stem: "What?" }],
      keys: [{ question_id: "q1", correct_option: "A", explanation: "Since." }],
      bookmarked: new Set(),
      reported: new Set(),
    });
    expect(items[0]).toMatchObject({
      stem: "What?",
      difficulty: "hard",
      options,
      explanation: "Since.",
    });
  });

  it("treats an answer that was never judged as incorrect, not as correct", () => {
    const { items } = buildReview({
      rows: [row("q1", 1, "A", null)],
      questions: [question("q1")],
      keys: [key("q1")],
      bookmarked: new Set(),
      reported: new Set(),
    });
    expect(items[0].state).toBe("incorrect");
  });

  it("carries the review mark, the bookmark and the report", () => {
    const { items } = buildReview({
      rows: [row("q1", 1, "A", true, true), row("q2", 2, "A", true)],
      questions: [question("q1"), question("q2")],
      keys: [key("q1"), key("q2")],
      bookmarked: new Set(["q2"]),
      reported: new Set(["q1"]),
    });
    expect(items.map((i) => [i.marked, i.bookmarked, i.reported])).toEqual([
      [true, false, true],
      [false, true, false],
    ]);
  });

  it("counts a row whose question or key is missing as unavailable", () => {
    const { items, unavailable } = buildReview({
      rows: [
        row("q1", 1, "A", true),
        row("q2", 2, "A", true),
        row("q3", 3, "A", true),
      ],
      questions: [question("q1"), question("q3")],
      keys: [key("q1"), key("q2")],
      bookmarked: new Set(),
      reported: new Set(),
    });
    expect(items.map((i) => i.id)).toEqual(["q1"]);
    expect(unavailable).toBe(2);
  });
});
