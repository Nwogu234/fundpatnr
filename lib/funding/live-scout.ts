/**
 * A founder's own deep search, run when they open Who fits or press Search again.
 *
 *   1. Claude reads the founder's story and plans 20 to 28 searches across many kinds of
 *      money: investors who already backed companies like theirs (found through deal
 *      news), funds and angels with a thesis in their niche, corporate venture arms,
 *      sector and government grants, industry bodies, competitions, accelerators,
 *      regional money and overlooked sources.
 *   2. The search runs in rounds of a few searches each, so results appear within a
 *      minute and keep growing while the founder is on the page. Whatever is left when
 *      they leave, the nightly gardener finishes.
 *   3. Every page is read once (Claude Haiku), everything on it is saved to the funding
 *      database, and each funder or programme is linked to the founder with the reason
 *      it fits them and the page that says so.
 *
 * Search results are cached by query for a week, so founders in the same niche share
 * one paid search. Each founder has a daily search allowance.
 */
import { allowanceKeyFor } from "../businesses";
import { createHash } from "node:crypto";
import { z } from "zod";
import { ask } from "../ai";
import { detectSectors } from "../briefing";
import type { Intake } from "../types";
import { moveCodesFor, placesFor } from "./candidates";
import type { Queryable } from "./db";
import { takeProviderCall } from "./db";
import { harvestPage } from "./harvest";
import { PREFER_OFFICIAL } from "./search/exa";
import { routedSearch } from "./search/router";
import type { SearchHit } from "./search/types";

/** Every search result is saved; one is reused for this long before searching again. */
export const CACHE_DAYS = 30;
/** Searches per round, and pages read per search. */
const SEARCHES_PER_ROUND = 4;
const PAGES_PER_SEARCH = 3;
/** Each founder's searches per day. The shared free allowance (about 120 a day) caps this too. */
export const FOUNDER_DAILY_SEARCHES = { free: 30, pro: 90 } as const;
/** Sites that rarely state terms a founder can act on. */
const SKIP_HOSTS = /(^|\.)(linkedin\.com|facebook\.com|x\.com|twitter\.com|instagram\.com|youtube\.com|tiktok\.com|reddit\.com|quora\.com|pinterest\.com|wikipedia\.org)$/i;

export const LANES = {
  deal_news: "Backed a company like yours",
  thesis_investors: "Invests in your space",
  corporate_venture: "Corporate venture arm in your industry",
  sector_grants: "Grant for your sector",
  government_innovation: "Government innovation funding",
  industry_bodies: "Industry body or association",
  competitions: "Competition or prize",
  accelerators: "Accelerator for your space",
  regional: "Money for founders where you are",
  overlooked: "Overlooked money most founders miss",
} as const;
export type Lane = keyof typeof LANES;
const LANE_IDS = Object.keys(LANES) as [Lane, ...Lane[]];

export type PlannedSearch = { lane: Lane; query: string; objective: string };
export type ScoutState = {
  niche: string | null;
  tags: string[];
  planned: number;
  done: number;
  searches: number;
  pages: number;
  found: number;
};

const COUNTRY_NAMES: Record<string, string> = {
  GB: "the United Kingdom", US: "the United States", NG: "Nigeria", SA: "Saudi Arabia", KE: "Kenya", ZA: "South Africa",
  GH: "Ghana", EG: "Egypt", AE: "the UAE", IN: "India", CA: "Canada", IE: "Ireland", DE: "Germany", FR: "France",
};
const STAGE_WORDS: Record<string, string> = { idea: "idea-stage", prototype: "pre-seed", live: "pre-seed", revenue: "seed" };

function placeWords(intake: Intake): string {
  const codes = placesFor(intake).filter((c) => COUNTRY_NAMES[c]);
  if (codes.length) return COUNTRY_NAMES[codes[0]];
  return (intake.location ?? "").trim().slice(0, 60) || "any country";
}

/** A key for "the same founder profile", so a changed story gets a new plan. */
export function profileKey(intake: Intake): string {
  const move = moveCodesFor(intake).sort().join(",");
  // Where they'd move only joins the key when set, so existing founders keep their saved judgements.
  const raw = [placesFor(intake).sort().join(","), (intake.building ?? "").trim().toLowerCase(), intake.stage, intake.status, ...(move ? [`move:${move}`] : [])].join("|");
  return createHash("sha256").update(raw).digest("hex").slice(0, 24);
}

/* ------------------------------------------------------------------ plan */

