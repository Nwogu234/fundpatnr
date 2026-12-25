import { NextResponse, type NextRequest } from "next/server";
import { aiDraft } from "@/lib/ai";
import { aiGate, logAi } from "@/lib/ai-gate";
import { requireWorkspace } from "@/lib/auth";
import { proofBlock } from "@/lib/proof-db";
import { isApplication } from "@/lib/reach";
import { researchBlock } from "@/lib/funding/deep";
import { factsBlock } from "@/lib/pitch-ai";
import type { Briefing, Intake, PitchFacts, Target } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { intake?: Intake; briefing?: Briefing | null; target?: Target; facts?: Partial<PitchFacts> };
  const { intake, target } = body;
  if (!intake || !target || typeof target.name !== "string" || JSON.stringify(body).length > 60_000) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  if (isApplication(target)) {
    return NextResponse.json({ ai: false, error: "Applications are drafted in Apply." }, { status: 400 });
  }
  const access = await requireWorkspace();
  const blocked = await aiGate(access);
  if (blocked || access.mode !== "auth") return blocked ?? NextResponse.json({ ai: false }, { status: 404 });

  const draft = await aiDraft(intake, body.briefing ?? null, target, {
    story: factsBlock(body.facts),
    proof: await proofBlock(access),
    research: await researchBlock(access.db, access.workspaceId, String(target.id ?? "")),
  });
  await logAi(access, "draft", !!draft);
  if (!draft) return NextResponse.json({ ai: false, error: "Claude couldn't write this draft." }, { status: 502 });
  return NextResponse.json({ ai: true, ...draft });
}
