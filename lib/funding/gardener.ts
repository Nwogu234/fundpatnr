/**
 * The nightly gardener: works through the queue a little at a time.
 *   discover   run one search, queue the pages it finds
 *   read_page  read a page, have Claude pull out the offers, save them
 *   recheck    re-read a programme or funder whose check is due
 * Plus housekeeping: close programmes past their deadline, queue rechecks,
 * and queue the next slice of discovery searches.
 */
import { createHash } from "node:crypto";
import type { Job, Queryable } from "./db";
import { claimJobs, enqueue, failJob, finishJob, takeProviderCall, upsertSource } from "./db";
import { EXTRACT_MODEL, extractOffers } from "./extract";
import { saveOffer } from "./ingest";
import { readPage } from "./reader";
import { routedSearch } from "./search/router";
import { PREFER_OFFICIAL } from "./search/exa";

/** Claude page reads per day. At about $0.002 each, 400 is under $1 a day. */
const EXTRACT_DAILY_CAP = 400;

/** Countries and regions the discovery searches cover, in rotation. */
const PLACES = ["United Kingdom", "United States", "Nigeria", "Saudi Arabia", "Kenya", "South Africa", "Egypt", "Ghana", "UAE", "India", "Germany", "France", "Canada", "Europe", "Africa", "Middle East", "Latin America", "Southeast Asia", "global"];
const ASKS = [
  { q: "startup grant open applications for founders in", objective: "Find official pages of open grant programmes that early-stage founders can apply to; skip news roundups; pull amount, eligibility country, deadline and how to apply.", official: true },
  { q: "pre-seed angel investors and angel networks investing in startups in", objective: "Find angel networks and angel investors' own pages showing what they invest in; skip listicles; pull cheque size, sectors, countries and how to pitch." },
  { q: "seed stage venture capital fund accepting pitches in", objective: "Find seed and pre-seed VC funds' own sites with an open pitch route; pull cheque size, stage, sectors, countries invested in and the pitch form." },
  { q: "startup accelerator applications open", objective: "Find accelerator programmes' own pages with open applications; pull investment amount, equity taken, deadline, countries and the application link.", official: true },
  { q: "startup pitch competition prize money", objective: "Find pitch competitions and prizes for startups with open entries; pull prize amount, eligibility, deadline and entry link." },
  { q: "government startup loan or development finance for small businesses in", objective: "Find official government or development-bank finance schemes for startups; pull amount, terms, eligibility and how to apply.", official: true },
];

export function discoveryJobs(day: number): { key: string; query: string; objective: string }[] {
  // 6 asks x 19 places = 114 searches; 12 a night covers everything in under 10 days.
  const all = ASKS.flatMap((a) => PLACES.map((p) => ({ a, p })));
  return Array.from({ length: 12 }, (_, i) => all[(day * 12 + i) % all.length]).map(({ a, p }) => ({
    key: `discover:${a.q} ${p}`,
    query: `${a.official ? PREFER_OFFICIAL + " " : ""}${a.q} ${p}`,
    objective: a.objective,
  }));
}

async function runJob(q: Queryable, job: Job, log: (m: string) => void): Promise<void> {
  const p = job.payload as Record<string, string>;
  if (job.kind === "discover") {
    const { hits, provider, errors } = await routedSearch(q, { query: p.query, objective: p.objective });
    if (!provider) throw new Error(errors.join("; ") || "no search provider has allowance left today");
    for (const h of hits) await enqueue(q, "read_page", { url: h.url }, { dedupeKey: `read:${h.url}`, priority: 50 });
    log(`discover via ${provider}: ${hits.length} pages queued for "${p.query.slice(0, 60)}"`);
    return;
  }
  if (job.kind === "read_page" || job.kind === "recheck") {
    const page = await readPage(q, p.url);
    if (!page) { log(`skip ${p.url} (unreadable or disallowed)`); return; }
    const hash = createHash("sha256").update(page.text).digest("hex");
    const prev = await q.query<{ content_hash: string | null }>(`select content_hash from sources where url = $1`, [p.url]);
    const sourceId = await upsertSource(q, { url: p.url, kind: "web", provider: page.via, httpStatus: 200, contentHash: hash });
    if (prev.rows[0]?.content_hash === hash) {
      await q.query(`update programmes set last_verified_at = now(), next_check_due = now() + interval '14 days' where url = $1`, [p.url]);
      log(`unchanged ${p.url}`);
      return;
    }
    if (!(await takeProviderCall(q, "claude_extract", EXTRACT_DAILY_CAP))) throw new Error("daily Claude cap reached");
    const offers = await extractOffers(p.url, page.text);
    if (offers === null) throw new Error("extraction failed");
    for (const o of offers) await saveOffer(q, o, p.url, sourceId, EXTRACT_MODEL);
    log(`read ${p.url} via ${page.via}: ${offers.length} offers`);
    return;
  }
  throw new Error(`unknown job kind ${job.kind}`);
}

/** Housekeeping, then works the queue until the time budget runs out. */
export async function garden(q: Queryable, opts: { worker: string; minutes: number; log: (m: string) => void }) {
  const { log } = opts;
  const closed = await q.query(`update programmes set status = 'closed', updated_at = now() where status in ('open','upcoming') and deadline < current_date and not rolling`);
  log(`closed ${closed.rowCount ?? 0} programmes past their deadline`);

  const due = await q.query<{ url: string }>(
    `select url from programmes where url is not null and next_check_due <= now() and status <> 'closed' order by next_check_due limit 50`);
  for (const r of due.rows) await enqueue(q, "recheck", { url: r.url }, { dedupeKey: `read:${r.url}`, priority: 80 });

  const day = Math.floor(Date.now() / 86_400_000);
  for (const d of discoveryJobs(day)) await enqueue(q, "discover", { query: d.query, objective: d.objective }, { dedupeKey: d.key, priority: 20 });

  const stopAt = Date.now() + opts.minutes * 60_000;
  let done = 0, failed = 0;
  while (Date.now() < stopAt) {
    const jobs = await claimJobs(q, opts.worker, 5);
    if (!jobs.length) break;
    for (const job of jobs) {
      try { await runJob(q, job, log); await finishJob(q, job.id); done++; }
      catch (e) { await failJob(q, job.id, (e as Error).message); failed++; log(`job ${job.id} (${job.kind}) failed: ${(e as Error).message}`); }
    }
  }
  log(`gardener finished: ${done} jobs done, ${failed} failed`);
  return { done, failed };
}
