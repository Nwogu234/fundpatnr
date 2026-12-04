import { NextResponse, type NextRequest } from "next/server";
import { aiBriefing } from "@/lib/ai";
import { aiGate, logAi } from "@/lib/ai-gate";
import { requireWorkspace } from "@/lib/auth";
import { buildBriefing } from "@/lib/briefing";
import type { Intake } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const { intake } = (await req.json().catch(() => ({}))) as { intake?: Intake };
  if (!intake || typeof intake.building !== "string" || JSON.stringify(intake).length > 10_000) {
    return NextResponse.json({ error: "Invalid intake" }, { status: 400 });
  }
  const access = await requireWorkspace();
  const blocked = await aiGate(access);
  if (blocked || access.mode !== "auth") return blocked ?? NextResponse.json({ ai: false }, { status: 404 });

  const briefing = await aiBriefing(intake, buildBriefing(intake));
  await logAi(access, "briefing", !!briefing);
  if (!briefing) return NextResponse.json({ ai: false, error: "Claude couldn't write the plan this time." }, { status: 502 });
  return NextResponse.json({ ai: true, briefing });
}
