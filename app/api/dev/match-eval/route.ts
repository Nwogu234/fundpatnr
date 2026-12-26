import { NextResponse, after, type NextRequest } from "next/server";
import { asTest } from "@/lib/claude-usage";
import { db, ensureSchema } from "@/lib/server";
import { EVAL_PROFILES, runBriefEval, runEval, runPlanEval, runQuickEval } from "@/lib/funding/match-eval";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

/** Full matching runs a day without &full=1. Each costs about 12p, so try a few profiles while you work. */
const RUNS_A_DAY = 4;

/**
 * Runs the matching test set for one founder profile (?p=drone-hire), or lists them.
 * No founder's data changes. A run takes 2 to 4 minutes, so it carries on in the background and
 * lands in match_eval_runs; ?run=<id> shows the result.
 * Add &quick=1 for the quick first look with live searches, &plan=1 for the full search plan,
 * or &brief=1 for the funding plan.
 * At most 4 full matching runs a day. Add &full=1 to go past that, which is only for running the
 * whole set once, before a change to matching goes live.
 * Open on preview deployments (which Vercel keeps private);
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
  const run = req.nextUrl.searchParams.get("run");
  const profile = EVAL_PROFILES.find((x) => x.id === id);
  try {
    await ensureSchema();
    if (run && /^\d{1,15}$/.test(run)) {
      const { rows } = await pool.query(`select id, profile, commit_sha, result, created_at from match_eval_runs where id = $1`, [run]);
      return NextResponse.json(rows[0] ?? { error: "No such run" }, { status: rows[0] ? 200 : 404 });
    }
    if (!profile) return NextResponse.json({ profiles: EVAL_PROFILES.map((x) => ({ id: x.id, title: x.title })) });
    const quick = req.nextUrl.searchParams.get("quick");
    const plan = req.nextUrl.searchParams.get("plan");
    const brief = req.nextUrl.searchParams.get("brief");
    if (!quick && !plan && !brief && !req.nextUrl.searchParams.get("full")) {
      const ran = await pool.query<{ n: number }>(`select count(*)::int as n from match_eval_runs where created_at >= date_trunc('day', now()) and profile = any($1::text[]) and (result is null or result ? 'judgedAll')`, [EVAL_PROFILES.map((x) => x.id)]);
      if ((ran.rows[0]?.n ?? 0) >= RUNS_A_DAY) return NextResponse.json({ error: `${RUNS_A_DAY} matching tests have already run today, at about 12p each. Add &full=1 only to run the whole set before a matching change goes live.` }, { status: 429 });
    }
    const { rows } = await pool.query<{ id: string }>(`insert into match_eval_runs (profile, commit_sha) values ($1, $2) returning id`, [profile.id, process.env.VERCEL_GIT_COMMIT_SHA ?? null]);
    after(async () => {
      const job = asTest(async () => (quick ? runQuickEval(pool, profile) : plan ? runPlanEval(profile) : brief ? runBriefEval(profile) : runEval(pool, profile, 90_000)));
      const result = await job.catch((e: Error) => ({ error: e.message }));
      await pool.query(`update match_eval_runs set result = $2::jsonb where id = $1`, [rows[0].id, JSON.stringify(result)]);
    });
    return NextResponse.json({ run: rows[0].id }, { status: 202 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
