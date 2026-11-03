// PostgREST returns at most 1,000 rows per request and does not say that it stopped
// (the default cap, set by the project). A list that could grow past that must be
// read in pages, or the rows after the 1,000th silently vanish: chapters "unknown"
// to an import, subjects missing from a form. `page` builds the query for one range.
const PAGE_SIZE = 1000;

export async function fetchAll<T>(
  page: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { code?: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`lookup failed: ${error.code}`);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}
