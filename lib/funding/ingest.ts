/**
 * Saves what the readers find. Each record becomes (or updates) a programme
 * or funder row, a source row, and facts for the fields that came from it.
 */
import type { Queryable } from "./db";
import { recordFact, toUsdGbp, upsertSource } from "./db";
import type { FunderRecord, ProgrammeRecord, ReaderRecord } from "./readers/types";

export const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120);

async function funderIdByName(q: Queryable, name: string, category: string, country?: string): Promise<string> {
  const r = await q.query<{ id: string }>(
    `insert into funders (slug, name, category, hq_country) values ($1, $2, $3, $4)
     on conflict (slug) do update set updated_at = now()
     returning id`,
    [slugify(name), name, category, country ?? null],
  );
  return r.rows[0].id;
}

async function saveProgramme(q: Queryable, p: ProgrammeRecord, provider: string): Promise<string> {
  const sourceId = await upsertSource(q, { url: p.url, kind: "open_data", provider });
  const funderId = p.funderName ? await funderIdByName(q, p.funderName, p.category, p.funderCountry) : null;
  const min = await toUsdGbp(q, p.amountMin ?? null, p.currency ?? null);
  const max = await toUsdGbp(q, p.amountMax ?? null, p.currency ?? null);
  const r = await q.query<{ id: string }>(
    `insert into programmes (funder_id, slug, title, category, url, summary, eligibility, invests_in, founder_countries,
        impact_markets, sectors, amount_currency, amount_min, amount_max, amount_min_usd, amount_max_usd, amount_min_gbp,
        amount_max_gbp, equity_taken, opens_at, deadline, rolling, status, relocate_to, visa_support, recurs, last_verified_at, next_check_due)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26, now(),
        coalesce(least($21::date, current_date + 7), current_date + 7))
     on conflict (slug) do update set title = excluded.title, url = excluded.url,
        summary = coalesce(excluded.summary, programmes.summary), eligibility = coalesce(excluded.eligibility, programmes.eligibility),
        invests_in = excluded.invests_in, founder_countries = excluded.founder_countries,
        impact_markets = excluded.impact_markets, sectors = excluded.sectors,
        amount_currency = excluded.amount_currency, amount_min = excluded.amount_min, amount_max = excluded.amount_max,
        amount_min_usd = excluded.amount_min_usd, amount_max_usd = excluded.amount_max_usd,
        amount_min_gbp = excluded.amount_min_gbp, amount_max_gbp = excluded.amount_max_gbp,
        opens_at = excluded.opens_at, deadline = excluded.deadline, rolling = excluded.rolling, status = excluded.status,
        relocate_to = excluded.relocate_to, visa_support = coalesce(excluded.visa_support, programmes.visa_support),
        recurs = coalesce(excluded.recurs, programmes.recurs),
        funder_id = coalesce(excluded.funder_id, programmes.funder_id),
        last_verified_at = now(), next_check_due = excluded.next_check_due, updated_at = now()
     returning id`,
    [funderId, slugify(p.sourceKey), p.title, p.category, p.url, p.summary ?? null, p.eligibility ?? null,
     p.investsIn ?? [], p.founderCountries ?? [], p.impactMarkets ?? [], p.sectors ?? [], p.currency ?? null,
     p.amountMin ?? null, p.amountMax ?? null, min.usd, max.usd, min.gbp, max.gbp, p.equityTaken ?? null,
     p.opensAt ?? null, p.deadline ?? null, p.rolling ?? false, p.status, p.relocateTo ?? [], p.visaSupport ?? null, p.recurs ?? null],
  );
  const id = r.rows[0].id;
  const facts: [string, unknown][] = [["title", p.title], ["deadline", p.deadline], ["amount_max", p.amountMax], ["status", p.status], ["invests_in", p.investsIn]];
  for (const [field, value] of facts) {
    if (value !== undefined) await recordFact(q, { entityType: "programme", entityId: id, field, value, sourceId, confidence: 0.9, extractedBy: "api" });
  }
  return id;
}

async function saveFunder(q: Queryable, f: FunderRecord, provider: string): Promise<string> {
  const sourceId = await upsertSource(q, { url: f.url, kind: "open_data", provider });
  const r = await q.query<{ id: string }>(
    `insert into funders (slug, name, category, website, summary, hq_country, invests_in, sectors, registry_ids, last_verified_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9, now())
     on conflict (slug) do update set website = coalesce(excluded.website, funders.website),
        summary = coalesce(excluded.summary, funders.summary), hq_country = coalesce(excluded.hq_country, funders.hq_country),
        invests_in = (select array(select distinct unnest(funders.invests_in || excluded.invests_in))),
        sectors = (select array(select distinct unnest(funders.sectors || excluded.sectors))),
        registry_ids = funders.registry_ids || excluded.registry_ids, last_verified_at = now(), updated_at = now()
     returning id`,
    [slugify(f.name), f.name, f.category, f.website ?? null, f.summary ?? null, f.hqCountry ?? null,
     f.investsIn ?? [], f.sectors ?? [], JSON.stringify(f.registryIds ?? {})],
  );
  const id = r.rows[0].id;
  if (f.deal) {
    const usd = await toUsdGbp(q, f.deal.amount ?? null, f.deal.currency ?? null);
    await q.query(
      `insert into deals (funder_id, company_name, company_country, round, currency, amount, amount_usd, announced_on, source_id)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict do nothing`,
      [id, f.deal.companyName, f.deal.companyCountry ?? null, f.deal.round ?? null, f.deal.currency ?? null,
       f.deal.amount ?? null, usd.usd, f.deal.announcedOn ?? null, sourceId],
    );
  }
  await recordFact(q, { entityType: "funder", entityId: id, field: "name", value: f.name, sourceId, confidence: 0.9, extractedBy: "api" });
  return id;
}

