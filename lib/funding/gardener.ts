/**
 * The nightly gardener: works through the queue a little at a time.
 *   discover   run one search, queue the pages it finds
 *   read_list  read a list of open grants, queue the ones not seen before
 *   read_page  read a page, have Claude pull out the offers, save them
 *   recheck    re-read a programme or funder whose check is due
 *   founder_discover  one search left over from a founder's own deep search
 *   social_lead  check a find from the social media radar on the funder's own site
 *   enrich_funder  find and read a thin funder's own site (thesis, stages, cheque, geography)
 * Plus housekeeping: close programmes past their deadline, queue rechecks,
 * and queue the next slice of discovery searches.
 */
import { spending } from "../claude-usage";
import type { Job, Queryable } from "./db";
import { claimJobs, enqueue, failJob, finishJob, postponeJob, releaseJob } from "./db";
import { backfillAmounts, refreshFx } from "./fx";
import { enrichFunder } from "./enrich";
import { ExtractionError } from "./extract";
import { backgroundCap, EXTRACT_DAILY_CAP, harvestPage, isToppingUp, READS_USED_UP, readsUsedUp, startToppingUp } from "./harvest";
import { FUNDING_LISTS, readList } from "./lists";
import { cachedSearch, pickPages } from "./live-scout";
import { takeLeftoverHunts } from "./more-like";
import { checkAlerts } from "./alerts";
import { emailAlarm } from "./health";
import { sendRequests } from "./radar-requests";
import { OutOfAllowance, RADAR_JOB, runRadarJob } from "./radar";
import { PREFER_OFFICIAL } from "./search/exa";

/** Countries and regions the discovery searches cover, in rotation. */
const PLACES = ["United Kingdom", "United States", "Nigeria", "Saudi Arabia", "Kenya", "South Africa", "Egypt", "Ghana", "UAE", "India", "Germany", "France", "Canada", "Europe", "Africa", "Middle East",
  "Chile", "Brazil", "Mexico", "Colombia", "Argentina", "Latin America", "Singapore", "Indonesia", "Pakistan", "Australia", "Southeast Asia", "global"];
/** What to look for in each place. Grants and other money that takes no equity come first and make up most of it. */
const ASKS = [
  { q: "small business and startup grant open applications in", objective: "Find official pages of open grant programmes that founders and small businesses can apply to; skip news roundups; pull amount, eligibility country, deadline and how to apply.", official: true },
  { q: "innovation agency funding call open to small companies in", objective: "Find an innovation agency's or ministry's own page for a call that a small company can apply to alone; skip calls for universities or large consortia; pull amount, who can apply, deadline and the application link.", official: true },
  { q: "foundation or corporate grant for small businesses and startups, open call,", objective: "Find foundations' and companies' own pages offering grants or equity-free money to small businesses and startups; skip roundups and closed calls; pull amount, who can apply, what the funder cares about, past winners and deadline.", official: true },
  { q: "grants for women, young or underrepresented founders in", objective: "Find official pages of grants and awards reserved for women, young, migrant, disabled or minority founders; pull amount, who can apply, deadline and application link.", official: true },
  { q: "city or regional grant for new and small businesses in", objective: "Find city, state or regional government pages with grants or vouchers for new businesses; pull amount, area covered, who can apply and how.", official: true },
  { q: "equity-free startup programme for international founders who relocate, with visa, in", objective: "Find official government-backed accelerators and startup programmes that give foreign founders equity-free money and a visa or residence permit to move there; pull amount, equity taken, country to move to, visa, how often it opens, deadline and the application link.", official: true },
  { q: "small business awards and pitch competition prize money", objective: "Find pitch competitions and prizes for small businesses and startups with open entries; pull prize amount, eligibility, deadline and entry link." },
  { q: "startup accelerator applications open", objective: "Find accelerator programmes' own pages with open applications; pull investment amount, equity taken, deadline, countries and the application link.", official: true },
  { q: "government startup loan or development finance for small businesses in", objective: "Find official government or development-bank finance schemes for startups; pull amount, terms, eligibility and how to apply.", official: true },
  { q: "pre-seed angel investors and angel networks investing in startups in", objective: "Find angel networks and angel investors' own pages showing what they invest in; skip listicles; pull cheque size, sectors, countries and how to pitch." },
  { q: "seed stage venture capital fund accepting pitches in", objective: "Find seed and pre-seed VC funds' own sites with an open pitch route; pull cheque size, stage, sectors, countries invested in and the pitch form." },
];

