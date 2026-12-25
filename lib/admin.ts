import "server-only";
import { isAdminEmail } from "./auth";
import { OWNED_BUSINESSES } from "./businesses";
import { spending, type ClaudeWork, type Spending } from "./claude-usage";
import type { Queryable } from "./funding/db";
import { findProblems, type Problem } from "./funding/health";
import { SEARCH_ORDER } from "./funding/search/router";

/**
 * What the admin area shows. Founders' answers, drafts and documents stay private, even here:
 * these queries only ever ask whether something exists, never what it says.
 */

/* ------------------------------------------------------------- morning brief */

export type NewFunding = { title: string; org: string | null; url: string | null; deadline: string | null };
export type Brief = {
  problems: Problem[];
  newCount: number;
  newFunding: NewFunding[];
  openCount: number;
  muse: { cameIn: number; added: number; known: number; leftOut: number };
  founders: { total: number; joinedThisWeek: number; activeThisWeek: number };
  costToday: number;
  lastWork: string | null;
};

export async function loadBrief(q: Queryable): Promise<Brief> {
  const [problems, fresh, muse, founders, rest] = await Promise.all([
    findProblems(q),
    q.query<NewFunding & { total: string }>(
      `select p.title, f.name as org, p.url, p.deadline::text as deadline, count(*) over () as total
         from programmes p left join funders f on f.id = p.funder_id
        where p.created_at > now() - interval '24 hours' and p.status in ('open', 'upcoming') and (p.deadline is null or p.deadline >= current_date)
        order by p.amount_max_gbp desc nulls last, p.created_at desc limit 6`),
    q.query<{ status: string; n: string }>(`select status, count(*) as n from social_leads where created_at > now() - interval '24 hours' group by status`),
    founderRows(q).then((all) => all.filter((f) => !f.you)),
    q.query<{ open: string; cost: string; last: Date | null }>(
      `select (select count(*) from programmes where status = 'open' and (deadline is null or deadline >= current_date)) as open,
              (select coalesce(sum(cost_usd), 0) from claude_usage where day = current_date) as cost,
              (select max(done_at) from work_queue) as last`),
  ]);
  const by = new Map(muse.rows.map((r) => [r.status, Number(r.n)]));
  const week = Date.now() - 7 * 86_400_000;
  return {
    problems,
    newCount: Number(fresh.rows[0]?.total ?? 0),
    newFunding: fresh.rows.map(({ title, org, url, deadline }) => ({ title, org, url, deadline })),
    openCount: Number(rest.rows[0].open),
    muse: {
      cameIn: [...by.values()].reduce((a, b) => a + b, 0),
      added: by.get("added") ?? 0,
      known: by.get("known") ?? 0,
      leftOut: by.get("nothing") ?? 0,
    },
    founders: {
      total: founders.length,
      joinedThisWeek: founders.filter((f) => Date.parse(f.joined) > week).length,
      activeThisWeek: founders.filter((f) => Date.parse(f.lastSeen) > week).length,
    },
    costToday: Number(rest.rows[0].cost),
    lastWork: rest.rows[0].last?.toISOString() ?? null,
  };
}

/* -------------------------------------------------------------------- costs */

export type Costs = {
  mode: Spending;
  today: number; week: number; month: number;
  gbpPerUsd: number;
  /** The first day costs were recorded. Null before the first call. */
  since: string | null;
  days: { day: string; usd: number }[];
  work: { work: ClaudeWork; calls: number; usd: number }[];
  searches: { name: string; used: number; cap: number }[];
};

