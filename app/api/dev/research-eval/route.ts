import { after, NextResponse, type NextRequest } from "next/server";
import { asTest } from "@/lib/claude-usage";
import { db } from "@/lib/server";
import { RESEARCH_CASES, runResearchEval } from "@/lib/funding/research-eval";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Runs deep research for one test founder and one real funder (?c=chile&run=1), or lists the
 * cases. A run takes a few minutes, so it carries on in the background; open ?c=chile
 * afterwards to read the result, kept in search_cache. Open on preview deployments (which Vercel keeps private);
 * elsewhere it needs `Authorization: Bearer CRON_SECRET`.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const allowed = process.env.VERCEL_ENV === "preview" || (!!secret && req.headers.get("authorization") === `Bearer ${secret}`);
  if (!allowed) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const pool = db();
  if (!pool || !process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "Needs DATABASE_URL and ANTHROPIC_API_KEY" }, { status: 503 });
  const c = RESEARCH_CASES.find((x) => x.id === req.nextUrl.searchParams.get("c"));
  if (!c) return NextResponse.json({ cases: RESEARCH_CASES.map((x) => ({ id: x.id, title: x.title })) });
  const key = `research-eval ${c.id}`;
  if (req.nextUrl.searchParams.get("run")) {
    after(async () => {
      const result = await asTest(() => runResearchEval(pool, c)).catch((e: Error) => ({ case: c.id, pass: false, error: e.message }));
      await pool.query(
        `insert into search_cache (query, provider, hits) values ($1, 'eval', $2) on conflict (query) do update set hits = excluded.hits, created_at = now()`,
        [key, JSON.stringify([result])],
      );
    });
    return NextResponse.json({ started: c.id }, { status: 202 });
  }
  const { rows } = await pool.query<{ hits: unknown[]; created_at: Date }>(`select hits, created_at from search_cache where query = $1`, [key]);
  return NextResponse.json(rows[0] ? { at: rows[0].created_at, result: rows[0].hits[0] } : { result: null });
}