const PlanSchema = z.object({
  niche: z.string().describe("One line: what this founder builds and for whom, in the words an investor in this space would use"),
  tags: z.array(z.string()).describe("4 to 8 short lowercase words investors and funders use for this space, e.g. drones, uav, aerial-imaging, insurtech"),
  searches: z.array(z.object({
    lane: z.enum(LANE_IDS),
    query: z.string().describe("The web search, as a person would type it, naming the niche specifically"),
    objective: z.string().describe("Which pages should rank first, which to skip, and what facts to pull"),
  })).describe("20 to 28 searches"),
});

const PLAN_GUIDE = `Plan a deep web search that finds every source of money this founder could realistically get, the way a tireless fundraising researcher would over weeks. Be specific to their niche, not their broad sector: a drone hire marketplace needs drone, UAV and aerial-tech investors, not generic marketplace or fintech ones.

Cover these lanes, with 2 to 4 searches each:
- deal_news: news of startups in this niche raising pre-seed or seed money, so we can find the angels and funds who backed them (e.g. "drone startup raises seed round led by"). Mix the founder's country with global, and recent years.
- thesis_investors: angels, syndicates and funds that say they invest in this niche, or write and speak about it.
- corporate_venture: venture arms and innovation programmes of large companies in the industries this touches (e.g. aerospace, insurance, telecoms, energy).
- sector_grants: grants specific to this sector or technology.
- government_innovation: government, defence, space or research innovation funds and challenges relevant to this niche, in the founder's country and internationally where open to them.
- industry_bodies: trade associations, industry bodies and foundations in this niche that fund, award or connect founders.
- competitions: pitch competitions, prizes and challenges this founder could enter.
- accelerators: accelerators and incubators focused on this niche or industry.
- regional: money for founders in their city, region or country, and for their background where relevant.
- overlooked: money most founders miss: university and alumni funds, diaspora and impact funds, revenue-based finance, innovation vouchers, R&D tax credits and similar.

Write each search as a person would type it. For pages that should be an official source (grants, government funds, programmes), start the search with "${PREFER_OFFICIAL}". Only plan searches; never invent funders.`;

/** Claude's plan for this founder, or rule-based searches if Claude isn't available. */
export async function planHunt(intake: Intake, story: string, avoid: string[] = []): Promise<{ niche: string | null; tags: string[]; searches: PlannedSearch[] }> {
  const prompt = `${PLAN_GUIDE}

<founder>
Building: ${intake.building}
Stage: ${intake.stage || "not given"}
Company status: ${intake.status || "not given"}
Based in: ${intake.location || "not given"}
Raising: about £${intake.ask || 50000}
First spend: ${intake.spend || "not given"}
${story ? `More of their story:\n${story.slice(0, 3000)}` : ""}
</founder>
${avoid.length ? `\nThese searches already ran, so plan different ones:\n${avoid.slice(-40).map((q) => `- ${q}`).join("\n")}` : ""}`;
  const out = await ask(PlanSchema, prompt, "low", 6000, 60_000);
  if (out && out.searches.length >= 6) {
    const tags = out.tags.map((t) => t.toLowerCase().trim()).filter(Boolean).slice(0, 8);
    return { niche: out.niche, tags, searches: interleave(out.searches.slice(0, 28)) };
  }
  return { niche: null, tags: [], searches: interleave(ruleSearches(intake)) };
}

/** Orders searches so each round covers different lanes, deal news first. */
function interleave(searches: PlannedSearch[]): PlannedSearch[] {
  const byLane = new Map<Lane, PlannedSearch[]>();
  for (const s of searches) byLane.set(s.lane, [...(byLane.get(s.lane) ?? []), s]);
  const lanes = [...byLane.keys()].sort((a, b) => (a === "deal_news" ? -1 : b === "deal_news" ? 1 : 0));
  const out: PlannedSearch[] = [];
  for (let i = 0; out.length < searches.length; i++) for (const l of lanes) { const s = byLane.get(l)![i]; if (s) out.push(s); }
  return out;
}

