import { NextResponse, type NextRequest } from "next/server";
import { exaSearch } from "@/lib/funding/search/exa";
import { serpapiSearch, serperSearch, tavilySearch } from "@/lib/funding/search/others";
import { getJSON } from "@/lib/funding/readers/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

type Check = { key: string; set: boolean; ok?: boolean; detail?: string };

/** Each check makes one small real call and reports only ok or the error, never the key. */
const CHECKS: { key: string; run: () => Promise<string> }[] = [
  {
    key: "EXA_API_KEY",
    run: async () => {
      const hits = await exaSearch.search({
        query: "Prefer a specific primary or official answer page. Innovate UK Smart Grants eligibility",
        objective: "Find the official page describing who can apply for Innovate UK Smart Grants and how much they award.",
      });
      return `${hits.length} results, first: ${hits[0]?.url ?? "none"}`;
    },
  },
  ...[tavilySearch, serperSearch, serpapiSearch].map((p) => ({
    key: `${p.name.toUpperCase()}_API_KEY`,
    run: async () => {
      const hits = await p.search({ query: "startup grants for founders in Nigeria", objective: "Find open grant programmes." });
      return `${hits.length} results, first: ${hits[0]?.url ?? "none"}`;
    },
  })),
  {
    key: "GRANTS_GOV_API_KEY",
    run: async () => {
      const res = await getJSON<{ data: unknown[]; pagination_info?: { total_records?: number } }>("https://api.simpler.grants.gov/v1/opportunities/search", {
        method: "POST",
        headers: { "X-API-Key": process.env.GRANTS_GOV_API_KEY ?? "", "Content-Type": "application/json" },
        body: JSON.stringify({ query: "SBIR", filters: { opportunity_status: { one_of: ["posted"] } }, pagination: { page_offset: 1, page_size: 1, sort_order: [{ order_by: "relevancy", sort_direction: "descending" }] } }),
      });
      return `${res.pagination_info?.total_records ?? res.data.length} open SBIR opportunities`;
    },
  },
  {
    key: "COMPANIES_HOUSE_API_KEY",
    run: async () => {
      const key = (process.env.COMPANIES_HOUSE_API_KEY || "").trim();
      const auth = Buffer.from(`${key}:`).toString("base64");
      const res = await fetch("https://api.company-information.service.gov.uk/search/companies?q=angel+investment&items_per_page=1", {
        headers: { Authorization: `Basic ${auth}`, Accept: "application/json" },
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) {
        const why = (await res.text()).replace(/\s+/g, " ").slice(0, 200);
        throw new Error(`${res.status} from Companies House (key is ${key.length} characters): ${why || "no details"}`);
      }
      const body = (await res.json()) as { total_results?: number };
      return `${body.total_results ?? 0} companies matched "angel investment"`;
    },
  },
  {
    key: "JINA_API_KEY",
    run: async () => {
      const res = await fetch("https://r.jina.ai/https://www.ukri.org/", { headers: { Accept: "text/plain", Authorization: `Bearer ${process.env.JINA_API_KEY}` }, signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`${res.status} from Jina`);
      return `read ${(await res.text()).length} characters`;
    },
  },
  {
    key: "FIRECRAWL_API_KEY",
    run: async () => {
      const res = await getJSON<{ success?: boolean; data?: { markdown?: string } }>("https://api.firecrawl.dev/v1/scrape", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.FIRECRAWL_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ url: "https://www.ukri.org/", formats: ["markdown"] }),
      });
      return `read ${res.data?.markdown?.length ?? 0} characters`;
    },
  },
  {
    key: "DIFFBOT_TOKEN",
    run: async () => {
      const res = await getJSON<{ objects?: unknown[]; error?: string }>(`https://api.diffbot.com/v3/analyze?token=${encodeURIComponent(process.env.DIFFBOT_TOKEN ?? "")}&url=${encodeURIComponent("https://www.ukri.org/")}`);
      if (res.error) throw new Error(res.error);
      return `${res.objects?.length ?? 0} objects read`;
    },
  },
  {
    key: "ANTHROPIC_API_KEY",
    run: async () => {
      const { extractOffers } = await import("@/lib/funding/extract");
      const offers = await extractOffers("https://example.test/grant", "The Example Founders Grant gives up to £25,000 to early-stage startups based in Nigeria or the UK. Applications close 31 March 2027. Apply at https://example.test/apply.");
      if (offers === null) throw new Error("extraction failed");
      return `${offers.length} offer found: ${offers[0]?.name ?? "none"}`;
    },
  },
];

/**
 * Tests the scout engine's API keys (one small real call each). Open on preview deployments, which sit
 * behind Vercel's login for this project, and needs
 * `Authorization: Bearer CRON_SECRET` in production. It does not touch the
 * database, because previews share the live one.
 */
export async function GET(req: NextRequest) {
  if (process.env.VERCEL_ENV === "production") {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
  }
  const results: Check[] = [];
  for (const c of CHECKS) {
    if (!process.env[c.key]) { results.push({ key: c.key, set: false }); continue; }
    try {
      results.push({ key: c.key, set: true, ok: true, detail: await c.run() });
    } catch (e) {
      results.push({ key: c.key, set: true, ok: false, detail: String((e as Error).message ?? e).slice(0, 300) });
    }
  }
  return NextResponse.json({ env: process.env.VERCEL_ENV ?? "local", results });
}
