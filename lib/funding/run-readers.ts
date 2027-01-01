import type { Queryable } from "./db";
import { takeProviderCall } from "./db";
import { saveRecord } from "./ingest";
import { READERS } from "./readers";
import type { ReaderRecord } from "./readers/types";

/** Records saved side by side. The database is an ocean away from the server, so one at a time takes minutes. */
const SAVE_TOGETHER = 4;

/**
 * Runs each open-data reader once a day (skips readers already run today and
 * readers whose key is missing). With no database, reads and logs only.
 */
export async function runReaders(q: Queryable | null, opts: { only?: string[]; limit: number; log: (m: string) => void }): Promise<{ failed: number }> {
  let failed = 0;
  for (const reader of READERS) {
    if (opts.only?.length && !opts.only.includes(reader.name)) continue;
    if (reader.needsKey && !process.env[reader.needsKey]) { opts.log(`- ${reader.name}: skipped, ${reader.needsKey} not set`); continue; }
    if (q && !(await takeProviderCall(q, `reader:${reader.name}`, 1))) { opts.log(`- ${reader.name}: already ran today`); continue; }
    let n = 0;
    let batch: ReaderRecord[] = [];
    const save = async (to: Queryable) => { const now = batch; batch = []; await Promise.all(now.map((r) => saveRecord(to, r, reader.name))); };
    try {
      for await (const rec of reader.read({ limit: opts.limit, log: (m) => opts.log(`  ${reader.name} ${m}`) })) {
        n++;
        if (!q) { if (n <= 3) opts.log(JSON.stringify(rec, null, 2)); continue; }
        batch.push(rec);
        if (batch.length >= SAVE_TOGETHER) await save(q);
      }
      if (q) await save(q);
      opts.log(`- ${reader.name}: ${n} records ${q ? "saved" : "read (dry run)"}`);
    } catch (e) {
      failed++;
      opts.log(`- ${reader.name}: failed after ${n} records: ${(e as Error).message}`);
    }
  }
  return { failed };
}
