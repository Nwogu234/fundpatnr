/**
 * Live search for one founder, run when they open Who fits or press Search again.
 *
 *   1. Three searches written from the founder's profile (where they are, what they
 *      build, how far along), sent through the search router. Results are cached by
 *      query for a week, so founders with the same profile share one paid search.
 *   2. The best new pages are read (our own fetch, then Jina, then Firecrawl) and
 *      Claude Haiku pulls out the offers with the exact words that back them up.
 *   3. Every offer is saved to the funding database with its source page, so the
 *      next founder (and the nightly gardener) builds on it.
 *
 * Each step has a time budget, so the founder sees results in under a minute.
 */
import { createHash } from "node:crypto";
import { detectSectors } from "../briefing";
import type { Intake } from "../types";
import { placesFor } from "./candidates";
import type { Queryable } from "./db";
import { takeProviderCall, upsertSource } from "./db";
import { EXTRACT_MODEL, extractOffers } from "./extract";
import { saveOffer } from "./ingest";
import { readPage } from "./reader";
import { PREFER_OFFICIAL } from "./search/exa";
import { routedSearch } from "./search/router";
import type { SearchHit } from "./search/types";

/** Same daily Claude cap the gardener uses; live searches share it. */
const EXTRACT_DAILY_CAP = 400;
/** Pages read per live search. */
const PAGES_PER_SEARCH = 8;
/** A cached search is reused for this long. */
const CACHE_DAYS = 7;
/** A page read in the last few days is already in the database. */
const REREAD_DAYS = 5;
/** Sites that rarely state terms a founder can act on. */
const SKIP_HOSTS = /(^|\.)(linkedin\.com|facebook\.com|x\.com|twitter\.com|instagram\.com|youtube\.com|tiktok\.com|reddit\.com|quora\.com|pinterest\.com|wikipedia\.org)$/i;

const COUNTRY_NAMES: Record<string, string> = {
  GB: "the United Kingdom", US: "the United States", NG: "Nigeria", SA: "Saudi Arabia", KE: "Kenya", ZA: "South Africa",
  GH: "Ghana", EG: "Egypt", AE: "the UAE", IN: "India", CA: "Canada", IE: "Ireland", DE: "Germany", FR: "France",
};

const STAGE_WORDS: Record<string, string> = { idea: "idea-stage", prototype: "pre-seed", live: "pre-seed", revenue: "seed" };

export type LiveSearchResult = {
  ran: boolean;
  queries: string[];
  pagesRead: number;
  offersFound: number;
  /** Plain-English reason when nothing could be searched or read. */
  problem?: string;
};

/** Where the founder is, in words a search engine understands. */
function placeWords(intake: Intake): string {
  const codes = placesFor(intake).filter((c) => COUNTRY_NAMES[c]);
  if (codes.length) return COUNTRY_NAMES[codes[0]];
  const typed = (intake.location ?? "").trim().slice(0, 60);
  return typed || "any country";
}

function sectorWords(intake: Intake): string {
  const tags = detectSectors(intake.building ?? "").filter((t) => t !== "generalist");
  return tags.length ? tags.slice(0, 2).join(" ") : "early-stage";
}

/** A key for "the same founder profile", so repeat visits reuse the last search. */
export function profileKey(intake: Intake): string {
  const raw = [placesFor(intake).sort().join(","), sectorWords(intake), intake.stage, intake.status].join("|");
  return createHash("sha256").update(raw).digest("hex").slice(0, 24);
}

/**
 * The searches for this founder. `round` rotates the wording so pressing Search
 * again looks somewhere new instead of repeating the same three searches.
 */
export function searchesFor(intake: Intake, round: number): { query: string; objective: string }[] {
  const place = placeWords(intake);
  const sector = sectorWords(intake);
  const stage = STAGE_WORDS[intake.stage] ?? "early-stage";
  const year = new Date().getUTCFullYear();
  const grant = [
    { query: `${PREFER_OFFICIAL} ${sector} startup grants open for applications in ${place} ${year}`, objective: `Find official pages of grant programmes open now to ${stage} ${sector} founders in ${place}; skip news roundups and listicles; pull amount, who can apply, deadline and the application link.` },
    { query: `${PREFER_OFFICIAL} government innovation funding for small ${sector} companies in ${place}`, objective: `Find official government or development-bank funding schemes for ${sector} startups in ${place}; pull amount, terms, eligibility and how to apply.` },
    { query: `${PREFER_OFFICIAL} foundation or non-profit grants for ${sector} entrepreneurs in ${place}`, objective: `Find foundations and non-profits giving grants or prizes to ${sector} founders in ${place}; pull amount, eligibility, deadline and how to apply.` },
  ];
  const invest = [
    { query: `${stage} angel investors and angel networks backing ${sector} startups in ${place}`, objective: `Find angel networks' and angels' own pages showing they back ${stage} ${sector} companies from ${place}; skip listicles; pull cheque size, sectors, countries and how to pitch.` },
    { query: `${stage} venture capital funds investing in ${sector} startups in ${place} with an open pitch form`, objective: `Find ${stage} VC funds' own sites that invest in ${sector} companies from ${place} and take pitches; pull cheque size, stage, sectors, countries and the pitch route.` },
    { query: `micro VC and syndicates writing first cheques into ${sector} founders from ${place}`, objective: `Find small funds and syndicates that write first cheques to ${sector} founders from ${place}; pull cheque size, stage, countries and how to reach them.` },
  ];
  const programme = [
    { query: `${PREFER_OFFICIAL} ${sector} startup accelerator applications open ${place} ${year}`, objective: `Find accelerator programmes' own pages with applications open to ${sector} founders from ${place}; pull investment, equity taken, deadline and the application link.` },
    { query: `${PREFER_OFFICIAL} startup pitch competition ${year} ${sector} prize money ${place}`, objective: `Find pitch competitions with open entries for ${sector} founders from ${place}; pull prize amount, eligibility, deadline and entry link.` },
    { query: `${PREFER_OFFICIAL} pre-seed programme or fellowship with investment for founders in ${place} ${year}`, objective: `Find fellowships and pre-seed programmes that invest in founders from ${place}; pull investment, equity, deadline and how to apply.` },
  ];
  const r = Math.max(0, round) % 3;
  return [grant[r], invest[r], programme[r]];
}

