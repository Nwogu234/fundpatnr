import { NextResponse, type NextRequest } from "next/server";
import { aiGate, logAi } from "@/lib/ai-gate";
import { requireWorkspace } from "@/lib/auth";
import { cleanDesign, DESIGN_ROUNDS } from "@/lib/deck-design";
import { aiGrant, aiPack, aiRedesign, aiRewrite, aiRewriteSlide, FACT_LABELS } from "@/lib/pitch-ai";
import { researchBlock } from "@/lib/funding/deep";
import { proofBlock } from "@/lib/proof-db";
import type { Briefing, GrantBrief, Intake, PitchFacts, Slide } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

function readFacts(v: unknown): Partial<PitchFacts> {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out: Partial<PitchFacts> = {};
  for (const k of Object.keys(FACT_LABELS) as (keyof PitchFacts)[]) out[k] = str(o[k], k === "notes" ? 6000 : 1500);
  return out;
}

function readSlides(v: unknown): Slide[] | null {
  if (!Array.isArray(v) || v.length < 1 || v.length > 14) return null;
  const out: Slide[] = [];
  for (const raw of v) {
    const s = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    if (typeof s.title !== "string" || typeof s.body !== "string") return null;
    const st = s.stat as { value?: unknown; label?: unknown } | undefined;
    out.push({
      title: str(s.title, 120),
      body: str(s.body, 1500),
      headline: str(s.headline, 300),
      ...(st && typeof st.value === "string" && typeof st.label === "string" ? { stat: { value: str(st.value, 40), label: str(st.label, 100) } } : {}),
      ...(typeof s.layout === "string" ? { layout: str(s.layout, 20) as Slide["layout"] } : {}),
      ...(typeof s.tone === "string" ? { tone: str(s.tone, 10) as Slide["tone"] } : {}),
    });
  }
  return out;
}

function readBrief(v: unknown): GrantBrief {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { programme: str(o.programme, 300), about: str(o.about, 2000), questions: str(o.questions, 12000) };
}

/**
 * Claude writes the pitch pack.
 *   { kind: "deck" }                                  the 10-slide deck and the one-page summary
 *   { kind: "grant", brief }                          answers to a grant form (or the standard questions)
 *   { kind: "rewrite", target: "deck"|"summary"|"grant", section, instruction }   one slide, section or answer
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as {
    kind?: string;
    intake?: Intake;
    briefing?: Briefing | null;
    facts?: unknown;
    brief?: unknown;
    target?: string;
    design?: unknown;
    slides?: unknown;
    feedback?: unknown;
    researchKey?: unknown;
    section?: Slide;
    instruction?: unknown;
  } | null;
  if (!body || !body.intake || typeof body.intake.building !== "string" || JSON.stringify(body).length > 60_000) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  if (!["deck", "redesign", "grant", "rewrite"].includes(body.kind ?? "")) return NextResponse.json({ error: "Unknown request" }, { status: 400 });

  const access = await requireWorkspace();
  const blocked = await aiGate(access);
  if (blocked || access.mode !== "auth") return blocked ?? NextResponse.json({ ai: false }, { status: 404 });

  const facts = { ...readFacts(body.facts), proof: await proofBlock(access) };
  const intake = body.intake;
  const research = body.kind === "deck" || body.kind === "redesign" ? await researchBlock(access.db, access.workspaceId, str(body.researchKey, 120)) : "";

  if (body.kind === "deck") {
    const out = await aiPack(intake, body.briefing ?? null, facts, research);
    await logAi(access, "pitch_deck", !!out);
    if (!out) return NextResponse.json({ ai: false, error: "Claude couldn't write the deck this time. Try again in a minute." }, { status: 502 });
    return NextResponse.json({ ai: true, slides: out.slides, design: out.design, summary: out.summary, gaps: out.gaps, roundsLeft: DESIGN_ROUNDS[access.plan] - 1 });
  }

  if (body.kind === "redesign") {
    const slides = readSlides(body.slides);
    const feedback = str(body.feedback, 600).trim();
    if (!slides || !feedback) return NextResponse.json({ error: "Tell me what to change first." }, { status: 400 });
    // Rounds count from the last time Claude wrote a fresh deck: the first design plus the redesigns.
    const { rows } = await access.db.query<{ n: number }>(
      `select count(*)::int as n from ai_runs
        where workspace_id = $1 and kind = 'pitch_redesign' and ok
          and created_at > coalesce((select max(created_at) from ai_runs where workspace_id = $1 and kind = 'pitch_deck' and ok), 'epoch')`,
      [access.workspaceId],
    );
    const used = (rows[0]?.n ?? 0) + 1;
    const limit = DESIGN_ROUNDS[access.plan];
    if (used >= limit) {
      return NextResponse.json(
        { ai: false, roundsLeft: 0, error: access.plan === "pro" ? "That's all the design rounds for this deck. Edit slides by hand, or write a fresh deck from your story." : `That's your ${limit} design rounds for this deck. You can still edit any slide by hand, or upgrade to Pro for more rounds.` },
        { status: 429 },
      );
    }
    const out = await aiRedesign(intake, facts, cleanDesign(body.design), slides, feedback, research);
    await logAi(access, "pitch_redesign", !!out);
    if (!out) return NextResponse.json({ ai: false, error: "Claude couldn't redesign the deck this time. Your current version is untouched." }, { status: 502 });
    return NextResponse.json({ ai: true, slides: out.slides, design: out.design, note: out.note, roundsLeft: limit - used - 1 });
  }

  if (body.kind === "grant") {
    const out = await aiGrant(intake, facts, readBrief(body.brief));
    await logAi(access, "pitch_grant", !!out);
    if (!out) return NextResponse.json({ ai: false, error: "Claude couldn't write the answers this time. Try again in a minute." }, { status: 502 });
    return NextResponse.json({ ai: true, answers: out.answers, gaps: out.gaps });
  }

  const s = body.section;
  if (!s || typeof s.title !== "string" || typeof s.body !== "string" || !["deck", "summary", "grant"].includes(body.target ?? "")) {
    return NextResponse.json({ error: "Which section?" }, { status: 400 });
  }
  const section: Slide = {
    title: str(s.title, 200),
    body: str(s.body, 8000),
    ...(typeof s.question === "string" ? { question: str(s.question, 1500) } : {}),
    ...(typeof s.limit === "number" && s.limit > 0 && s.limit < 5000 ? { limit: Math.round(s.limit) } : {}),
    ...(typeof s.headline === "string" ? { headline: str(s.headline, 300) } : {}),
    ...(s.stat && typeof s.stat.value === "string" && typeof s.stat.label === "string" ? { stat: { value: str(s.stat.value, 40), label: str(s.stat.label, 100) } } : {}),
  };
  const instruction = str(body.instruction, 300);
  if (body.target === "deck") {
    const slide = await aiRewriteSlide(intake, facts, section, instruction);
    await logAi(access, "pitch_rewrite", !!slide);
    if (!slide) return NextResponse.json({ ai: false, error: "Claude couldn't rewrite that slide. Try again, or edit it by hand." }, { status: 502 });
    return NextResponse.json({ ai: true, slide });
  }
  const text = await aiRewrite(intake, facts, body.target as "summary" | "grant", section, instruction, readBrief(body.brief));
  await logAi(access, "pitch_rewrite", !!text);
  if (!text) return NextResponse.json({ ai: false, error: "Claude couldn't rewrite that section. Try again, or edit it by hand." }, { status: 502 });
  return NextResponse.json({ ai: true, body: text });
}
