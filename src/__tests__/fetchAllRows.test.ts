import { describe, it, expect } from 'vitest';
import { fetchAllRows, PAGE_SIZE } from '@/lib/supabase/fetchAllRows';
import type { PostgrestError } from '@supabase/supabase-js';

/** Fake query whose range() serves slices of `rows`, like PostgREST with a 1000-row cap. */
function fakeQuery(rows: number[], failAtFrom?: number) {
  const calls: Array<[number, number]> = [];
  const build = () => ({
    range(from: number, to: number) {
      calls.push([from, to]);
      if (from === failAtFrom) {
        return Promise.resolve({ data: null, error: { message: 'boom' } as PostgrestError });
      }
      return Promise.resolve({ data: rows.slice(from, Math.min(to + 1, from + PAGE_SIZE)), error: null });
    },
  });
  return { build, calls };
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

describe('fetchAllRows', () => {
  it('returns a small result in one request', async () => {
    const { build, calls } = fakeQuery(range(42));
    const { data, error } = await fetchAllRows(build);
    expect(error).toBeNull();
    expect(data).toEqual(range(42));
    expect(calls).toEqual([[0, PAGE_SIZE - 1]]);
  });

  it('returns every row past the 1000-row cap', async () => {
    const { build, calls } = fakeQuery(range(2500));
    const { data } = await fetchAllRows(build);
    expect(data).toEqual(range(2500));
    expect(calls).toHaveLength(3);
  });

  it('makes one extra request when the total is an exact multiple of the page size', async () => {
    const { build, calls } = fakeQuery(range(PAGE_SIZE));
    const { data } = await fetchAllRows(build);
    expect(data).toHaveLength(PAGE_SIZE);
    expect(calls).toHaveLength(2);
  });

  it('returns no data rather than a partial list when a page fails', async () => {
    const { build } = fakeQuery(range(2500), PAGE_SIZE);
    const { data, error } = await fetchAllRows(build);
    expect(data).toBeNull();
    expect(error?.message).toBe('boom');
  });

  it('handles an empty result', async () => {
    const { build } = fakeQuery([]);
    const { data } = await fetchAllRows(build);
    expect(data).toEqual([]);
  });
});
