import { describe, expect, it } from "vitest";
import {
  escapeLike,
  listHref,
  pageRange,
  parseListParams,
  totalPages,
} from "@/lib/admin/question-list";

const id = "0fdce553-9add-4088-8a7a-68634290acff";

describe("parseListParams", () => {
  it("reads valid filters", () => {
    expect(
      parseListParams({
        subject: id,
        chapter: id,
        difficulty: "hard",
        status: "published",
        q: "  force ",
        page: "3",
      }),
    ).toEqual({
      subject: id,
      chapter: id,
      difficulty: "hard",
      status: "published",
      q: "force",
      page: 3,
    });
  });

  it("returns defaults for an empty address", () => {
    expect(parseListParams({})).toEqual({
      subject: undefined,
      chapter: undefined,
      difficulty: undefined,
      status: undefined,
      q: undefined,
      page: 1,
    });
  });

  it("ignores invalid values instead of failing", () => {
    const parsed = parseListParams({
      subject: "not-a-uuid",
      difficulty: "extreme",
      status: "archived",
      q: "   ",
    });
    expect(parsed.subject).toBeUndefined();
    expect(parsed.difficulty).toBeUndefined();
    expect(parsed.status).toBeUndefined();
    expect(parsed.q).toBeUndefined();
  });

  it.each(["0", "-2", "1.5", "abc", "", "1e9999", "99999999999999999999"])(
    "falls back to page 1 for page=%j",
    (page) => {
      expect(parseListParams({ page }).page).toBe(1);
    },
  );

  it("takes the first value when a parameter is repeated", () => {
    expect(parseListParams({ status: ["draft", "published"] }).status).toBe(
      "draft",
    );
  });

  it("caps the search text at 100 characters", () => {
    expect(parseListParams({ q: "x".repeat(300) }).q).toHaveLength(100);
  });
});

describe("escapeLike", () => {
  it("escapes the wildcard characters and the escape character", () => {
    expect(escapeLike("50%")).toBe("50\\%");
    expect(escapeLike("a_b")).toBe("a\\_b");
    expect(escapeLike("back\\slash")).toBe("back\\\\slash");
  });

  it("leaves ordinary text alone", () => {
    expect(escapeLike("What is force?")).toBe("What is force?");
  });
});

describe("pageRange and totalPages", () => {
  it("gives inclusive zero-based ranges", () => {
    expect(pageRange(1)).toEqual({ from: 0, to: 24 });
    expect(pageRange(2)).toEqual({ from: 25, to: 49 });
    expect(pageRange(3, 10)).toEqual({ from: 20, to: 29 });
  });

  it("counts pages, with at least one", () => {
    expect(totalPages(0)).toBe(1);
    expect(totalPages(25)).toBe(1);
    expect(totalPages(26)).toBe(2);
    expect(totalPages(100)).toBe(4);
  });
});

describe("listHref", () => {
  it("leaves defaults out", () => {
    expect(listHref({})).toBe("/admin/questions");
    expect(listHref({ page: 1 })).toBe("/admin/questions");
  });

  it("keeps the filters and encodes the search text", () => {
    expect(listHref({ status: "draft", q: "a&b c", page: 2 })).toBe(
      "/admin/questions?status=draft&q=a%26b+c&page=2",
    );
  });

  it("round-trips through parseListParams", () => {
    const params = {
      subject: id,
      difficulty: "easy" as const,
      q: "50% off",
      page: 4,
    };
    const url = new URL(listHref(params), "http://x");
    const raw = Object.fromEntries(url.searchParams);
    expect(parseListParams(raw)).toMatchObject(params);
  });
});
