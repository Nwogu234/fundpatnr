/**
 * Checks what the social media radar found before any founder can see it.
 * A social post is only ever a lead. Nothing from the post itself is saved as funding:
 *   1. If free checks show the link is the funder's own site (trust.ts), its page is read
 *      straight away, with no web search.
 *   2. Otherwise FundPatnr searches the web for the programme itself, and
 *      the funder's site must turn up in that search too, or in a second search for the
 *      funder itself, so a made-up "grant" site in a post isn't enough. If it doesn't, the
 *      find is left out, unless the search turns up a page on the funder's own site.
 *      Listings and news sites that write about the programme don't count as the page to read.
 *      A small funder may turn up in neither search. Its site is then trusted only if its
 *      address is the funder's exact name, another site writes about the programme, and no
 *      other site with that name turned up (which would point to a lookalike).
 *   3. The funder's own page is read like any other page, and only what it says is saved.
 * FundPatnr never opens Facebook, Instagram or Threads.
 */
import type { Find } from "../radar";
import type { Job, Queryable } from "./db";
import { claimJobs, enqueue, failJob, finishJob, postponeJob, takeProviderCall } from "./db";
import { harvestPage } from "./harvest";
import { slugify } from "./ingest";
import { cachedSearch, pickPages } from "./live-scout";
import { PREFER_OFFICIAL } from "./search/exa";
import type { SearchHit } from "./search/types";
import { hostOf, sameSite, whyTrusted, wordsOf } from "./trust";

export const RADAR_JOB = "social_lead";

/**
 * Page reads a day for the radar's own finds. Counted apart from the rest of the database's reads,
 * so neither can use up the other's.
 */
export const RADAR_DAILY_READS = 480;
const READS = { provider: "claude_radar", cap: RADAR_DAILY_READS };

/** Today's searches or page reads are used up. The find waits for tomorrow instead of failing. */
export class OutOfAllowance extends Error {}
const ALLOWANCE_USED = /daily Claude cap reached|no search allowance left today/;

async function needReadsLeft(q: Queryable): Promise<void> {
  const used = await q.query<{ calls: number }>(`select calls from provider_usage where provider = $1 and day = current_date`, [READS.provider]);
  if (Number(used.rows[0]?.calls ?? 0) >= READS.cap) throw new OutOfAllowance("today's page reads are used up");
}

export type LeadStatus = "waiting" | "added" | "known" | "nothing";
export type Lead = {
  id: number; name: string; funder: string | null; official_url: string | null; post_url: string | null; posted_on: string | null; cares_about: string | null;
  status: LeadStatus; reason: string | null; found: string[]; created_at: string; checked_at: string | null;
};

/** Places that aren't a funder's own site: social apps, short links, form builders and chat links. */
const NOT_OFFICIAL = /(^|\.)(facebook\.com|fb\.(com|me|watch)|instagram\.com|threads\.(net|com)|linkedin\.com|lnkd\.in|x\.com|twitter\.com|t\.co|tiktok\.com|youtube\.com|youtu\.be|wa\.me|whatsapp\.com|t\.me|telegram\.(me|org)|bit\.ly|tinyurl\.com|cutt\.ly|rebrand\.ly|ow\.ly|linktr\.ee|beacons\.ai|forms\.gle|docs\.google\.com|forms\.office\.com|typeform\.com|jotform\.com|airtable\.com|blogspot\.com)$/i;

export function isOfficialLink(url: string | null): url is string {
  if (!url) return false;
  try { const u = new URL(url); return /^https?:$/.test(u.protocol) && !u.port && /\.[a-z][a-z0-9-]+$/i.test(u.hostname) && !NOT_OFFICIAL.test(hostOf(url)); } catch { return false; }
}

const COMMON = new Set(["the", "and", "for", "of", "in", "to", "a", "de", "la", "grant", "grants", "fund", "funding", "programme", "program", "startup", "startups", "award", "awards", "prize", "competition", "accelerator", "challenge", "business", "founders"]);

/**
 * True when a site's address carries the funder's whole name, such as bayer-foundation.com for
 * Bayer Foundation. A listing or news site about the funder doesn't.
 */
