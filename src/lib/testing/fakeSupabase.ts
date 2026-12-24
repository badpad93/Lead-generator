/**
 * Minimal chainable fake of the supabase-js query builder for route tests.
 *
 * Every builder method is recorded; awaiting the builder calls the
 * resolver with the table name and the recorded calls, and resolves to
 * whatever `{ data, error, count }` the resolver returns. No network.
 */

export type FakeCall = { method: string; args: unknown[] };
export type FakeResult = { data?: unknown; error?: unknown; count?: number | null };
export type FakeResolver = (table: string, calls: FakeCall[]) => FakeResult;

const METHODS = [
  "select", "insert", "update", "upsert", "delete",
  "eq", "neq", "not", "or", "in", "is", "contains", "overlaps", "ilike",
  "gt", "gte", "lt", "lte", "order", "range", "limit", "single", "maybeSingle",
] as const;

export interface FakeQuery extends PromiseLike<FakeResult> {
  table: string;
  calls: FakeCall[];
  [method: string]: unknown;
}

export function createFakeSupabase(resolver: FakeResolver) {
  const queries: FakeQuery[] = [];

  function from(table: string): FakeQuery {
    const calls: FakeCall[] = [];
    const q = { table, calls } as FakeQuery;
    for (const m of METHODS) {
      q[m] = (...args: unknown[]) => {
        calls.push({ method: m, args });
        return q;
      };
    }
    q.then = ((onFulfilled, onRejected) => {
      let result: FakeResult;
      try {
        result = resolver(table, calls);
      } catch (e) {
        return Promise.reject(e).then(onFulfilled, onRejected);
      }
      return Promise.resolve({ data: null, error: null, count: null, ...result }).then(onFulfilled, onRejected);
    }) as FakeQuery["then"];
    queries.push(q);
    return q;
  }

  return { client: { from }, queries };
}

/** True when a recorded call chain contains `method(args[0] === firstArg)`. */
export function hasCall(calls: FakeCall[], method: string, firstArg?: unknown): boolean {
  return calls.some((c) => c.method === method && (firstArg === undefined || c.args[0] === firstArg));
}
