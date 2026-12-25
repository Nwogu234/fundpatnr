import { NextResponse, type NextRequest } from "next/server";
import { aiGate, logAi } from "@/lib/ai-gate";
import { requireWorkspace } from "@/lib/auth";
import { MIN_PROOF } from "@/lib/proof";
import { aiBackAnswer, type AnswerInput } from "@/lib/proof-ai";
import { countRun, loadAnswer, loadProof, runsLeft, saveAnswer } from "@/lib/proof-db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

const obj = (v: unknown) => (v && typeof v === "object" ? v : {});

/** Claude writes "why back you" from the founder's saved proof, and only from that. */
export async function POST(req: NextRequest) {
  const access = await requireWorkspace();
  const blocked = await aiGate(access);
  if (blocked || access.mode !== "auth") return blocked ?? NextResponse.json({ ai: false }, { status: 404 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const intake = body?.intake as AnswerInput["intake"] | undefined;
  if (!body || !intake || typeof intake.building !== "string" || JSON.stringify(body).length > 60_000) return NextResponse.json({ error: "Set up your profile first." }, { status: 400 });

  const items = await loadProof(access);
  if (items.length < MIN_PROOF) return NextResponse.json({ error: `Answer at least ${MIN_PROOF} questions about yourself first.` }, { status: 400 });
  if ((await runsLeft(access, "writes")) < 1) {
    return NextResponse.json(
      { error: access.plan === "pro" ? "That's all the rewrites your plan covers in 30 days. You can still edit the answer by hand." : "That's all the rewrites the free plan covers in 30 days. You can still edit the answer by hand, or upgrade to Pro for more." },
      { status: 429 },
    );
  }

  const answer = await aiBackAnswer({ intake, profile: obj(body.profile), facts: obj(body.facts) as AnswerInput["facts"], items, note: typeof body.note === "string" ? body.note : "" });
  await logAi(access, "proof_write", !!answer);
  if (!answer) {
    const kept = await loadAnswer(access);
    return NextResponse.json({ error: `I couldn't write a good answer this time. ${kept ? "Your current answer is untouched. " : ""}Try again in a minute.` }, { status: 502 });
  }
  await saveAnswer(access, answer);
  await countRun(access, "writes");
  return NextResponse.json({ answer, left: { reads: await runsLeft(access, "reads"), writes: await runsLeft(access, "writes") } });
}