export function isFundersSite(url: string, funder: string | null): boolean {
  const name = wordsOf(funder ?? "").filter((w) => !["the", "and", "of", "for", "de", "la"].includes(w)).join("");
  return name.length >= 4 && hostOf(url).split(".").some((part) => part.replace(/-/g, "") === name);
}

/** The search results that are clearly about this programme, by the distinctive words in its name. */
function pagesAbout(name: string, hits: SearchHit[]): string[] {
  const words = wordsOf(name).filter((w) => w.length > 1 && !COMMON.has(w) && !/^20\d\d$/.test(w));
  if (!words.length) return [];
  return hits.flatMap((h) => {
    const [url] = pickPages([h], 1);
    const about = `${h.title ?? ""} ${h.url}`.toLowerCase().normalize("NFKD");
    return isOfficialLink(url ?? null) && words.filter((w) => about.includes(w)).length / words.length >= 0.6 ? [url] : [];
  });
}

/** The first search result about this programme that is on the funder's own site. */
export const pageFor = (name: string, funder: string | null, hits: SearchHit[]): string | null =>
  pagesAbout(name, hits).find((url) => isFundersSite(url, funder)) ?? null;

/** Saves Muse's finds and queues a check for each. A programme already sent in the last 60 days is skipped. */
export async function addFinds(q: Queryable, finds: Find[]): Promise<{ added: number; repeats: number }> {
  let added = 0;
  for (const f of finds) {
    const r = await q.query<{ id: number }>(
      `insert into social_leads (dedupe_key, name, funder, official_url, post_url, posted_on, status, reason, cares_about)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       on conflict (dedupe_key) do update set funder = excluded.funder, official_url = excluded.official_url, post_url = excluded.post_url,
         posted_on = excluded.posted_on, cares_about = excluded.cares_about, status = excluded.status, reason = excluded.reason, found = '{}', created_at = now(), checked_at = null
         where social_leads.created_at < now() - interval '60 days'
       returning id`,
      [slugify(f.name) || f.name.toLowerCase(), f.name, f.funder, isOfficialLink(f.officialUrl) ? f.officialUrl : null, f.postUrl, f.postedOn,
       f.warning ? "nothing" : "waiting", f.warning ? `Muse flagged a problem: ${f.warning}` : null, f.caresAbout],
    );
    if (!r.rows[0]) continue;
    added++;
    if (!f.warning) await queueCheck(q, r.rows[0].id);
  }
  return { added, repeats: finds.length - added };
}

// Ahead of the gardener's own searches, so new finds reach founders the same day.
const queueCheck = (q: Queryable, id: number) => enqueue(q, RADAR_JOB, { leadId: id }, { dedupeKey: `social:${id}`, priority: 10 });

const settle = (q: Queryable, id: number, status: LeadStatus, reason: string | null, found: string[] = [], url: string | null = null) =>
  q.query(`update social_leads set status = $2, reason = $3, found = $4, official_url = coalesce($5, official_url), checked_at = now() where id = $1`, [id, status, reason, found, url]);

/** Names of the funding saved from a page. */
async function savedFrom(q: Queryable, url: string): Promise<string[]> {
  const { rows } = await q.query<{ name: string }>(
    `select distinct coalesce(p.title, f.name) as name
       from sources s join facts x on x.source_id = s.id and x.superseded_at is null
       left join programmes p on x.entity_type = 'programme' and p.id::text = x.entity_id
       left join funders f on x.entity_type = 'funder' and f.id::text = x.entity_id
      where s.url = $1 and coalesce(p.title, f.name) is not null limit 5`, [url]);
  return rows.map((r) => r.name);
}