/** Searches written from the profile alone, when Claude isn't available. */
function ruleSearches(intake: Intake): PlannedSearch[] {
  const place = placeWords(intake);
  const tags = detectSectors(intake.building ?? "").filter((t) => t !== "generalist");
  const sector = tags.length ? tags.slice(0, 2).join(" ") : "early-stage";
  const stage = STAGE_WORDS[intake.stage] ?? "early-stage";
  const year = new Date().getUTCFullYear();
  return [
    { lane: "deal_news", query: `${sector} startup raises ${stage} round led by`, objective: `Find news of ${sector} startups raising ${stage} money that names the investors.` },
    { lane: "thesis_investors", query: `${stage} angel investors backing ${sector} startups in ${place}`, objective: `Find angels' and networks' own pages showing they back ${sector}; pull cheque size and how to pitch.` },
    { lane: "sector_grants", query: `${PREFER_OFFICIAL} ${sector} startup grants open for applications in ${place} ${year}`, objective: `Find official grant pages open to ${sector} founders in ${place}; pull amount, eligibility, deadline and link.` },
    { lane: "accelerators", query: `${PREFER_OFFICIAL} ${sector} accelerator applications open ${place} ${year}`, objective: `Find accelerators with open applications; pull investment, equity, deadline and link.` },
    { lane: "government_innovation", query: `${PREFER_OFFICIAL} government innovation funding for small ${sector} companies in ${place}`, objective: `Find official government funding schemes; pull amount, terms and how to apply.` },
    { lane: "competitions", query: `${PREFER_OFFICIAL} startup pitch competition ${year} prize money ${place}`, objective: `Find pitch competitions with open entries; pull prize, eligibility, deadline and link.` },
    { lane: "thesis_investors", query: `${stage} venture capital funds investing in ${sector} startups in ${place}`, objective: `Find funds' own sites that invest in ${sector} and take pitches; pull cheque size and pitch route.` },
    { lane: "regional", query: `${PREFER_OFFICIAL} start-up grants and loans for new businesses in ${intake.location || place}`, objective: `Find local and regional funding for new businesses; pull amount, eligibility and how to apply.` },
    { lane: "overlooked", query: `${PREFER_OFFICIAL} innovation vouchers and R&D funding for startups in ${place}`, objective: `Find little-known schemes that fund early R&D; pull amount and how to apply.` },
  ];
}

/* ---------------------------------------------------------------- search */

/** The same search typed differently ("Drone  Angels" vs "drone angels") is one search. */
export const searchKey = (query: string) => query.trim().toLowerCase().replace(/[“”"']/g, "").replace(/\s+/g, " ");

export async function cachedSearch(q: Queryable, req: { query: string; objective: string }, share = 1): Promise<{ hits: SearchHit[]; error?: string; cached?: boolean }> {
  const key = searchKey(req.query);
  const hit = await q.query<{ hits: SearchHit[] }>(
    `select hits from search_cache where query = $1 and created_at > now() - make_interval(days => $2)`,
    [key, CACHE_DAYS],
  );
  if (hit.rows[0]) return { hits: hit.rows[0].hits, cached: true };
  const { hits, provider, errors } = await routedSearch(q, req, share);
  if (!provider) return { hits: [], error: errors.join("; ") || "no search allowance left today" };
  await q.query(
    `insert into search_cache (query, provider, hits) values ($1, $2, $3)
     on conflict (query) do update set provider = excluded.provider, hits = excluded.hits, created_at = now()`,
    [key, provider, JSON.stringify(hits)],
  );
  return { hits };
}

/** The pages worth reading from a search, skipping social sites and PDFs. */
export function pickPages(hits: SearchHit[], n: number): string[] {
  const out: string[] = [];
  for (const h of hits) {
    if (out.length >= n) break;
    try {
      const u = new URL(h.url);
      if (SKIP_HOSTS.test(u.hostname) || /\.pdf$/i.test(u.pathname) || out.includes(u.href)) continue;
      out.push(u.href);
    } catch { /* skip bad URLs */ }
  }
  return out;
}

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), Math.max(0, ms)))]);
}

/** How many of today's web searches this founder has used, across all their businesses. Resets at midnight UTC. */
export async function searchAllowance(q: Queryable, workspaceId: string, plan: "free" | "pro", cap: number = FOUNDER_DAILY_SEARCHES[plan]): Promise<{ used: number; cap: number; proCap: number; plan: "free" | "pro" }> {
  const { rows } = await q.query<{ calls: number }>(`select calls from provider_usage where provider = $1 and day = current_date`, [await allowanceKeyFor(q, workspaceId)]);
  return { used: rows[0]?.calls ?? 0, cap, proCap: FOUNDER_DAILY_SEARCHES.pro, plan };
}

/* ----------------------------------------------------------------- state */

type Row = { profile_key: string; niche: string | null; tags: string[]; plan: PlannedSearch[]; next_index: number; searches: number; pages: number; found: number; planned_at: string };

export function stateOf(r: Row | undefined): ScoutState | null {
  if (!r) return null;
  return { niche: r.niche, tags: r.tags, planned: r.plan.length, done: Math.min(r.next_index, r.plan.length), searches: r.searches, pages: r.pages, found: r.found };
}

