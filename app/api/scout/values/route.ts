import { NextResponse, type NextRequest } from "next/server";
import { aiGate, logAi } from "@/lib/ai-gate";
import { requireWorkspace } from "@/lib/auth";
import { forPlan } from "@/lib/plan-view";
import { loadCandidates } from "@/lib/funding/candidates";
import { judgeAndRank } from "@/lib/funding/judge";
import { loadScout, profileKey, stateOf } from "@/lib/funding/live-scout";
import { applyValues, checkValues } from "@/lib/funding/values";
import { rankTargets } from "@/lib/matching";
import { cleanPrefs, orderForPrefs } from "@/lib/prefs";
import { answeredValues, cleanValues } from "@/lib/values";
import type { BucketId, Intake } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * Compares what the founder stands for with what their best matches say about themselves,
 * and returns the re-ranked list. No web search and no new fit judging: it works on matches
 * Claude has already judged, so it runs after a search has finished.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { intake?: Intake; primary?: BucketId; secondary?: BucketId; values?: unknown; slow?: boolean } | null;
  if (!body?.intake) return NextResponse.json({ error: "Missing intake" }, { status: 400 });
  const access = await requireWorkspace();
  if (access.mode === "denied") return access.res;
  if (access.mode !== "auth") return NextResponse.json({ error: "Sign in so I can compare your answers with your matches." }, { status: 404 });
  const values = cleanValues(body.values);
  if (!answeredValues(values)) return NextResponse.json({ error: "Answer at least one question first." }, { status: 400 });
  const gate = await aiGate(access);
  if (gate) return gate;

  const { intake, primary, secondary } = body;
  const { db, workspaceId } = access;
  try {
    const st = stateOf(await loadScout(db, workspaceId));
    const ranked = rankTargets(await loadCandidates(db, intake, workspaceId), intake, primary, secondary, st?.tags ?? []);
    const { results } = await judgeAndRank(db, {
      workspaceId, profileKey: profileKey(intake), intake, niche: st?.niche ?? null, story: "", allowAi: false, timeoutMs: 0,
    }, ranked);
    const out = await checkValues(db, { workspaceId, intake, values }, orderForPrefs(results, cleanPrefs(intake.prefs)), 95_000);
    if (out.comparedNow) await logAi(access, "values", true);
    return NextResponse.json({ results: forPlan(access, orderForPrefs(applyValues(results, out.checks), cleanPrefs(intake.prefs), !!body.slow).slice(0, 60)), compared: out.checks.size, waiting: out.waiting });
  } catch (e) {
    console.error("values matching failed", e);
    return NextResponse.json({ error: "I couldn't compare your answers with your matches just now. Your list hasn't changed." }, { status: 503 });
  }
}
