/**
 * Reads one page and keeps what's on it: funding offers (grants, programmes,
 * funders) and funding rounds with the investors behind them. Used by the
 * nightly gardener and by a founder's own deep search. When a founder's search
 * found the page, everything on it is also linked to that founder with the
 * reason it fits them (for example "Backed SkyX's seed round, 2025").
 */
import { createHash } from "node:crypto";
import { GOOGLE_REDIRECT } from "./copies";
import type { Queryable } from "./db";
import { recordFact, takeProviderCall, toUsdGbp, upsertSource } from "./db";
import { EXTRACT_MODEL, extractPage, type ExtractedDeal } from "./extract";
import { saveOffer, slugify } from "./ingest";
import { readPage } from "./reader";

/** Claude page reads per day, shared by the gardener and founder searches. About $0.002 each. */
export const EXTRACT_DAILY_CAP = 400;
/** Background filling stops here, so founders searching live always have reads left. */
export const BACKGROUND_EXTRACT_CAP = 300;
/** The same once the big first read is done: enough to keep what we have fresh, about 10p a day. */
export const TOP_UP_EXTRACT_CAP = 60;

/** Set once the pages collected in December 2026 have been read, and never unset by the code. */
const FIRST_READ_DONE = "first_read_done";

/** True once the big first read has finished, so collecting runs at its slower, lasting pace. */
export async function isToppingUp(q: Queryable): Promise<boolean> {
  return (await q.query(`select 1 from app_settings where key = $1`, [FIRST_READ_DONE])).rows.length > 0;
}
export async function startToppingUp(q: Queryable): Promise<void> {
  await q.query(`insert into app_settings (key, value) values ($1, 'yes') on conflict (key) do nothing`, [FIRST_READ_DONE]);
}
/** Pages the background fill may read today. */
export const backgroundCap = async (q: Queryable) => ((await isToppingUp(q)) ? TOP_UP_EXTRACT_CAP : BACKGROUND_EXTRACT_CAP);

export const READS_USED_UP = "daily Claude cap reached";
/** Whether today's page reads are gone, checked before a page is fetched for nothing. */
export async function readsUsedUp(q: Queryable, cap: number): Promise<boolean> {
  const { rows } = await q.query<{ calls: number }>(`select calls from provider_usage where provider = 'claude_extract' and day = current_date`);
  return Number(rows[0]?.calls ?? 0) >= cap;
}

export type HarvestContext = { workspaceId: string; lane: string };
export type HarvestResult = { read: boolean; offers: number; deals: number; linked: number };

const INVESTOR_CATEGORY: Record<ExtractedDeal["investors"][number]["type"], string> = {
  angel: "angel", vc: "vc", corporate: "corporate", accelerator: "accelerator", government: "public_finance", other: "vc",
};

/** Names that aren't a findable investor ("angels", "undisclosed investors"). */
export const GENERIC_INVESTOR = /^(the )?(angels?|business angels|angel investors|investors?|undisclosed( investors)?|others?|existing investors|various( investors)?|private investors|family offices?|high[- ]net[- ]worth individuals|strategic investors)$/i;

function dealYear(d: string | null): string | null {
  const m = d?.match(/^(\d{4})/);
  return m ? m[1] : null;
}

function dealDate(d: string | null): string | null {
  if (!d) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  if (/^\d{4}-\d{2}$/.test(d)) return `${d}-01`;
  return null;
}

/** Saves each named investor as a funder with the round as a deal. Returns the funder ids and why each fits. */
async function saveDeals(q: Queryable, deals: ExtractedDeal[], sourceId: number): Promise<{ id: string; reason: string }[]> {
  const out: { id: string; reason: string }[] = [];
  for (const d of deals.slice(0, 8)) {
    const sectors = d.company_sectors.map((s) => s.toLowerCase().trim()).filter(Boolean).slice(0, 6);
    const usd = await toUsdGbp(q, d.amount, d.currency);
    const year = dealYear(d.date);
    const reason = `Backed ${d.company}${d.round ? `'s ${d.round.toLowerCase()} round` : ""}${year ? ` (${year})` : ""}: ${d.company_what}`;
    for (const inv of d.investors.slice(0, 8)) {
      const name = inv.name.trim();
      if (name.length < 2 || name.length > 120 || GENERIC_INVESTOR.test(name)) continue;
      try {
        const r = await q.query<{ id: string }>(
          `insert into funders (slug, name, category, sectors, stages, last_verified_at)
           values ($1, $2, $3, $4, $5, now())
           on conflict (slug) do update set sectors = (select array(select distinct unnest(funders.sectors || excluded.sectors))),
             last_verified_at = now(), updated_at = now()
           returning id`,
          [slugify(name), name, INVESTOR_CATEGORY[inv.type], sectors, /seed|pre/i.test(d.round ?? "") ? ["pre_seed", "seed"] : []],
        );
        const id = r.rows[0].id;
        await q.query(
          `insert into deals (funder_id, company_name, company_country, sector, round, currency, amount, amount_usd, announced_on, source_id)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict do nothing`,
          [id, d.company.slice(0, 200), d.company_country, d.company_what.slice(0, 200), d.round, d.currency, d.amount, usd.usd, dealDate(d.date), sourceId],
        );
        await recordFact(q, { entityType: "funder", entityId: id, field: "deal", value: { company: d.company, round: d.round, lead: inv.lead }, sourceId, quote: d.quote.slice(0, 300), confidence: 0.7, extractedBy: EXTRACT_MODEL });
        out.push({ id, reason: inv.lead ? reason.replace(/^Backed/, "Led") : reason });
      } catch (e) {
        console.error("saving a deal investor failed", (e as Error).message);
      }
    }
  }
  return out;
}

