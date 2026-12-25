import "server-only";
import { isAdminEmail } from "./auth";
import { OWNED_BUSINESSES } from "./businesses";
import type { Queryable } from "./funding/db";
import { placesForCountry } from "./funding/candidates";
import type { Heard } from "./origins";

/**
 * What founders' activity adds up to: where they come from, what gets decks written, money applied
 * for, which funders answer, and where funding is thin. Like the rest of the admin area, it only
 * uses whether something was done, never what a founder wrote. Admins' own accounts are left out,
 * and a founder with several businesses counts once.
 */

/** Below this many founders, a comparison is luck, so the page says so instead of showing one. */
export const ENOUGH = 10;
const SMALLEST_GROUP = 3;
/** No answer this long after sending counts as gone quiet. */
export const QUIET_DAYS = 21;

const arr = (path: string) => `(case when jsonb_typeof(${path}) = 'array' then ${path} else '[]'::jsonb end)`;

async function adminIds(q: Queryable): Promise<number[]> {
  const { rows } = await q.query<{ id: number; email: string | null }>(`select id, email from users`);
  return rows.filter((u) => isAdminEmail(u.email)).map((u) => u.id);
}

/* ------------------------------------------------- where from, decks, money */

export type DeckHelp = { id: DeckSign; withIt: { of: number; wrote: number }; without: { of: number; wrote: number } };
const SIGNS = ["story", "profile", "matches", "help"] as const;
export type DeckSign = (typeof SIGNS)[number];

export type Insights = {
  founders: number;
  heard: { answer: Heard; n: number }[];
  countries: { country: string; n: number }[];
  /** Founders who opened the pitch page, had a deck written, and asked for changes to it. */
  deck: { opened: number; written: number; reworked: number; signs: DeckHelp[]; enough: boolean };
  money: { applications: number; founders: number; gbp: number; unknown: number; replies: number };
};

export async function loadInsights(q: Queryable): Promise<Insights> {
  const admins = await adminIds(q);
  const [heard, countries, decks, money] = await Promise.all([
    q.query<{ answer: Heard; n: string }>(
      `select answer, count(*) as n from heard_from where answer <> 'skipped' and not (user_id = any($1::int[])) group by answer order by n desc`, [admins]),
    q.query<{ country: string; n: string }>(
      `select country, count(*) as n from founder_countries_seen where not (user_id = any($1::int[])) group by country order by n desc, country`, [admins]),
    q.query<{ opened: boolean; written: boolean; reworked: boolean } & Record<DeckSign, boolean>>(
      `select bool_or(opened) as opened, bool_or(written) as written, bool_or(reworked) as reworked, bool_or(story) as story, bool_or(profile) as profile, bool_or(matches) as matches, bool_or(help) as help
         from (select w.owner, jsonb_typeof(w.data->'slides') = 'array' as opened,
              exists (select 1 from jsonb_array_elements(${arr("w.data->'slides'")}) s where s->>'by' = 'ai')
                or exists (select 1 from ai_runs r where r.workspace_id = w.id and r.kind = 'pitch_deck' and r.ok) as written,
              exists (select 1 from ai_runs r where r.workspace_id = w.id and r.kind = 'pitch_redesign' and r.ok) as reworked,
              (select count(*) from jsonb_each_text(case when jsonb_typeof(w.data->'pitchFacts') = 'object' then w.data->'pitchFacts' else '{}'::jsonb end) f where f.value <> '') >= 3 as story,
              coalesce(w.data->'profile'->>'foundAt', '') <> '' as profile,
              jsonb_array_length(${arr("w.data->'targets'")}) > 0 as matches,
              exists (select 1 from ai_runs r where r.workspace_id = w.id and r.kind like 'help:%' and r.ok) as help
         from ${OWNED_BUSINESSES} w where not (w.owner = any($1::int[]))) each_business group by owner`, [admins]),
    q.query<{ applications: string; founders: string; gbp: string | null; unknown: string; replies: string }>(
      `with apps as (
         select w.owner as user_id, a->>'targetId' as target, a->>'url' as url
           from ${OWNED_BUSINESSES} w cross join lateral jsonb_array_elements(${arr("w.data->'applications'")}) a
          where a->>'status' = 'submitted' and not (w.owner = any($1::int[]))),
       priced as (
         select apps.user_id, (select p.amount_max_gbp from programmes p
                                where 'programme-' || p.id = apps.target or (coalesce(apps.url, '') <> '' and p.url = apps.url)
                                order by ('programme-' || p.id = apps.target) desc limit 1) as gbp from apps)
       select count(*) as applications, count(distinct user_id) as founders, sum(gbp) as gbp, count(*) filter (where gbp is null) as unknown,
              (select count(*) from outreach_items o join ${OWNED_BUSINESSES} w on w.id = o.workspace_id
                where o.status = 'Reply / Meeting' and coalesce(o.reply->>'label', '') <> 'auto_reply' and not (w.owner = any($1::int[]))) as replies
         from priced`, [admins]),
  ]);
  const opened = decks.rows.filter((d) => d.opened || d.written);
  const tally = (rows: typeof opened) => ({ of: rows.length, wrote: rows.filter((r) => r.written).length });
  const m = money.rows[0];
  return {
    founders: decks.rows.length,
    heard: heard.rows.map((r) => ({ answer: r.answer, n: Number(r.n) })),
    countries: countries.rows.map((r) => ({ country: r.country, n: Number(r.n) })),
    deck: {
      opened: opened.length,
      written: opened.filter((d) => d.written).length,
      reworked: opened.filter((d) => d.reworked).length,
      enough: opened.length >= ENOUGH,
      signs: opened.length < ENOUGH ? [] : SIGNS
        .map((id) => ({ id, withIt: tally(opened.filter((d) => d[id])), without: tally(opened.filter((d) => !d[id])) }))
        .filter((s) => s.withIt.of >= SMALLEST_GROUP && s.without.of >= SMALLEST_GROUP),
    },
    money: { applications: Number(m.applications), founders: Number(m.founders), gbp: Number(m.gbp ?? 0), unknown: Number(m.unknown), replies: Number(m.replies) },
  };
}

