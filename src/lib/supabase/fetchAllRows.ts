import type { PostgrestError } from '@supabase/supabase-js';

/**
 * Supabase (PostgREST) returns at most 1000 rows per request by default and
 * silently drops the rest. Matches that cap so a short page means we're done.
 */
export const PAGE_SIZE = 1000;

type PageResult<T> = { data: T[] | null; error: PostgrestError | null };

interface PageableQuery<T> {
  range(from: number, to: number): PromiseLike<PageResult<T>>;
}

/**
 * Fetch every row of a query, one page at a time.
 *
 * `buildQuery` must return a fresh query each call (builders can't be reused)
 * and should include a stable `.order(...)` — usually on the primary key — so
 * pages don't overlap or skip rows.
 *
 * Returns `{ data: null, error }` if any page fails, rather than a partial list
 * that would quietly undercount.
 */
export async function fetchAllRows<T>(
  buildQuery: () => PageableQuery<T>,
): Promise<PageResult<T>> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await buildQuery().range(from, from + PAGE_SIZE - 1);
    if (error) return { data: null, error };
    const page = data ?? [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return { data: rows, error: null };
  }
}