/**
 * Official pages of well-known programmes that fund founders from abroad who move there, read
 * first so founders open to moving see them straight away. The gardener re-reads them as usual.
 */
const RELOCATION_SEEDS = [
  "https://startupchile.org/en/apply/build/",
  "https://startupchile.org/en/apply/ignite/",
  "https://startupchile.org/en/apply/growth/",
  "https://k-startupgc.com/project/challenge/",
  "https://k-startupgc.com/project/criteria/",
];

/** Discovery pauses while this many pages are already waiting to be read, so reading keeps up. */
const MAX_WAITING_PAGES = 150;

/**
 * Kinds of business searched for by name, so the database isn't only technology. A general grant
 * search ranks startup money first; naming the trade is what finds its own funders.
 */
const INDUSTRIES = ["food and drink producers", "restaurants, cafes and street food", "sports clubs and sports businesses", "farming and rural businesses", "fashion and clothing makers", "hair, beauty and wellness businesses",
  "music, film and creative businesses", "crafts and makers", "tourism and hospitality businesses", "independent shops", "construction and skilled trades", "small manufacturers", "childcare and education businesses", "health and social care businesses", "social enterprises"];

/** Searches run once for every niche a founder has searched in, so the next founder in that niche finds it all saved. */
const NICHE_ASKS = [
  { q: (t: string) => `${t} startup raises pre-seed or seed round led by`, objective: (t: string) => `Find news of ${t} startups raising pre-seed or seed money that names the investors.` },
  { q: (t: string) => `angel investors and venture funds investing in ${t} startups`, objective: (t: string) => `Find angels' and funds' own pages showing they invest in ${t}; pull cheque size, stage, countries and how to pitch.` },
  { q: (t: string) => `${PREFER_OFFICIAL} grants and competitions for ${t} businesses`, objective: (t: string) => `Find official grant, prize and challenge pages open to ${t} businesses, new or small; pull amount, eligibility, deadline and link.` },
];

/**
 * Once the big first read is done the database only needs topping up, and with money that lasts:
 * funding that is always open or comes back every year. Rounds that close soon are left to a
 * founder's own search, which looks for them when somebody needs them. 6 searches a day.
 */
export function topUpJobs(day: number): { key: string; query: string; objective: string }[] {
  const lasting = (o: string) => `${o} Prefer funding that is always open or runs every year; skip one-off calls that close soon.`;
  const all = PLACES.flatMap((p) => [
    ...ASKS.filter((a) => a.official).map((a) => ({ q: `${a.q} ${p}`, objective: lasting(a.objective) })),
    ...INDUSTRIES.map((n) => ({ q: `grants and funding for ${n} in ${p}`, objective: lasting(`Find official pages of grants, prizes and other funding that ${n} can apply to; pull amount, who can apply, how often it runs, deadline and how to apply.`) })),
  ]);
  // A step that shares no factor with the list length visits every search before repeating one, and mixes kinds and places.
  return Array.from({ length: 6 }, (_, i) => all[((day * 6 + i) * 101) % all.length]).map(({ q, objective }) => ({
    key: `discover:${day}:${q}`, query: `${PREFER_OFFICIAL} ${q} every year or always open`, objective,
  }));
}

export function discoveryJobs(day: number): { key: string; query: string; objective: string }[] {
  // Place by place, so every day has a mix of asks instead of days of one kind. 24 searches a day:
  // 14 general ones (11 asks x 28 places, about 22 days) and 10 for named kinds of business
  // (15 kinds x 28 places, about 42 days).
  const general = PLACES.flatMap((p) => ASKS.map((a) => ({ q: `${a.q} ${p}`, objective: a.objective, official: !!a.official })));
  const byIndustry = PLACES.flatMap((p) => INDUSTRIES.map((n) => ({
    q: `grants, awards and funding for ${n} in ${p}`,
    objective: `Find official pages of grants, prizes and other funding that ${n} can apply to; skip news, roundups and closed calls; pull amount, who can apply, what the funder cares about, deadline and how to apply.`,
    official: true,
  })));
  const slice = <T,>(all: T[], n: number) => Array.from({ length: n }, (_, i) => all[(day * n + i) % all.length]);
  return [...slice(general, 14), ...slice(byIndustry, 10)].map(({ q, objective, official }) => ({
    key: `discover:${day}:${q}`,
    query: `${official ? PREFER_OFFICIAL + " " : ""}${q}`,
    objective,
  }));
}

