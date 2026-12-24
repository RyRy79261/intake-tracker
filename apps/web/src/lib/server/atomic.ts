import "server-only";
import { db } from "@intake/db/client";

interface Result {
  rowCount?: number | null;
}
type Client = Pick<typeof db, "insert" | "update" | "delete">;

/**
 * Run several writes as one all-or-nothing unit, in order. Returns how many
 * rows each touched.
 *
 * Production's Neon HTTP driver has no interactive transactions, but its
 * `batch` runs every statement in a single transaction. The node-postgres
 * driver (integration tests) has no `batch`, so fall back to `transaction`.
 */
export async function atomically(writes: (client: Client) => PromiseLike<unknown>[]): Promise<number[]> {
  const batching = db as unknown as { batch?: (queries: unknown[]) => Promise<Result[]> };
  if (typeof batching.batch === "function") {
    const results = await batching.batch(writes(db));
    return results.map((r) => r?.rowCount ?? 0);
  }
  // Drizzle queries are lazy: each runs when awaited, so one at a time here.
  return db.transaction(async (tx) => {
    const counts: number[] = [];
    for (const query of writes(tx as unknown as Client)) counts.push(((await query) as Result)?.rowCount ?? 0);
    return counts;
  });
}
