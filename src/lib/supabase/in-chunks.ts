// A PostgREST filter such as .in("id", ids) puts every id in the URL. A test of 200
// questions makes that about 8,000 characters, close to the request-line limit of
// common gateways (8 KB). Ask for the rows in groups of ids instead.
export function chunk<T>(items: readonly T[], size: number): T[][] {
  if (size < 1) throw new Error("chunk size must be at least 1");
  const groups: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    groups.push(items.slice(i, i + size));
  }
  return groups;
}

// Runs the same query for each group of ids and joins the rows. A failed group
// fails the whole read, as fetchAll does: a result with rows missing is worse
// than an error page.
export async function inChunks<T>(
  ids: readonly string[],
  run: (
    group: string[],
  ) => PromiseLike<{ data: T[] | null; error: { code?: string } | null }>,
  size = 50,
): Promise<T[]> {
  const parts = await Promise.all(
    chunk(ids, size).map(async (group) => {
      const { data, error } = await run(group);
      if (error) throw new Error(`lookup failed: ${error.code}`);
      return data ?? [];
    }),
  );
  return parts.flat();
}
