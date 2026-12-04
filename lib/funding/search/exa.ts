/**
 * Exa search, following Exa's build-with-exa guidance: the query plus
 * highlights, with an objective on every call because each search is one step
 * of a bigger job. Nothing else is set, so Exa's defaults apply.
 * Free plan: about $10 of credit a month, so callers should count each call
 * with takeProviderCall() in lib/funding/db.ts.
 */
import Exa from "exa-js";
import type { SearchHit, SearchProvider, SearchRequest } from "./types";

let client: Exa | null = null;
const exa = () => (client ??= new Exa(process.env.EXA_API_KEY));

/**
 * For questions an official page should settle (a grant's rules, a
 * programme's eligibility), Exa ranks primary sources first when the query
 * starts with this sentence. Not for lookups of a named fund or person.
 */
export const PREFER_OFFICIAL = "Prefer a specific primary or official answer page.";

export const exaSearch: SearchProvider = {
  name: "exa",
  ready: () => !!process.env.EXA_API_KEY,
  async search({ query, objective }: SearchRequest): Promise<SearchHit[]> {
    const res = await exa().search(query, { type: "auto", objective, contents: { highlights: true } });
    return res.results.map((r) => ({
      url: r.url,
      title: r.title ?? r.url,
      publishedDate: r.publishedDate ?? undefined,
      highlights: (r as { highlights?: string[] }).highlights ?? [],
      provider: "exa",
    }));
  },
};

/** The tool description Exa recommends for `objective` when Claude writes the searches. */
export const OBJECTIVE_DESCRIPTION =
  "Goal for this search turn; say which documents should rank first, which should be excluded, and what specific facts or figures to pull from them.";