export async function loadScout(q: Queryable, workspaceId: string): Promise<Row | undefined> {
  const { rows } = await q.query<Row>(`select profile_key, niche, tags, plan, next_index, searches, pages, found, planned_at from founder_scouts where workspace_id = $1`, [workspaceId]);
  return rows[0];
}

/**
 * Makes sure the founder has a plan with searches left. A new or changed story gets a
 * new plan; `extend` adds a fresh set of searches once the current plan is used up.
 */
export async function ensurePlan(q: Queryable, workspaceId: string, intake: Intake, story: string, extend: boolean): Promise<Row> {
  const key = profileKey(intake);
  const cur = await loadScout(q, workspaceId);
  const exhausted = cur ? cur.next_index >= cur.plan.length : true;
  if (cur && cur.profile_key === key && (!exhausted || !extend)) return cur;
  const sameFounder = cur && cur.profile_key === key;
  const plan = await planHunt(intake, story, sameFounder ? cur.plan.map((s) => s.query) : []);
  if (sameFounder) {
    const { rows } = await q.query<Row>(
      `update founder_scouts set plan = plan || $2::jsonb, niche = coalesce($3, niche), tags = case when cardinality($4::text[]) > 0 then $4 else tags end, planned_at = now(), updated_at = now()
        where workspace_id = $1 returning profile_key, niche, tags, plan, next_index, searches, pages, found, planned_at`,
      [workspaceId, JSON.stringify(plan.searches), plan.niche, plan.tags],
    );
    return rows[0];
  }
  // A new founder story starts over, and drops links made for the old one.
  await q.query(`delete from scout_hits where workspace_id = $1`, [workspaceId]);
  const { rows } = await q.query<Row>(
    `insert into founder_scouts (workspace_id, profile_key, niche, tags, plan, next_index, searches, pages, found)
     values ($1, $2, $3, $4, $5, 0, 0, 0, 0)
     on conflict (workspace_id) do update set profile_key = excluded.profile_key, niche = excluded.niche, tags = excluded.tags,
       plan = excluded.plan, next_index = 0, searches = 0, pages = 0, found = 0, planned_at = now(), updated_at = now()
     returning profile_key, niche, tags, plan, next_index, searches, pages, found, planned_at`,
    [workspaceId, key, plan.niche, plan.tags, JSON.stringify(plan.searches)],
  );
  return rows[0];
}

/* ----------------------------------------------------------------- round */

export type RoundResult = { ran: number; pages: number; linked: number; problem?: string; limited?: boolean };

/**
 * Runs the next few searches in the founder's plan within `budgetMs`: search, read the
 * best pages, save everything and link it to the founder.
 */
export async function runRound(q: Queryable, workspaceId: string, dailyCap: number, budgetMs: number): Promise<RoundResult> {
  const stopAt = Date.now() + budgetMs;
  if (!process.env.ANTHROPIC_API_KEY) {
    return { ran: 0, pages: 0, linked: 0, problem: "Claude isn't connected on this server, so I can't read new pages yet. These are the matches already in the funding database." };
  }
  // Claim the next searches, so two open tabs don't run the same ones.
  const claimed = await q.query<{ plan: PlannedSearch[]; from_index: number }>(
    `with old as (select plan, next_index from founder_scouts where workspace_id = $1 for update)
     update founder_scouts f set next_index = least(old.next_index + $2, jsonb_array_length(old.plan)), updated_at = now()
       from old where f.workspace_id = $1
     returning old.plan, old.next_index as from_index`,
    [workspaceId, SEARCHES_PER_ROUND],
  );
  const row = claimed.rows[0];
  if (!row) return { ran: 0, pages: 0, linked: 0 };
  const asks = row.plan.slice(row.from_index, row.from_index + SEARCHES_PER_ROUND);
  if (!asks.length) return { ran: 0, pages: 0, linked: 0 };

  const allowanceKey = await allowanceKeyFor(q, workspaceId);
  let ran = 0;
  let outOfAllowance = false;
  let founderLimit = false;
  const results = await withTimeout(
    Promise.all(asks.map(async (a) => {
      const cached = await q.query(`select 1 from search_cache where query = $1 and created_at > now() - make_interval(days => $2)`, [searchKey(a.query), CACHE_DAYS]);
      if (!cached.rows.length && !(await takeProviderCall(q, allowanceKey, dailyCap))) { outOfAllowance = true; founderLimit = true; return { a, hits: [] as SearchHit[] }; }
      const r = await cachedSearch(q, a).catch((e) => ({ hits: [] as SearchHit[], error: (e as Error).message }));
      if (r.hits.length) ran++;
      else if ("error" in r && r.error) outOfAllowance = true;
      return { a, hits: r.hits };
    })),
    20_000,
    [] as { a: PlannedSearch; hits: SearchHit[] }[],
  );
  if (!results.length || (ran === 0 && outOfAllowance)) {
    // Give the searches back so the gardener can run them tonight.
    await q.query(`update founder_scouts set next_index = $2, updated_at = now() - interval '1 hour' where workspace_id = $1`, [workspaceId, row.from_index]);
    return founderLimit
      ? { ran: 0, pages: 0, linked: 0, limited: true }
      : { ran: 0, pages: 0, linked: 0, problem: "The shared web search allowance is used up for today, so I'll carry on searching for you tonight. Here's everything found so far." };
  }

  const pages = results.flatMap(({ a, hits }) => pickPages(hits, PAGES_PER_SEARCH).map((url) => ({ url, lane: LANES[a.lane] })));
  let read = 0;
  let linked = 0;
  await Promise.all(pages.map(async ({ url, lane }) => {
    const left = stopAt - Date.now();
    if (left < 4000) return;
    const r = await withTimeout(harvestPage(q, url, { workspaceId, lane }).catch(() => null), left, null);
    if (r?.read) read++;
    linked += r?.linked ?? 0;
  }));
  await q.query(
    `update founder_scouts set searches = searches + $2, pages = pages + $3, found = found + $4, updated_at = now() where workspace_id = $1`,
    [workspaceId, ran, read, linked],
  );
  return { ran, pages: read, linked };
}

