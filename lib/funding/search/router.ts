/**
 * Sends each search to the first provider that has a key and free allowance
 * left today, falling through to the next one on errors. Daily caps are set
 * well inside each free plan (monthly allowance spread over 30 days).
 */
import { spending } from "../../claude-usage";
import type { Queryable } from "../db";
import { takeProviderCall } from "../db";
import { exaSearch } from "./exa";
import { serpapiSearch, serperSearch, tavilySearch } from "./others";
import type { SearchHit, SearchProvider, SearchRequest } from "./types";

/** Provider order and daily cap. Exa's $10/month buys roughly 1,400 searches. */
export const SEARCH_ORDER: { provider: SearchProvider; dailyCap: number }[] = [
  { provider: exaSearch, dailyCap: 45 },
  { provider: tavilySearch, dailyCap: 30 },
  { provider: serperSearch, dailyCap: 40 },
  { provider: serpapiSearch, dailyCap: 8 },
];

/**
 * `share` is the part of each daily cap this search may use: background filling of the
 * database uses only part of it, so founders searching live always have allowance left.
 */
export async function routedSearch(q: Queryable, req: SearchRequest, share = 1): Promise<{ hits: SearchHit[]; provider: string | null; errors: string[] }> {
  const errors: string[] = [];
  if ((await spending()) === "all_off") return { hits: [], provider: null, errors: ["searching is stopped from the admin area"] };
  for (const { provider, dailyCap } of SEARCH_ORDER) {
    if (!provider.ready()) continue;
    if (!(await takeProviderCall(q, provider.name, Math.max(1, Math.floor(dailyCap * share))))) continue;
    try {
      return { hits: await provider.search(req), provider: provider.name, errors };
    } catch (e) {
      errors.push(`${provider.name}: ${(e as Error).message}`);
    }
  }
  return { hits: [], provider: null, errors };
}
