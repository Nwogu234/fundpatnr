import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_LIMITS, requireWorkspace, searchCap } from "@/lib/auth";
import { aiGate, logAi } from "@/lib/ai-gate";
import { searchAllowance } from "@/lib/funding/live-scout";
import { MORE_LIKE_DAILY, huntsToday, listHunts, loadHunt, loadSeed, runHuntRound, startHunt, stateOfHunt } from "@/lib/funding/more-like";
import type { Intake } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

interface Body {
  intake?: Intake;
  /** One of the founder's matches, e.g. "programme-12". */
  targetId?: string;
  /** A name or link the founder typed, e.g. "Start-Up Chile". */
  text?: string;
  /** Carry on an ongoing "more like this" search. */
  huntId?: number;
}

/** The founder's "more like this" searches, newest first, and how many they can start today. */
export async function GET() {
  const access = await requireWorkspace();
  if (access.mode === "denied") return access.res;
  if (access.mode !== "auth") return NextResponse.json({ hunts: [], left: 0, plan: "free" });
  const [hunts, used] = await Promise.all([listHunts(access.db, access.workspaceId), huntsToday(access.db, access.workspaceId)]);
  return NextResponse.json({ hunts: hunts.map(stateOfHunt), left: Math.max(0, (access.admin ? ADMIN_LIMITS.moreLikePerDay : MORE_LIKE_DAILY[access.plan]) - used), plan: access.plan });
}

/** Starts a "more like this" search (Pro), or runs its next round. */
export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const access = await requireWorkspace();
  if (access.mode === "denied") return access.res;
  if (access.mode !== "auth") {
    return NextResponse.json({ error: "Finding more like this needs an account, so I can save what I find for you." }, { status: 403 });
  }
  if (access.plan !== "pro") {
    return NextResponse.json({ error: "Finding more like a grant you love is part of Pro.", upgrade: true }, { status: 402 });
  }
  const q = access.db;
  const started = Date.now();

  let hunt;
  if (body.huntId) {
    hunt = await loadHunt(q, access.workspaceId, Number(body.huntId));
    if (!hunt) return NextResponse.json({ error: "I couldn't find that search." }, { status: 404 });
  } else {
    if (!body.intake) return NextResponse.json({ error: "Missing intake" }, { status: 400 });
    if ((await huntsToday(q, access.workspaceId)) >= (access.admin ? ADMIN_LIMITS.moreLikePerDay : MORE_LIKE_DAILY.pro)) {
      return NextResponse.json({ error: "You've used today's \"more like this\" search. It resets at midnight GMT, and everything it found stays on your list." }, { status: 429 });
    }
    const blocked = await aiGate(access);
    if (blocked) return blocked;
    const seed = await loadSeed(q, { targetId: body.targetId, text: body.text });
    if (!seed) return NextResponse.json({ error: "Tell me the name of a grant or programme, or paste its link." }, { status: 400 });
    hunt = await startHunt(q, access.workspaceId, seed, body.intake);
    await logAi(access, "more_like", true);
  }

  const round = await runHuntRound(q, access.workspaceId, hunt.id, searchCap(access), Math.min(60_000, 105_000 - (Date.now() - started)));
  const now = (await loadHunt(q, access.workspaceId, hunt.id)) ?? hunt;
  const state = stateOfHunt(now);
  const note = round.limited
    ? "You've used today's web searches. I'll finish this search tonight, and what I find appears in Funding matches."
    : round.problem ?? null;
  if (round.limited || round.problem) state.more = false;
  return NextResponse.json({ hunt: state, note, allowance: await searchAllowance(q, access.workspaceId, access.plan, searchCap(access)) });
}
