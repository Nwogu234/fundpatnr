/**
 * Runs the open-data readers and saves what they find.
 *   npx tsx scripts/ingest.ts                 all readers
 *   npx tsx scripts/ingest.ts eu_funding      one reader
 *   npx tsx scripts/ingest.ts --dry-run       read and print, save nothing
 *   --limit=200                               records per reader (default 500)
 * Needs DATABASE_URL unless --dry-run. Readers whose key is missing are skipped.
 */
import pg from "pg";
import { readFileSync } from "node:fs";
import { takeProviderCall } from "../lib/funding/db";
import { saveRecord } from "../lib/funding/ingest";
import { READERS } from "../lib/funding/readers";

const SCHEMA_SQL = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const limit = Number(args.find((a) => a.startsWith("--limit="))?.split("=")[1] ?? 500);
const only = args.filter((a) => !a.startsWith("--"));

async function main() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!dryRun && !url) throw new Error("Set DATABASE_URL, or use --dry-run.");
  const client = dryRun ? null : new pg.Client({ connectionString: url });
  if (client) { await client.connect(); await client.query(SCHEMA_SQL); }
  let failed = 0;
  for (const reader of READERS) {
    if (only.length && !only.includes(reader.name)) continue;
    if (reader.needsKey && !process.env[reader.needsKey]) { console.log(`- ${reader.name}: skipped, ${reader.needsKey} not set`); continue; }
    if (client && !(await takeProviderCall(client, `reader:${reader.name}`, 1))) { console.log(`- ${reader.name}: already ran today`); continue; }
    const log = (m: string) => console.log(`  ${reader.name} ${m}`);
    let n = 0;
    try {
      for await (const rec of reader.read({ limit, log })) {
        n++;
        if (client) await saveRecord(client, rec, reader.name);
        else if (n <= 3) console.log(JSON.stringify(rec, null, 2));
      }
      console.log(`- ${reader.name}: ${n} records ${dryRun ? "read (dry run)" : "saved"}`);
    } catch (e) {
      failed++;
      console.error(`- ${reader.name}: failed after ${n} records: ${(e as Error).message}`);
    }
  }
  await client?.end();
  if (failed) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
