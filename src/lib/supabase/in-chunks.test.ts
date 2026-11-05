import { describe, expect, it } from "vitest";
import { chunk, inChunks } from "@/lib/supabase/in-chunks";

describe("chunk", () => {
  it("splits into groups of at most the size, keeping the order", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([1, 2, 3, 4], 2)).toEqual([
      [1, 2],
      [3, 4],
    ]);
  });

  it("gives no groups for no items and one group for a few", () => {
    expect(chunk([], 50)).toEqual([]);
    expect(chunk(["a"], 50)).toEqual([["a"]]);
  });

  it("refuses a size below 1 instead of looping forever", () => {
    expect(() => chunk([1], 0)).toThrow();
  });
});

describe("inChunks", () => {
  const ids = Array.from({ length: 120 }, (_, i) => `id-${i}`);

  it("asks for every id once, in groups of 50, and joins the rows", async () => {
    const asked: string[][] = [];
    const rows = await inChunks(ids, async (group) => {
      asked.push(group);
      return { data: group.map((id) => ({ id })), error: null };
    });
    expect(asked.map((g) => g.length)).toEqual([50, 50, 20]);
    expect(rows.map((r) => r.id)).toEqual(ids);
  });

  it("makes no request for no ids", async () => {
    let calls = 0;
    const rows = await inChunks([], async () => {
      calls += 1;
      return { data: [], error: null };
    });
    expect(rows).toEqual([]);
    expect(calls).toBe(0);
  });

  it("fails the whole read when one group fails", async () => {
    await expect(
      inChunks(ids, async (group) =>
        group[0] === "id-50"
          ? { data: null, error: { code: "57014" } }
          : { data: [], error: null },
      ),
    ).rejects.toThrow("57014");
  });
});
