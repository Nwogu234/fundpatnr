import { NextResponse, type NextRequest } from "next/server";
import { aiBriefing } from "@/lib/ai";
import { aiGate, logAi } from "@/lib/ai-gate";
import { requireWorkspace } from "@/lib/auth";
import { buildBriefing } from "@/lib/briefing";
import type { CompanyProfile, Intake } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const { intake, profile } = (await req.json().catch(() => ({}))) as { intake?: Intake; profile?: CompanyProfile | null };
  if (!intake || typeof intake.building !== "string" || JSON.stringify(intake).length > 10_000) {
    return NextResponse.json({ error: "Invalid intake" }, { status: 400 });
  }
  const access = await requireWorkspace();
  const blocked = await aiGate(access);
  if (blocked || access.mode !== "auth") return blocked ?? NextResponse.json({ ai: false }, { status: 404 });

  const notes = profile
    ? [
        profile.customer && `Customer: ${profile.customer}`,
        profile.problem && `Problem: ${profile.problem}`,
        profile.traction && `Traction: ${profile.traction}`,
        profile.team && `Team: ${profile.team}`,
        profile.company?.incorporatedOn && `Incorporated: ${profile.company.incorporatedOn}`,
        profile.website && `Website: ${profile.website}`,
      ]
        .filter(Boolean)
        .join("\n")
        .slice(0, 3000)
    : "";
  const briefing = await aiBriefing(intake, buildBriefing(intake), notes);
  await logAi(access, "briefing", !!briefing);
  if (!briefing) return NextResponse.json({ ai: false, error: "Claude couldn't write the plan this time." }, { status: 502 });
  return NextResponse.json({ ai: true, briefing });
}