async function cachedSearch(q: Queryable, req: { query: string; objective: string }): Promise<{ hits: SearchHit[]; error?: string }> {
  const hit = await q.query<{ hits: SearchHit[] }>(
    `select hits from search_cache where query = $1 and created_at > now() - make_interval(days => $2)`,
    [req.query, CACHE_DAYS],
  );
  if (hit.rows[0]) return { hits: hit.rows[0].hits };
  const { hits, provider, errors } = await routedSearch(q, req);
  if (!provider) return { hits: [], error: errors.join("; ") || "no search allowance left today" };
  await q.query(
    `insert into search_cache (query, provider, hits) values ($1, $2, $3)
     on conflict (query) do update set provider = excluded.provider, hits = excluded.hits, created_at = now()`,
    [req.query, provider, JSON.stringify(hits)],
  );
  return { hits };
}

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

/** Reads one page and saves its offers. Returns how many offers it saved. */
async function readAndSave(q: Queryable, url: string): Promise<number> {
  const page = await readPage(q, url);
  if (!page) return 0;
  const hash = createHash("sha256").update(page.text).digest("hex");
  const sourceId = await upsertSource(q, { url, kind: "web", provider: page.via, httpStatus: 200, contentHash: hash });
  if (!(await takeProviderCall(q, "claude_extract", EXTRACT_DAILY_CAP))) return 0;
  const offers = await extractOffers(url, page.text);
  if (!offers) return 0;
  let saved = 0;
  for (const o of offers.slice(0, 10)) {
    try { await saveOffer(q, o, url, sourceId, EXTRACT_MODEL); saved++; }
    catch (e) { console.error("live search: saving an offer failed", (e as Error).message); }
  }
  return saved;
}

/** Runs the live search for one founder within `budgetMs`. */
export async function liveSearch(q: Queryable, intake: Intake, round: number, budgetMs = 50_000): Promise<LiveSearchResult> {
  const stopAt = Date.now() + budgetMs;
  const asks = searchesFor(intake, round);
  const queries = asks.map((a) => a.query);
  if (!process.env.ANTHROPIC_API_KEY) {
    return { ran: false, queries, pagesRead: 0, offersFound: 0, problem: "Claude isn't connected on this server, so I can't read new pages yet. These are the matches already in the funding database." };
  }

  const searches = await withTimeout(Promise.all(asks.map((a) => cachedSearch(q, a).catch((e) => ({ hits: [] as SearchHit[], error: (e as Error).message })))), 20_000, []);
  const hits = searches.flatMap((s) => s.hits);
  if (!hits.length) {
    const err = searches.map((s) => s.error).filter(Boolean)[0];
    return { ran: false, queries, pagesRead: 0, offersFound: 0, problem: err ? "The search providers have used today's free allowance, so I couldn't search the web just now. These are the matches already in the funding database." : "The web search came back empty this time." };
  }

  // Interleave the three searches so one kind of funding doesn't crowd out the others.
  const byQuery = searches.map((s) => s.hits);
  const ordered: string[] = [];
  for (let i = 0; i < 10; i++) for (const list of byQuery) if (list[i]) ordered.push(list[i].url);
  const fresh: string[] = [];
  for (const url of ordered) {
    if (fresh.length >= PAGES_PER_SEARCH * 2) break;
    try {
      const u = new URL(url);
      if (SKIP_HOSTS.test(u.hostname) || /\.pdf$/i.test(u.pathname) || fresh.includes(u.href)) continue;
      fresh.push(u.href);
    } catch { /* skip bad URLs */ }
  }
  const recent = await q.query<{ url: string }>(
    `select url from sources where url = any($1) and fetched_at > now() - make_interval(days => $2)`,
    [fresh, REREAD_DAYS],
  );
  const seen = new Set(recent.rows.map((r) => r.url));
  const toRead = fresh.filter((u) => !seen.has(u)).slice(0, PAGES_PER_SEARCH);

  let pagesRead = 0;
  let offersFound = 0;
  await Promise.all(
    toRead.map(async (url) => {
      const left = stopAt - Date.now();
      if (left < 5000) return;
      const n = await withTimeout(readAndSave(q, url).catch(() => 0), left, 0);
      pagesRead++;
      offersFound += n;
    }),
  );
  return { ran: true, queries, pagesRead, offersFound };
}
