import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/server";
import { RESEARCH_CASES, runResearchEval } from "@/lib/funding/research-eval";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Runs deep research for one test founder and one real funder (?c=chile), or lists the cases.
 * The result isn't saved. Open on preview deployments (which Vercel keeps private);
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
  try {
    return NextResponse.json(await runResearchEval(pool, c));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