/* ----------------------------------------------- funder scorecard and gaps */

export type FunderScore = { name: string; sent: number; replied: number; keen: number; quiet: number; deals: number; lastDeal: string | null };
export type FunderPage = {
  scores: FunderScore[];
  /** Open programmes a founder in each country could apply to, fewest first. */
  byCountry: { country: string; founders: number; open: number }[];
  bySector: { sector: string; founders: number; open: number }[];
};

export async function loadFunders(q: Queryable): Promise<FunderPage> {
  const admins = await adminIds(q);
  const [scores, countries, sectors] = await Promise.all([
    q.query<{ name: string; sent: string; replied: string; keen: string; quiet: string; deals: string; last: string | null }>(
      `with sent as (
         select coalesce(nullif(trim(o.target_org), ''), trim(o.target_name)) as name,
                o.status = 'Reply / Meeting' and coalesce(o.reply->>'label', '') <> 'auto_reply' as replied,
                coalesce(o.reply->>'label', '') in ('interested', 'meeting') as keen, o.updated_at
           from outreach_items o join ${OWNED_BUSINESSES} w on w.id = o.workspace_id
          where o.status in ('Sent / Applied', 'Reply / Meeting') and not (w.owner = any($1::int[]))),
       scored as (
         select lower(name) as key, min(name) as name, count(*) as sent, count(*) filter (where replied) as replied, count(*) filter (where keen) as keen,
                count(*) filter (where not replied and updated_at < now() - make_interval(days => $2)) as quiet
           from sent where coalesce(name, '') <> '' group by lower(name))
       select s.name, s.sent, s.replied, s.keen, s.quiet, count(d.id) as deals, max(d.announced_on)::text as last
         from scored s left join funders f on lower(f.name) = s.key left join deals d on d.funder_id = f.id
        group by s.key, s.name, s.sent, s.replied, s.keen, s.quiet
        order by s.replied::float / s.sent desc, s.sent desc limit 100`, [admins, QUIET_DAYS]),
    q.query<{ country: string; n: string }>(
      `select country, count(*) as n from founder_countries_seen where not (user_id = any($1::int[])) group by country`, [admins]),
    q.query<{ sector: string; founders: string; open: string }>(
      `select t.sector, count(distinct w.owner) as founders,
              (select count(*) from programmes p where p.status = 'open' and (p.deadline is null or p.deadline >= current_date) and t.sector = any(p.sectors)) as open
         from ${OWNED_BUSINESSES} w cross join lateral jsonb_array_elements_text(${arr("w.data->'briefing'->'sectorTags'")}) t(sector)
        where t.sector not in ('any', 'generalist') and not (w.owner = any($1::int[])) group by t.sector order by open, founders desc limit 12`, [admins]),
  ]);
  const byCountry = await Promise.all(countries.rows.map(async (c) => {
    const { rows } = await q.query<{ open: string }>(
      `select count(*) as open from programmes where status = 'open' and (deadline is null or deadline >= current_date) and (cardinality(invests_in) = 0 or invests_in && $1::text[])`,
      [placesForCountry(c.country)]);
    return { country: c.country, founders: Number(c.n), open: Number(rows[0].open) };
  }));
  return {
    scores: scores.rows.map((s) => ({ name: s.name, sent: Number(s.sent), replied: Number(s.replied), keen: Number(s.keen), quiet: Number(s.quiet), deals: Number(s.deals), lastDeal: s.last })),
    byCountry: byCountry.sort((a, b) => a.open - b.open || b.founders - a.founders),
    bySector: sectors.rows.map((s) => ({ sector: s.sector, founders: Number(s.founders), open: Number(s.open) })),
  };
}
