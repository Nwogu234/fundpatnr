/**
 * Runs the open-data readers by hand.
 *   npx tsx scripts/ingest.ts                 all readers
 *   npx tsx scripts/ingest.ts eu_funding      one reader
 *   npx tsx scripts/ingest.ts --dry-run       read and print, save nothing
 *   --limit=200                               records per reader (default 500)
 * Needs DATABASE_URL unless --dry-run. Readers whose key is missing are skipped.
 */
import { readFileSync } from "node:fs";
import pg from "pg";
import { runReaders } from "../lib/funding/run-readers";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const limit = Number(args.find((a) => a.startsWith("--limit="))?.split("=")[1] ?? 500);
const only = args.filter((a) => !a.startsWith("--"));

async function main() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!dryRun && !url) throw new Error("Set DATABASE_URL, or use --dry-run.");
  const client = dryRun ? null : new pg.Client({ connectionString: url });
  if (client) {
    await client.connect();
    await client.query(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
  }
  const { failed } = await runReaders(client, { only, limit, log: (m) => console.log(m) });
  await client?.end();
  if (failed) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