/**
 * From 5 December 2026 23:12 UTC every page read was refused by the Claude API, and the retry
 * marked the page as read. This queues those pages again, the ones that look like grants and
 * programmes first. Runs once.
 */
async function requeueLostReads(q: Queryable): Promise<number> {
  const r = await q.query(
    `with lost as (
       update sources s set content_hash = null
        where s.kind = 'web' and s.provider in ('direct', 'jina', 'firecrawl') and s.content_hash is not null
          and s.fetched_at > '2026-12-05 23:00+00'
          and not exists (select 1 from facts f where f.source_id = s.id)
       returning s.url)
     insert into work_queue (kind, payload, dedupe_key, priority)
     select 'read_page', jsonb_build_object('url', url), 'read:' || url,
            case when url ~* '(grant|fund|award|prize|challenge|apply|program|accelerat|incubat|competition|convocatoria|[.]gov|[.]gob[.])' then 45 else 70 end
       from lost
     on conflict (dedupe_key) do update set done_at = null, attempts = 0, last_error = null, run_after = now(), priority = excluded.priority`);
  return r.rowCount ?? 0;
}

async function runJob(q: Queryable, job: Job, log: (m: string) => void): Promise<void> {
  const p = job.payload as Record<string, string>;
  if (job.kind === "discover") {
    // Background filling uses at most half of each search allowance; results are saved and reused.
    const { hits, error, cached } = await cachedSearch(q, { query: p.query, objective: p.objective }, 0.5);
    if (!hits.length && error) throw new Error(error);
    for (const url of pickPages(hits, 10)) await enqueue(q, "read_page", { url }, { dedupeKey: `read:${url}`, priority: 50 });
    log(`discover${cached ? " (saved search)" : ""}: ${hits.length} pages queued for "${p.query.slice(0, 60)}"`);
    return;
  }
  if (job.kind === "founder_discover") {
    // One search from a founder's own plan, left over when they closed the page.
    const { hits, error } = await cachedSearch(q, { query: p.query, objective: p.objective }, 0.8);
    if (!hits.length && error) throw new Error(error);
    for (const h of pickPages(hits, 6)) {
      await enqueue(q, "read_page", { url: h, workspaceId: p.workspaceId, lane: p.lane }, { dedupeKey: `read:${p.workspaceId}:${h}`, priority: 40 });
    }
    await q.query(`update founder_scouts set searches = searches + 1, updated_at = now() where workspace_id = $1`, [p.workspaceId]);
    log(`founder search: ${hits.length} hits for "${p.query.slice(0, 60)}"`);
    return;
  }
  if (job.kind === "read_page" || job.kind === "recheck") {
    const ctx = p.workspaceId ? { workspaceId: p.workspaceId, lane: p.lane ?? "Found in your search" } : undefined;
    if (await readsUsedUp(q, ctx ? EXTRACT_DAILY_CAP : await backgroundCap(q))) throw new OutOfAllowance(READS_USED_UP);
    const r = await harvestPage(q, p.url, ctx, job.kind === "recheck" ? 0 : 5);
    if (ctx) await q.query(`update founder_scouts set pages = pages + $2, found = found + $3, updated_at = now() where workspace_id = $1`, [ctx.workspaceId, r.read ? 1 : 0, r.linked]);
    log(`${r.read ? "read" : "skip"} ${p.url}: ${r.offers} offers, ${r.deals} investors from deals`);
    return;
  }
  if (job.kind === "read_list") {
    log(`list ${p.name}: ${await readList(q, p.name)}`);
    return;
  }
  if (job.kind === "requeue_lost_reads") {
    log(`queued ${await requeueLostReads(q)} pages that were fetched but never read`);
    return;
  }
  if (job.kind === RADAR_JOB) {
    await runRadarJob(q, job);
    log(`radar find ${p.leadId} checked`);
    return;
  }
  if (job.kind === "enrich_funder") {
    log(`enrich ${p.name ?? p.funderId}: ${await enrichFunder(q, p.funderId)}`);
    return;
  }
  throw new Error(`unknown job kind ${job.kind}`);
}

