import { NextResponse, type NextRequest } from "next/server";
import { aiGate, logAi } from "@/lib/ai-gate";
import { requireWorkspace } from "@/lib/auth";
import { aiHelp, HELP_TASKS, rulesHelp } from "@/lib/profile/help";
import type { HelpTask } from "@/lib/readiness";
import type { Briefing, CompanyProfile, Intake } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/** Does the work for one readiness step. Claude when it's on; the built-in scaffold otherwise. */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { task?: HelpTask; intake?: Intake; profile?: CompanyProfile | null; briefing?: Briefing | null };
  if (!body.task || !HELP_TASKS.includes(body.task) || !body.intake || typeof body.intake.building !== "string" || JSON.stringify(body).length > 40_000) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const access = await requireWorkspace();
  if (access.mode === "denied") return access.res;
  const fallback = rulesHelp(body.task, body.intake, body.profile ?? null);
  if (access.mode !== "auth") return NextResponse.json({ draft: fallback });
  const blocked = await aiGate(access);
  if (blocked) return NextResponse.json({ draft: fallback });
  const draft = await aiHelp(body.task, body.intake, body.profile ?? null, body.briefing ?? null);
  await logAi(access, `help:${body.task}`, !!draft);
  return NextResponse.json({ draft: draft ?? fallback });
}
