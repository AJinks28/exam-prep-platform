import { describe, expect, it } from "vitest";
import {
  classifyUniqueViolation,
  moveId,
  orderUpdates,
  slugify,
} from "@/lib/admin/catalog";

describe("slugify", () => {
  it.each([
    ["Mathematics", "mathematics"],
    ["General Knowledge", "general-knowledge"],
    ["  Indian   Geography ", "indian-geography"],
    ["Café & Crème", "cafe-creme"],
    ["C++ / C#", "c-c"],
    ["Class 10 (CBSE)", "class-10-cbse"],
  ])("turns %j into %j", (name, slug) => {
    expect(slugify(name)).toBe(slug);
  });

  it("gives an empty slug when there is nothing usable", () => {
    expect(slugify("!!!")).toBe("");
    expect(slugify("गणित")).toBe("");
  });

  it("caps the length without leaving a trailing dash", () => {
    const slug = slugify(`${"a".repeat(59)} b`);
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith("-")).toBe(false);
  });

  it("keeps more when a longer limit is asked for, and still never ends with a dash", () => {
    const title = `${"word ".repeat(30)}end`;
    expect(slugify(title).length).toBeLessThanOrEqual(60);
    expect(slugify(title, 100).length).toBeGreaterThan(60);
    expect(slugify(title, 100).length).toBeLessThanOrEqual(100);
    expect(slugify(`${"a".repeat(99)} b`, 100).endsWith("-")).toBe(false);
  });
});

describe("moveId", () => {
  const ids = ["a", "b", "c"];

  it("moves an item up and down by one place", () => {
    expect(moveId(ids, "b", "up")).toEqual(["b", "a", "c"]);
    expect(moveId(ids, "b", "down")).toEqual(["a", "c", "b"]);
  });

  it("returns null at either end and for an unknown id", () => {
    expect(moveId(ids, "a", "up")).toBeNull();
    expect(moveId(ids, "c", "down")).toBeNull();
    expect(moveId(ids, "x", "up")).toBeNull();
    expect(moveId([], "a", "down")).toBeNull();
  });

  it("does not change the input", () => {
    moveId(ids, "b", "up");
    expect(ids).toEqual(["a", "b", "c"]);
  });
});

describe("orderUpdates", () => {
  it("writes only the two rows that swapped", () => {
    const current = [
      { id: "a", display_order: 1 },
      { id: "b", display_order: 2 },
      { id: "c", display_order: 3 },
    ];
    expect(orderUpdates(current, ["b", "a", "c"])).toEqual([
      { id: "b", display_order: 1 },
      { id: "a", display_order: 2 },
    ]);
  });

  it("repairs ties and gaps by renumbering from 1", () => {
    const current = [
      { id: "a", display_order: 0 },
      { id: "b", display_order: 0 },
      { id: "c", display_order: 7 },
    ];
    expect(orderUpdates(current, ["b", "a", "c"])).toEqual([
      { id: "b", display_order: 1 },
      { id: "a", display_order: 2 },
      { id: "c", display_order: 3 },
    ]);
  });

  it("returns nothing when the numbers already match", () => {
    expect(
      orderUpdates(
        [
          { id: "a", display_order: 1 },
          { id: "b", display_order: 2 },
        ],
        ["a", "b"],
      ),
    ).toEqual([]);
  });
});

describe("classifyUniqueViolation", () => {
  const dup = (constraint: string) => ({
    code: "23505",
    message: `duplicate key value violates unique constraint "${constraint}"`,
  });

  it("recognises a duplicate name for subjects and chapters", () => {
    expect(classifyUniqueViolation(dup("subjects_name_lower_key"))).toBe(
      "name",
    );
    expect(
      classifyUniqueViolation(dup("chapters_subject_name_lower_key")),
    ).toBe("name");
  });

  it("recognises a duplicate slug", () => {
    expect(classifyUniqueViolation(dup("subjects_slug_key"))).toBe("slug");
  });

  it("treats any other unique violation as other, and other errors as null", () => {
    expect(classifyUniqueViolation(dup("something_else"))).toBe("other");
    expect(
      classifyUniqueViolation({ code: "23503", message: "foreign key" }),
    ).toBeNull();
    expect(classifyUniqueViolation({})).toBeNull();
  });
});
