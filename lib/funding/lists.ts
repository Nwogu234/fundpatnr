/**
 * Lists that publish grants and calls founders can apply to, read once a week. A web search finds
 * whatever ranks well; these pages list what is open now, so they are where the specific,
 * less-known grants come from. Each list page is fetched, links that match the list's pattern are
 * queued to be read, and a page already queued once is left to the normal rechecks.
 */
import type { Queryable } from "./db";
import { enqueue } from "./db";
import { allowedByRobots } from "./reader";
import { USER_AGENT } from "./readers/types";

export type FundingList = {
  name: string;
  pages: string[];
  /** Matches one grant's address, or its path, anywhere in the page's source. */
  link: RegExp;
  skip?: RegExp;
};

const range = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i));

export const FUNDING_LISTS: FundingList[] = [
  { name: "Innovate UK competitions", pages: range(3, (i) => `https://apply-for-innovation-funding.service.gov.uk/competition/search?page=${i}`), link: /\/competition\/\d+\/overview(?:\/[0-9a-f-]{36})?/g },
  { name: "Innovate UK Business Connect", pages: range(5, (i) => `https://iuk-business-connect.org.uk/opportunities/?sf_paged=${i + 1}`), link: /https:\/\/iuk-business-connect\.org\.uk\/opportunities\/[a-z0-9-]+\//g },
  { name: "UK Find a Grant", pages: range(12, (i) => `https://find-government-grants.service.gov.uk/grants?skip=${i * 10}&limit=10&page=${i + 1}`), link: /\/grants\/[a-z0-9-]+-\d+(?=["?#])/g },
  { name: "GOV.UK business finance", pages: ["https://www.gov.uk/api/search.json?filter_format=business_finance_support_scheme&count=400&fields=link"], link: /\/business-finance-support\/[a-z0-9-]+/g },
  { name: "VC4A programmes", pages: range(4, (i) => (i ? `https://vc4a.com/programs/page/${i + 1}/` : "https://vc4a.com/programs/")), link: /https:\/\/vc4a\.com\/[a-z0-9-]+\/[a-z0-9-]*20\d\d[a-z0-9-]*\/|https:\/\/vc4a\.com\/[a-z0-9-]+\/[a-z0-9-]*(?:program|prize|challenge|accelerator|fund|facility|grant|award|competition)[a-z0-9-]*\//g, skip: /vc4a\.com\/(programs|page|blog|wp-[a-z]+|tag|category|help|academy)\// },
  { name: "Funds for Companies", pages: range(3, (i) => (i ? `https://fundsforcompanies.fundsforngos.org/page/${i + 1}/` : "https://fundsforcompanies.fundsforngos.org/")), link: /https:\/\/fundsforcompanies\.fundsforngos\.org\/(?:grant|awards-and-prizes|training-and-mentorship)\/[a-z0-9-]+\//g },
  { name: "Latin America calls", pages: ["https://ecosistemastartup.com/convocatorias/"], link: /https:\/\/ecosistemastartup\.com\/convocatorias\/[a-z0-9-]+\//g, skip: /\/convocatorias\/(page|feed)\// },
];

/** New pages queued from one list each time, so a long list doesn't push everything else back. */
const NEW_PER_DAY = 40;

/** Every grant address on a list, in page order. A page that can't be fetched is reported and skipped. */
export async function linksOn(list: FundingList): Promise<{ links: string[]; errors: string[] }> {
  const links = new Set<string>();
  const errors: string[] = [];
  for (const page of list.pages) {
    const base = new URL(page);
    if (!(await allowedByRobots(base))) { errors.push(`${base.pathname}: not allowed by robots.txt`); break; }
    try {
      const res = await fetch(base, { headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/json" }, signal: AbortSignal.timeout(15000) });
      if (!res.ok) { errors.push(`${page}: ${res.status}`); break; }
      const body = (await res.text()).replace(/\\\//g, "/");
      const before = links.size;
      for (const m of body.match(list.link) ?? []) if (!list.skip?.test(m)) links.add(new URL(m, base).href);
      if (links.size === before) break; // past the last page
    } catch (e) { errors.push(`${page}: ${(e as Error).message}`); break; }
  }
  return { links: [...links], errors };
}

export async function readList(q: Queryable, name: string): Promise<string> {
  const list = FUNDING_LISTS.find((l) => l.name === name);
  if (!list) return "no longer used";
  const { links, errors } = await linksOn(list);
  if (!links.length) throw new Error(`${name}: no grants found on the list${errors.length ? ` (${errors.join("; ")})` : ", its layout may have changed"}`);
  let added = 0;
  for (const url of links) {
    if (added >= NEW_PER_DAY) break;
    if (await enqueue(q, "read_page", { url }, { dedupeKey: `read:${url}`, priority: 30, once: true })) added++;
  }
  return `${links.length} grants listed, ${added} new ones queued${errors.length ? ` (${errors.join("; ")})` : ""}`;
}
