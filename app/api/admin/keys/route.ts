import { NextResponse, type NextRequest } from "next/server";
import { exaSearch } from "@/lib/funding/search/exa";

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