/** Housekeeping, then works the queue until the time budget runs out. */
export async function garden(q: Queryable, opts: { worker: string; minutes: number; log: (m: string) => void }) {
  const { log } = opts;
  // The budget counts from the start, housekeeping included, so the run ends inside Vercel's limit.
  const stopAt = Date.now() + opts.minutes * 60_000;
  log(`currency rates refreshed: ${await refreshFx(q)}`);
  await backfillAmounts(q);
  const closed = await q.query(`update programmes set status = 'closed', updated_at = now() where status in ('open','upcoming') and deadline < current_date and not rolling`);
  log(`closed ${closed.rowCount ?? 0} programmes past their deadline`);
  // Funding alerts: each one is checked at most once a day, however often the gardener runs.
  try { await checkAlerts(q, log); } catch (e) { log(`alerts failed: ${(e as Error).message}`); }

  // Stopped from the admin area: the free housekeeping above still runs, nothing that costs money does.
  if ((await spending()) !== "on") {
    log("paused from the admin area: nothing searched or read");
    return { done: 0, failed: 0, blocked: null };
  }

  // What founders searched for and the database lacks, passed to Muse a few at a time.
  try { await sendRequests(q, log); } catch (e) { log(`asking Muse failed: ${(e as Error).message}`); }

  const due = await q.query<{ url: string }>(
    `select url from programmes where url is not null and next_check_due <= now() and (status <> 'closed' or recurs is not null) order by next_check_due limit 50`);
  for (const r of due.rows) await enqueue(q, "recheck", { url: r.url }, { dedupeKey: `read:${r.url}`, priority: 80 });

  // Founders who left the page before their search finished: queue the rest of their plan.
  const left = await q.query<{ workspace_id: string; plan: { lane: string; query: string; objective: string }[]; next_index: number }>(
    `with old as (
       select workspace_id, plan, next_index from founder_scouts
        where next_index < jsonb_array_length(plan) and updated_at < now() - interval '20 minutes'
          and workspace_id not in (select id from workspaces where archived_at is not null)
        limit 20 for update)
     update founder_scouts f set next_index = jsonb_array_length(f.plan), updated_at = now()
       from old where f.workspace_id = old.workspace_id
     returning old.workspace_id, old.plan, old.next_index`);
  for (const f of left.rows) {
    for (const s of f.plan.slice(f.next_index)) {
      await enqueue(q, "founder_discover", { workspaceId: f.workspace_id, query: s.query, objective: s.objective, lane: s.lane }, { dedupeKey: `fdisc:${f.workspace_id}:${s.query}`, priority: 30 });
    }
  }
  if (left.rows.length) log(`queued the rest of ${left.rows.length} founder searches`);

  // "More like this" searches left unfinished: the same, with the founder's reason kept.
  const hunts = await takeLeftoverHunts(q);
  for (const h of hunts) {
    for (const s of h.searches) {
      await enqueue(q, "founder_discover", { workspaceId: h.workspaceId, query: s.query, objective: s.objective, lane: h.reason }, { dedupeKey: `fdisc:${h.workspaceId}:${s.query}`, priority: 35 });
    }
  }
  if (hunts.length) log(`queued the rest of ${hunts.length} "more like this" searches`);

  for (const url of RELOCATION_SEEDS) await enqueue(q, "read_page", { url }, { dedupeKey: `read:${url}`, priority: 15, once: true });

  await enqueue(q, "requeue_lost_reads", {}, { dedupeKey: "requeue_lost_reads:2026-12", priority: 1, once: true });

  // Each search queues up to 10 pages, far more than a day's reading, so new searches wait
  // until the pages already found have been read. Otherwise new finds sit behind hundreds of old ones.
  const waiting = await q.query<{ n: string }>(`select count(*) as n from work_queue where kind = 'read_page' and done_at is null and attempts < max_attempts and priority <= 50`);
  const day = Math.floor(Date.now() / 86_400_000);
  let toppingUp = await isToppingUp(q);
  if (!toppingUp) {
    const unread = await q.query<{ n: string }>(`select count(*) as n from work_queue where kind = 'read_page' and done_at is null and attempts < max_attempts`);
    if (Number(unread.rows[0]?.n ?? 0) < MAX_WAITING_PAGES) {
      await startToppingUp(q);
      toppingUp = true;
      log("the big first read is done: from now on I only top up");
    }
  }
  // The lists are mostly dated rounds, so once a week is enough. Daily, they refilled the pile as fast as it was read.
  if (day % 7 === 0) for (const l of FUNDING_LISTS) await enqueue(q, "read_list", { name: l.name }, { dedupeKey: `list:${day}:${l.name}`, priority: 10, once: true });
  if (Number(waiting.rows[0]?.n ?? 0) < MAX_WAITING_PAGES) {
    for (const d of toppingUp ? topUpJobs(day) : discoveryJobs(day)) await enqueue(q, "discover", { query: d.query, objective: d.objective }, { dedupeKey: d.key, priority: 20, once: true });
  } else log(`discovery paused: ${waiting.rows[0].n} pages still waiting to be read`);

  // Every niche founders have searched in gets its own searches, once ever (up to 12 new a day).
  const niches = await q.query<{ tag: string }>(
    `select tag from (select distinct lower(unnest(tags)) as tag from founder_scouts) t
      where not exists (select 1 from work_queue w where w.dedupe_key = 'niche:' || t.tag || ':0')
        and (select count(*) from work_queue where dedupe_key like 'niche:%' and created_at > now() - interval '1 day') < 12
      limit 4`);
  for (const { tag } of niches.rows) {
    for (const [i, a] of NICHE_ASKS.entries()) {
      await enqueue(q, "discover", { query: a.q(tag), objective: a.objective(tag) }, { dedupeKey: `niche:${tag}:${i}`, priority: 25, once: true });
    }
  }
  if (niches.rows.length) log(`queued searches for new niches: ${niches.rows.map((r) => r.tag).join(", ")}`);

  // Thin funder records (most come from a single news story): founders' matches first.
  // Each costs one search, so at most 15 are queued a day, within background search allowances.
  const thin = await q.query<{ id: string; name: string; hit: boolean }>(
    `select f.id, f.name, exists (select 1 from scout_hits h where h.entity_type = 'funder' and h.entity_id = f.id::text) as hit
       from funders f
      where f.enriched_at is null and f.status = 'active' and (f.summary is null or cardinality(f.stages) = 0 or cardinality(f.invests_in) = 0)
        and not exists (select 1 from work_queue w where w.dedupe_key = 'enrich:' || f.id::text)
      order by hit desc, f.created_at desc
      limit greatest(0, 15 - (select count(*) from work_queue where kind = 'enrich_funder' and created_at > now() - interval '1 day'))::int`);
  for (const f of thin.rows) await enqueue(q, "enrich_funder", { funderId: f.id, name: f.name }, { dedupeKey: `enrich:${f.id}`, priority: f.hit ? 35 : 60, once: true });
  if (thin.rows.length) log(`queued ${thin.rows.length} thin funder records to fill in`);

  let done = 0, failed = 0;
  let blockedInARow = 0;
  let blocked: string | null = null;
  // One job at a time: a page read with Claude can take a minute, so claiming five at once
  // ran past the 300-second limit and left jobs locked for 15 minutes.
  while (Date.now() < stopAt && !blocked && (await spending()) === "on") {
    const jobs = await claimJobs(q, opts.worker, 1);
    if (!jobs.length) break;
    for (const job of jobs) {
      try {
        await runJob(q, job, log);
        await finishJob(q, job.id);
        done++;
        if (job.kind === "read_page" || job.kind === "recheck") blockedInARow = 0;
      } catch (e) {
        const reason = (e as Error).message;
        if (e instanceof OutOfAllowance || reason === READS_USED_UP) { await postponeJob(q, job.id, reason); continue; }
        if (e instanceof ExtractionError && e.blocked) {
          // Claude refused the request itself, so the next page will fail too: keep the job and stop.
          await releaseJob(q, job.id, reason);
          if (++blockedInARow >= 3) blocked = reason;
        } else await failJob(q, job.id, reason);
        failed++;
        log(`job ${job.id} (${job.kind}) failed: ${reason}`);
      }
    }
  }
  if (blocked) log(`stopped: Claude refused 3 page reads in a row: ${blocked}`);
  try { await emailAlarm(q, log); } catch (e) { log(`alarm check failed: ${(e as Error).message}`); }
  log(`gardener finished: ${done} jobs done, ${failed} failed`);
  return { done, failed, blocked };
}