export async function loadCosts(q: Queryable): Promise<Costs> {
  const [mode, days, work, used, extra] = await Promise.all([
    spending(),
    q.query<{ day: string; usd: string }>(
      `select d::date::text as day, coalesce(sum(u.cost_usd), 0) as usd from generate_series(current_date - 13, current_date, interval '1 day') d
         left join claude_usage u on u.day = d::date group by d order by d`),
    q.query<{ work: ClaudeWork; calls: string; usd: string }>(
      `select feature as work, sum(calls) as calls, sum(cost_usd) as usd from claude_usage where day >= date_trunc('month', current_date) group by feature order by usd desc`),
    q.query<{ provider: string; calls: number }>(`select provider, calls from provider_usage where day = current_date`),
    q.query<{ since: string | null; gbp: string | null; week: string }>(
      `select (select min(day)::text from claude_usage) as since, (select per_usd from fx_rates where currency = 'GBP') as gbp,
              (select coalesce(sum(cost_usd), 0) from claude_usage where day > current_date - 7) as week`),
  ]);
  const calls = new Map(used.rows.map((r) => [r.provider, r.calls]));
  const x = extra.rows[0];
  return {
    mode,
    today: Number(days.rows.at(-1)?.usd ?? 0),
    week: Number(x.week),
    month: work.rows.reduce((a, r) => a + Number(r.usd), 0),
    gbpPerUsd: Number(x.gbp ?? 0.76),
    since: x.since,
    days: days.rows.map((r) => ({ day: r.day, usd: Number(r.usd) })),
    work: work.rows.map((r) => ({ work: r.work, calls: Number(r.calls), usd: Number(r.usd) })),
    searches: SEARCH_ORDER.map(({ provider, dailyCap }) => ({ name: provider.name, used: calls.get(provider.name) ?? 0, cap: dailyCap })),
  };
}

/* ----------------------------------------------------------------- founders */

/** The steps a founder goes through, in the usual order. */
export const STEPS = ["story", "plan", "matches", "deck", "apply", "sent", "reply"] as const;
export type Step = (typeof STEPS)[number];
export type Founder = { email: string; you: boolean; plan: "free" | "pro"; joined: string; lastSeen: string; done: Step[]; next: Step | null; quietDays: number };
export type Founders = { list: Founder[]; reached: Record<Step, number>; neverSignedIn: number };

const has = (path: string) => `(case when jsonb_typeof(${path}) = 'array' then jsonb_array_length(${path}) else 0 end) > 0`;

/** The pitch page fills in a starter outline by itself, so a deck only counts once Claude has written it. */
const DECK_WRITTEN = `(case when jsonb_typeof(w.data->'slides') = 'array' then exists (select 1 from jsonb_array_elements(w.data->'slides') s where s->>'by' = 'ai') else false end)`;

/** One row per person: a founder with several businesses has reached a step if any of them has. */
async function founderRows(q: Queryable): Promise<Founder[]> {
  const { rows } = await q.query<{ email: string; tier: "free" | "pro"; joined: Date; seen: Date } & Record<Step, boolean>>(
    `select u.email, max(w.plan) filter (where w.parent_id is null) as tier, min(w.created_at) as joined, max(w.updated_at) as seen,
            bool_or(coalesce(w.data->'intake'->>'building', '') <> '') as story,
            bool_or(coalesce(jsonb_typeof(w.data->'briefing'), 'null') = 'object') as plan,
            bool_or(${has("w.data->'targets'")}) as matches, bool_or(${DECK_WRITTEN}) as deck, bool_or(${has("w.data->'applications'")}) as apply,
            bool_or(exists (select 1 from outreach_items o where o.workspace_id = w.id and o.status in ('Sent / Applied', 'Reply / Meeting'))
              or (case when jsonb_typeof(w.data->'applications') = 'array' then exists (select 1 from jsonb_array_elements(w.data->'applications') a where a->>'status' = 'submitted') else false end)) as sent,
            bool_or(exists (select 1 from outreach_items o where o.workspace_id = w.id and o.status = 'Reply / Meeting')) as reply
       from ${OWNED_BUSINESSES} w join users u on u.id = w.owner group by u.id, u.email order by seen desc limit 1000`);
  return rows.map((r) => {
    const you = isAdminEmail(r.email);
    return {
      email: r.email, you, plan: you ? "pro" : r.tier, joined: r.joined.toISOString(), lastSeen: r.seen.toISOString(),
      done: STEPS.filter((s) => r[s]), next: STEPS.find((s) => !r[s]) ?? null,
      quietDays: Math.floor((Date.now() - r.seen.getTime()) / 86_400_000),
    };
  });
}

/** Every founder and how far they got. Counts leave out the admins, who are only testing. */
export async function loadFounders(q: Queryable): Promise<Founders> {
  const [list, waiting] = await Promise.all([
    founderRows(q),
    q.query<{ n: string }>(`select count(distinct v.identifier) as n from verification_token v where not exists (select 1 from users u where lower(u.email) = lower(v.identifier))`),
  ]);
  const real = list.filter((f) => !f.you);
  return {
    list,
    reached: Object.fromEntries(STEPS.map((s) => [s, real.filter((f) => f.done.includes(s)).length])) as Record<Step, number>,
    neverSignedIn: Number(waiting.rows[0].n),
  };
}
