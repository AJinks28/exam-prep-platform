import { describe, expect, it } from "vitest";
import { fetchAll } from "@/lib/supabase/fetch-all";

// A fake table that, like PostgREST, never returns more than 1,000 rows at a time.
function table(count: number) {
  const calls: [number, number][] = [];
  const page = async (from: number, to: number) => {
    calls.push([from, to]);
    const data = Array.from({ length: count }, (_, i) => i).slice(from, to + 1);
    return { data, error: null };
  };
  return { page, calls };
}

describe("fetchAll", () => {
  it("returns a short list in one request", async () => {
    const t = table(10);
    expect(await fetchAll(t.page)).toHaveLength(10);
    expect(t.calls).toEqual([[0, 999]]);
  });

  it("reads past the 1,000-row cap, page by page, without losing or repeating a row", async () => {
    const t = table(2500);
    const rows = await fetchAll(t.page);
    expect(rows).toHaveLength(2500);
    expect(new Set(rows).size).toBe(2500);
    expect(t.calls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it("asks once more when the list is exactly one full page", async () => {
    const t = table(1000);
    expect(await fetchAll(t.page)).toHaveLength(1000);
    expect(t.calls).toHaveLength(2);
  });

  it("returns nothing for an empty table", async () => {
    expect(await fetchAll(table(0).page)).toEqual([]);
  });

  it("throws, with the code and nothing else, when a page fails", async () => {
    await expect(
      fetchAll(async () => ({ data: null, error: { code: "57014" } })),
    ).rejects.toThrow("lookup failed: 57014");
  });
});