/** Finds the funder's page with a web search, for finds the free checks couldn't settle. */
async function searchFor(q: Queryable, lead: Lead): Promise<string | null> {
  const given = lead.official_url;
  const { hits, error } = await cachedSearch(q, {
    query: `${PREFER_OFFICIAL} ${lead.name} ${lead.funder ?? ""} apply`.trim(),
    objective: `Find the official page of "${lead.name}"${lead.funder ? ` run by ${lead.funder}` : ""}: who can apply, how much it gives, the deadline and how to apply.`,
  }, 0.5);
  if (!hits.length && error) throw new Error(error);
  // The link from the post counts only if our own search also finds that site.
  const turnsUp = (list: SearchHit[]) => !!given && pickPages(list, 10).some((h) => sameSite(h, given));
  let confirmed = turnsUp(hits);
  if (given && !confirmed && lead.funder) {
    // Listings often crowd out the funder in a search for the programme, so look for the funder too.
    const second = await cachedSearch(q, {
      query: `${PREFER_OFFICIAL} ${lead.funder} official website`,
      objective: `Find the official website of ${lead.funder}, the organisation that runs "${lead.name}". Skip news, listings and directories.`,
    }, 0.5);
    if (!second.hits.length && second.error) throw new Error(second.error);
    const lookalike = pickPages([...hits, ...second.hits], 40).some((u) => isFundersSite(u, lead.funder) && !sameSite(u, given));
    confirmed = turnsUp(second.hits) || (isFundersSite(given, lead.funder) && !lookalike && pagesAbout(lead.name, hits).length > 0);
  }
  return confirmed ? given : pageFor(lead.name, lead.funder, hits);
}

/** Checks one find. Throws when a search or read should be tried again later. */
export async function checkLead(q: Queryable, id: number): Promise<LeadStatus | null> {
  const { rows } = await q.query<Lead>(`select * from social_leads where id = $1 and status = 'waiting'`, [id]);
  const lead = rows[0];
  if (!lead) return null;

  const given = lead.official_url;
  const url = given && (await whyTrusted(q, given, lead.funder)) ? given : await searchFor(q, lead);
  if (!url) {
    await settle(q, id, "nothing", given ? `My own search didn't turn up ${hostOf(given)}, so I didn't trust it.` : "I couldn't find a page for it on a funder's own website.");
    return "nothing";
  }

  const before = await savedFrom(q, url);
  const r = await harvestPage(q, url, undefined, 5, READS);
  const found = await savedFrom(q, url);
  const status: LeadStatus = !found.length ? "nothing" : r.offers > 0 && !before.length ? "added" : "known";
  await settle(q, id, status, found.length ? null : "I opened the funder's page but found no funding I could confirm on it.", found, url);
  return status;
}

/** Runs one queued check. After the last try, says so on the find instead of leaving it waiting forever. */
export async function runRadarJob(q: Queryable, job: Job): Promise<void> {
  const id = Number(job.payload.leadId);
  try {
    await needReadsLeft(q);
    await checkLead(q, id);
  } catch (e) {
    if (e instanceof OutOfAllowance) throw e;
    if (ALLOWANCE_USED.test((e as Error).message)) throw new OutOfAllowance((e as Error).message);
    if (job.attempts >= 5) await settle(q, id, "nothing", "I tried five times and couldn't finish checking it.");
    throw e;
  }
}

/** Checks waiting finds straight after they arrive, three at a time. The gardener finishes any left over. */
export async function runRadar(q: Queryable, seconds: number): Promise<void> {
  const stopAt = Date.now() + seconds * 1000;
  await Promise.all([1, 2, 3].map(async (n) => {
    while (Date.now() < stopAt) {
      const [job] = await claimJobs(q, `radar-${n}-${Date.now()}`, 1, [RADAR_JOB]);
      if (!job) return;
      try { await runRadarJob(q, job); await finishJob(q, job.id); }
      catch (e) {
        if (e instanceof OutOfAllowance) { await postponeJob(q, job.id, e.message); continue; }
        await failJob(q, job.id, (e as Error).message); console.error(`radar find ${job.payload.leadId} failed: ${(e as Error).message}`);
      }
    }
  }));
}

export async function listLeads(q: Queryable): Promise<Lead[]> {
  const { rows } = await q.query<Lead>(
    `select id, name, funder, official_url, post_url, posted_on::text, cares_about, status, reason, found, created_at, checked_at
       from social_leads order by created_at desc, id desc limit 100`);
  return rows.map((r) => ({ ...r, id: Number(r.id) }));
}
