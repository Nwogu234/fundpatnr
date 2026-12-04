// npm run db:check   -> fails if lib/schema.ts and db/schema.sql differ
// npm run db:migrate -> applies db/schema.sql to DATABASE_URL (optional; the app also does this on first use)
import { readFileSync } from "node:fs";
const sql = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8");
const ts = readFileSync(new URL("../lib/schema.ts", import.meta.url), "utf8");
const cmd = process.argv[2];
if (cmd === "check") {
  if (!ts.includes("`" + sql + "`")) {
    console.error("lib/schema.ts is out of sync with db/schema.sql");
    process.exit(1);
  }
  console.log("Schema files are in sync.");
} else if (cmd === "migrate") {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) {
    console.error("Set DATABASE_URL first.");
    process.exit(1);
  }
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query(sql);
  await client.end();
  console.log("Schema applied.");
}