/** Links a funder or programme to a founder, with the reason and source. */
export async function linkHit(q: Queryable, workspaceId: string, entityType: "funder" | "programme", entityId: string, reason: string, url: string): Promise<void> {
  await q.query(
    `insert into scout_hits (workspace_id, entity_type, entity_id, reasons, urls) values ($1, $2, $3, array[$4::text], array[$5::text])
     on conflict (workspace_id, entity_type, entity_id) do update set
       reasons = case when $4::text = any(scout_hits.reasons) then scout_hits.reasons else (scout_hits.reasons || $4::text)[1:4] end,
       urls = case when $5::text = any(scout_hits.urls) then scout_hits.urls else (scout_hits.urls || $5::text)[1:4] end`,
    [workspaceId, entityType, entityId, reason.slice(0, 240), url],
  );
}

/** Links what an already-read page holds to a founder, without reading it again. */
async function linkKnownPage(q: Queryable, sourceId: number, url: string, ctx: HarvestContext): Promise<number> {
  const { rows } = await q.query<{ entity_type: "funder" | "programme"; entity_id: string; reason: string | null }>(
    `select distinct on (entity_type, entity_id) entity_type, entity_id,
            case when field = 'deal' then 'Backed ' || (value->>'company') || coalesce('''s ' || lower(value->>'round') || ' round', '') end as reason
       from facts where source_id = $1 and entity_type in ('funder', 'programme') and superseded_at is null
      order by entity_type, entity_id, (field = 'deal') desc
      limit 40`,
    [sourceId],
  );
  for (const r of rows) await linkHit(q, ctx.workspaceId, r.entity_type, r.entity_id, r.reason ?? ctx.lane, url);
  return rows.length;
}

/**
 * A page read again can name a grant slightly differently, which saves it as a new one. The copy
 * from the earlier read is then out of date, so founders stop seeing it. One a founder asked to
 * be alerted about is left alone.
 */
export async function hideReplaced(q: Queryable, url: string, current: string[]): Promise<number> {
  const r = await q.query(
    `update programmes p set status = 'unknown', updated_at = now()
      where p.url = $1 and p.status in ('open', 'upcoming') and p.id <> all($2::uuid[])
        and not exists (select 1 from funding_alerts a where a.programme_id = p.id)`,
    [url, current]);
  return r.rowCount ?? 0;
}

/**
 * Reads a page and saves what's on it. A page read in the last few days is not
 * read again; its records are linked to the founder instead.
 */
export async function harvestPage(q: Queryable, url: string, ctx?: HarvestContext, rereadDays = 5, reads?: { provider: string; cap: number }): Promise<HarvestResult> {
  // A founder couldn't open the link, so there is no point paying to read it.
  if (GOOGLE_REDIRECT.test(url)) return { read: false, offers: 0, deals: 0, linked: 0 };
  const known = await q.query<{ id: number; content_hash: string | null; recent: boolean }>(
    // Only a page that was read to the end has a content_hash, so a failed read is tried again.
    `select id, content_hash, content_hash is not null and fetched_at > now() - make_interval(days => $2) as recent from sources where url = $1`,
    [url, rereadDays],
  );
  if (known.rows[0]?.recent) {
    const linked = ctx ? await linkKnownPage(q, known.rows[0].id, url, ctx) : 0;
    return { read: false, offers: 0, deals: 0, linked };
  }
  // Taken out by the admin: leave it alone.
  const blocked = await q.query(`select 1 from blocked_pages where url = $1`, [url]);
  if (blocked.rows.length) return { read: false, offers: 0, deals: 0, linked: 0 };
  const page = await readPage(q, url);
  if (!page) return { read: false, offers: 0, deals: 0, linked: 0 };
  const hash = createHash("sha256").update(page.text).digest("hex");
  const sourceId = await upsertSource(q, { url, kind: "web", provider: page.via, httpStatus: 200 });
  if (known.rows[0]?.content_hash === hash) {
    await q.query(`update programmes set last_verified_at = now(), next_check_due = now() + interval '14 days' where url = $1`, [url]);
    const linked = ctx ? await linkKnownPage(q, sourceId, url, ctx) : 0;
    return { read: true, offers: 0, deals: 0, linked };
  }
  const { provider, cap } = reads ?? { provider: "claude_extract", cap: ctx ? EXTRACT_DAILY_CAP : await backgroundCap(q) };
  if (!(await takeProviderCall(q, provider, cap))) throw new Error(READS_USED_UP);
  const found = await extractPage(url, page.text);

  let offers = 0;
  let unsaved: string | null = null;
  let linked = 0;
  const programmes: string[] = [];
  for (const o of found.offers.slice(0, 10)) {
    try {
      const id = await saveOffer(q, o, url, sourceId, EXTRACT_MODEL);
      offers++;
      if (o.kind === "programme") programmes.push(id);
      if (ctx) { await linkHit(q, ctx.workspaceId, o.kind === "programme" ? "programme" : "funder", id, ctx.lane, url); linked++; }
    } catch (e) {
      unsaved = (e as Error).message;
      console.error("saving an offer failed", unsaved);
    }
  }
  // Every offer failing to save is a fault on our side, not an empty page.
  if (unsaved && !offers) throw new Error(`nothing on the page could be saved: ${unsaved}`);
  if (!unsaved && programmes.length && found.offers.length <= 10) await hideReplaced(q, url, programmes);
  const investors = await saveDeals(q, found.deals, sourceId);
  if (ctx) for (const inv of investors) { await linkHit(q, ctx.workspaceId, "funder", inv.id, inv.reason, url); linked++; }
  await upsertSource(q, { url, kind: "web", provider: page.via, httpStatus: 200, contentHash: hash });
  return { read: true, offers, deals: investors.length, linked };
}