/* ------------------------------------------------------------ database first */

/** With this many niche matches already in the database, opening Who fits doesn't search the web. */
export const ENOUGH_IN_DATABASE = 15;

/** Search patterns for a founder's niche words: "drones" also finds "drone delivery". */
function patterns(tags: string[]): string[] {
  return [...new Set(tags
    .map((t) => t.toLowerCase().replace(/[^a-z0-9 -]/g, "").trim())
    .filter((t) => t.length >= 3)
    .map((t) => `%${t.replace(/(ies|s)$/, (m) => (m === "ies" ? "y" : "")).replace(/[- ]+/g, "%")}%`))];
}

/**
 * Links everything already in the funding database that matches the founder's niche
 * (by sector, summary or title) to the founder, before any web search. Returns how many
 * niche matches the founder now has in total.
 */
export async function linkFromDatabase(q: Queryable, workspaceId: string, tags: string[]): Promise<number> {
  const pats = patterns(tags);
  if (pats.length) {
    await q.query(
      `insert into scout_hits (workspace_id, entity_type, entity_id, reasons, urls)
       select $1, t.type, t.id, array[t.reason], case when t.url is null then '{}'::text[] else array[t.url] end from (
         select 'funder' as type, f.id::text as id, f.website as url,
                case when exists (select 1 from deals d where d.funder_id = f.id)
                     then 'Has backed ' || coalesce((select string_agg(company_name, ', ') from (select company_name from deals where funder_id = f.id order by announced_on desc nulls last limit 2) d2), 'companies') || ' (already in our database)'
                     else 'Funds ' || coalesce((select s from unnest(f.sectors) s where s ilike any($2::text[]) limit 1), 'your niche') || ' (already in our database)' end as reason
           from funders f
          where f.status = 'active' and f.last_verified_at is not null
            and (exists (select 1 from unnest(f.sectors) s where s ilike any($2::text[])) or f.summary ilike any($2::text[])
                 or exists (select 1 from deals d where d.funder_id = f.id and d.sector ilike any($2::text[])))
         union all
         select 'programme', p.id::text, p.url,
                'Funds ' || coalesce((select s from unnest(p.sectors) s where s ilike any($2::text[]) limit 1), 'your niche') || ' (already in our database)'
           from programmes p
          where p.status in ('open', 'upcoming') and (p.deadline is null or p.deadline >= current_date)
            and (exists (select 1 from unnest(p.sectors) s where s ilike any($2::text[])) or p.summary ilike any($2::text[]) or p.title ilike any($2::text[]))
         limit 200
       ) t
       on conflict (workspace_id, entity_type, entity_id) do nothing`,
      [workspaceId, pats],
    );
  }
  const { rows } = await q.query<{ n: number }>(`select count(*)::int as n from scout_hits where workspace_id = $1`, [workspaceId]);
  return rows[0]?.n ?? 0;
}
