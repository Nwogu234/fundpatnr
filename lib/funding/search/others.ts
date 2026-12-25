/**
 * The other free search providers. Each returns the shared SearchHit shape.
 * Free allowances (December 2026): Tavily 1,000/month, SerpApi 250/month,
 * Serper 2,500 one-off. The router uses them after Exa runs out for the day.
 */
import { tavily, type TavilyClient } from "@tavily/core";
import { getJSON } from "../readers/types";
import { PREFER_OFFICIAL } from "./exa";
import type { SearchHit, SearchProvider } from "./types";

type Organic = { title?: string; link?: string; url?: string; snippet?: string; content?: string; date?: string; published_date?: string };

/** Since December 2026 some Google results come back as google.com/goto redirects, which nobody outside Google can open. */
const WRAPPED = /^https?:\/\/(www\.)?google\.[a-z.]+\/(goto|url)\?/i;

/** Google matches the words themselves, so the instruction written for Exa would only blur the search. */
const forGoogle = (query: string) => query.replace(PREFER_OFFICIAL, "").trim();

const toHits = (rows: Organic[] | undefined, provider: string): SearchHit[] =>
  (rows ?? [])
    .filter((r) => (r.link || r.url) && !WRAPPED.test((r.link ?? r.url)!))
    .map((r) => ({
      url: (r.link ?? r.url)!,
      title: r.title ?? (r.link ?? r.url)!,
      publishedDate: r.date ?? r.published_date,
      highlights: [r.snippet ?? r.content].filter((x): x is string => !!x),
      provider,
    }));

/** Tavily through its official SDK (@tavily/core), with Tavily's default search settings. */
let tavilyClient: TavilyClient | null = null;
export const tavilySearch: SearchProvider = {
  name: "tavily",
  ready: () => !!process.env.TAVILY_API_KEY,
  async search({ query }) {
    tavilyClient ??= tavily({ apiKey: process.env.TAVILY_API_KEY, clientName: "fundpatnr" });
    const res = await tavilyClient.search(query);
    return res.results.map((r) => ({
      url: r.url,
      title: r.title || r.url,
      publishedDate: r.publishedDate || undefined,
      highlights: r.content ? [r.content] : [],
      provider: "tavily",
    }));
  },
};

export const serperSearch: SearchProvider = {
  name: "serper",
  ready: () => !!process.env.SERPER_API_KEY,
  async search({ query }) {
    const res = await getJSON<{ organic?: Organic[] }>("https://google.serper.dev/search", {
      method: "POST",
      headers: { "X-API-KEY": process.env.SERPER_API_KEY ?? "", "Content-Type": "application/json" },
      body: JSON.stringify({ q: forGoogle(query) }),
    });
    const hits = toHits(res.organic, "serper");
    // Let the router try the next provider when none of the links can be opened.
    if (res.organic?.length && !hits.length) throw new Error("no result had a link that can be opened");
    return hits;
  },
};

export const serpapiSearch: SearchProvider = {
  name: "serpapi",
  ready: () => !!process.env.SERPAPI_API_KEY,
  async search({ query }) {
    const url = `https://serpapi.com/search.json?engine=google&q=${encodeURIComponent(forGoogle(query))}&api_key=${encodeURIComponent(process.env.SERPAPI_API_KEY ?? "")}`;
    const res = await getJSON<{ organic_results?: Organic[] }>(url);
    return toHits(res.organic_results, "serpapi");
  },
};
