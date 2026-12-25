import { NextResponse, type NextRequest } from "next/server";
import { db, ensureSchema } from "@/lib/server";
import { EVAL_PROFILES, runEval, runPlanEval, runQuickEval } from "@/lib/funding/match-eval";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * Runs the matching test set for one founder profile (?p=drone-hire), or lists them.
 * Add &quick=1 for the quick first look with live searches, or &plan=1 for the full search plan.
 * No matches or offers are saved. Open on preview deployments (which Vercel keeps private);
 * elsewhere it needs `Authorization: Bearer CRON_SECRET`.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const allowed = process.env.VERCEL_ENV === "preview" || (!!secret && req.headers.get("authorization") === `Bearer ${secret}`);
  if (!allowed) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const pool = db();
  if (!pool) return NextResponse.json({ error: "No database configured" }, { status: 503 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "ANTHROPIC_API_KEY isn't set for this environment" }, { status: 503 });
  const id = req.nextUrl.searchParams.get("p");
  const profile = EVAL_PROFILES.find((x) => x.id === id);
  if (!profile) return NextResponse.json({ profiles: EVAL_PROFILES.map((x) => ({ id: x.id, title: x.title })) });
  try {
    await ensureSchema();
    if (req.nextUrl.searchParams.get("quick")) return NextResponse.json(await runQuickEval(pool, profile));
    if (req.nextUrl.searchParams.get("plan")) return NextResponse.json(await runPlanEval(profile));
    return NextResponse.json(await runEval(pool, profile, 90_000));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