export function saveRecord(q: Queryable, rec: ReaderRecord, provider: string): Promise<string> {
  return rec.kind === "programme" ? saveProgramme(q, rec, provider) : saveFunder(q, rec, provider);
}

/** Saves one offer Claude found on a page, with its quotes as facts and its contact routes. */
export async function saveOffer(
  q: Queryable,
  offer: import("./extract").ExtractedOffer,
  pageUrl: string,
  sourceId: number,
  model: string,
): Promise<string> {
  const isoCodes = (xs: string[]) => xs.map((x) => x.trim().toUpperCase()).filter((x) => /^[A-Z]{2}$|^(EU|AFRICA|MENA|GLOBAL|ASIA|LATAM)$/.test(x));
  let entityType: "programme" | "funder";
  let id: string;
  if (offer.kind === "programme") {
    entityType = "programme";
    const deadline = offer.deadline && /^\d{4}-\d{2}-\d{2}$/.test(offer.deadline) ? offer.deadline : undefined;
    id = await saveProgramme(q, {
      kind: "programme",
      sourceKey: `${new URL(pageUrl).hostname}-${offer.name}`,
      title: offer.name,
      category: offer.category as ProgrammeRecord["category"],
      funderName: offer.funder_name ?? undefined,
      url: pageUrl,
      summary: offer.summary,
      eligibility: offer.who_can_apply ?? offer.how_to_apply ?? undefined,
      investsIn: isoCodes(offer.countries),
      impactMarkets: isoCodes(offer.impact_markets),
      sectors: offer.sectors.map((s) => s.toLowerCase()),
      currency: offer.currency ?? undefined,
      amountMin: offer.amount_min ?? undefined,
      amountMax: offer.amount_max ?? undefined,
      equityTaken: offer.equity_taken ?? undefined,
      deadline,
      rolling: offer.rolling,
      relocateTo: isoCodes(offer.relocate_to ?? []).filter((c) => c.length === 2),
      visaSupport: offer.visa_support ?? undefined,
      recurs: offer.recurs?.trim() || undefined,
      // A grant only universities or councils can apply for is kept, but not shown to founders.
      status: deadline && deadline < new Date().toISOString().slice(0, 10) ? "closed"
        : offer.open_to_startups === false ? "unknown"
        : offer.applications === "not_open_yet" ? "upcoming"
        : offer.applications === "closed" && !deadline && !offer.rolling ? "closed" : "open",
    }, "web");
  } else {
    entityType = "funder";
    id = await saveFunder(q, {
      kind: "funder",
      sourceKey: offer.name,
      name: offer.name,
      category: offer.category as FunderRecord["category"],
      website: new URL(pageUrl).origin,
      summary: offer.summary,
      investsIn: isoCodes(offer.countries),
      sectors: offer.sectors.map((s) => s.toLowerCase()),
      url: pageUrl,
    }, "web");
    const min = await toUsdGbp(q, offer.amount_min, offer.currency);
    const max = await toUsdGbp(q, offer.amount_max, offer.currency);
    await q.query(
      `update funders set stages = $2, cheque_currency = coalesce($3, cheque_currency), cheque_min = coalesce($4, cheque_min),
         cheque_max = coalesce($5, cheque_max), cheque_min_usd = coalesce($6, cheque_min_usd), cheque_max_usd = coalesce($7, cheque_max_usd),
         cheque_min_gbp = coalesce($8, cheque_min_gbp), cheque_max_gbp = coalesce($9, cheque_max_gbp),
         how_to_apply = coalesce($10, how_to_apply), impact_markets = $11 where id = $1`,
      [id, offer.stages, offer.currency, offer.amount_min, offer.amount_max, min.usd, max.usd, min.gbp, max.gbp, offer.how_to_apply, isoCodes(offer.impact_markets)],
    );
  }
  for (const ev of offer.evidence.slice(0, 12)) {
    if (ev.field === "cares_about" || ev.field === "past_winners") continue; // saved below
    const value = (offer as Record<string, unknown>)[ev.field] ?? ev.quote;
    await recordFact(q, { entityType, entityId: id, field: ev.field, value, sourceId, quote: ev.quote, confidence: 0.7, extractedBy: model });
  }
  // What the funder cares about and who it backed before, for judging fit.
  for (const [field, value] of [["cares_about", offer.cares_about], ["past_winners", offer.past_winners.length ? offer.past_winners.slice(0, 8) : null]] as const) {
    if (value) await recordFact(q, { entityType, entityId: id, field, value, sourceId, quote: offer.evidence.find((e) => e.field === field)?.quote, confidence: 0.7, extractedBy: model });
  }
  for (const c of offer.contact.slice(0, 5)) {
    await q.query(
      `insert into contact_routes (funder_id, kind, value, consent_note, source_id, verified_at)
       select fid, $2, $3, 'published on the funder''s own page', $4, now()
       from (select coalesce((select funder_id from programmes where id::text = $1), (select id from funders where id::text = $1)) as fid) f
       where fid is not null
       on conflict do nothing`,
      [id, c.kind, c.value.slice(0, 500), sourceId],
    );
  }
  return id;
}
