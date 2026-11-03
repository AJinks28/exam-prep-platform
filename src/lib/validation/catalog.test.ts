import { describe, expect, it } from "vitest";
import {
  activeSchema,
  chapterSchema,
  directionSchema,
  idSchema,
  subjectSchema,
} from "@/lib/validation/catalog";

describe("subjectSchema", () => {
  it("trims the name and stores an empty description as null", () => {
    expect(
      subjectSchema.parse({ name: "  Physics ", description: "  " }),
    ).toEqual({ name: "Physics", description: null });
  });

  it("keeps a description", () => {
    expect(
      subjectSchema.parse({ name: "Physics", description: " Motion " }),
    ).toEqual({ name: "Physics", description: "Motion" });
  });

  it("rejects an empty name, an over-long name and a name with no letter or digit", () => {
    for (const name of ["", "   ", "x".repeat(101), "!!!", "गणित"]) {
      expect(subjectSchema.safeParse({ name, description: "" }).success).toBe(
        false,
      );
    }
  });

  it("rejects a description over 300 characters", () => {
    expect(
      subjectSchema.safeParse({ name: "Physics", description: "x".repeat(301) })
        .success,
    ).toBe(false);
  });
});

describe("chapterSchema", () => {
  it("accepts any non-blank name, including non-Latin ones", () => {
    expect(chapterSchema.parse({ name: " गति " })).toEqual({ name: "गति" });
  });

  it("rejects a blank name", () => {
    expect(chapterSchema.safeParse({ name: "  " }).success).toBe(false);
  });
});

describe("form helpers", () => {
  it("accepts only uuids as ids", () => {
    expect(
      idSchema.safeParse("0fdce553-9add-4088-8a7a-68634290acff").success,
    ).toBe(true);
    expect(idSchema.safeParse("1; drop table subjects").success).toBe(false);
    expect(idSchema.safeParse(null).success).toBe(false);
  });

  it("accepts only up or down", () => {
    expect(directionSchema.safeParse("up").success).toBe(true);
    expect(directionSchema.safeParse("left").success).toBe(false);
  });

  it("reads active as a boolean from the strings true and false only", () => {
    expect(activeSchema.parse("true")).toBe(true);
    expect(activeSchema.parse("false")).toBe(false);
    expect(activeSchema.safeParse("yes").success).toBe(false);
  });
});
