import { NextResponse, type NextRequest } from "next/server";
import { aiGate, logAi } from "@/lib/ai-gate";
import { ADMIN_LIMITS, requireWorkspace, searchCap, type WorkspaceAccess } from "@/lib/auth";
import { spending } from "@/lib/claude-usage";
import { getResearch, listResearch, loadSubject, researchUsed, reworkResearch, startResearch, stepResearch, type Founder, type Subject } from "@/lib/funding/deep";
import { proofBlock } from "@/lib/proof-db";
import { publicUrl } from "@/lib/public-url";
import { MAX_REWORKS, RESEARCH_LIMITS } from "@/lib/research";
import { cleanValues } from "@/lib/values";
import type { CompanyProfile, Intake, PitchFacts } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

type Auth = Extract<WorkspaceAccess, { mode: "auth" }>;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const capOf = (a: Auth) => (a.admin ? ADMIN_LIMITS.researchPerMonth : RESEARCH_LIMITS[a.plan]);

/** ?key= one research in full; without it, everything researched and how many are left this month. */
export async function GET(req: NextRequest) {
  const access = await requireWorkspace();
  if (access.mode === "denied") return access.res;
  if (access.mode !== "auth") return NextResponse.json({ list: [], left: 0, cap: RESEARCH_LIMITS.pro });
  const key = str(req.nextUrl.searchParams.get("key"), 120);
  if (key) return NextResponse.json({ research: await getResearch(access.db, access.workspaceId, key) });
  const [list, used] = await Promise.all([listResearch(access.db, access.workspaceId), researchUsed(access.db, access.workspaceId)]);
  return NextResponse.json({ list, left: Math.max(0, capOf(access) - used), cap: capOf(access) || RESEARCH_LIMITS.pro });
}

function readFounder(b: Record<string, unknown>): Founder | null {
  const intake = b.intake as Intake | undefined;
  if (!intake || typeof intake.building !== "string") return null;
  const obj = (v: unknown) => (v && typeof v === "object" ? v : {});
  const facts = Object.fromEntries(Object.entries(obj(b.facts)).filter(([, v]) => typeof v === "string").map(([k, v]) => [k, (v as string).slice(0, 6000)])) as Partial<PitchFacts>;
  return { intake, facts, profile: obj(b.profile) as Partial<CompanyProfile>, values: cleanValues(b.values) };
}

/**
 *   { action: "start", key, name?, url?, about? }   key is a match's id, or "app-…" for an application the founder typed in
 *   { action: "step", key, intake, facts, profile, values } runs the next step; call until status is ready or failed
 *   { action: "rework", key }                       writes the plan again from the founder's newer story
 */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (raw.length > 120_000) return NextResponse.json({ error: "That's too much text in one go." }, { status: 413 });
  const body = (() => { try { return JSON.parse(raw) as Record<string, unknown>; } catch { return null; } })();
  const key = str(body?.key, 120);
  if (!body || !key || !["start", "step", "rework"].includes(body.action as string)) return NextResponse.json({ error: "Unknown request" }, { status: 400 });

  const access = await requireWorkspace();
  if (access.mode === "denied") return access.res;
  if (access.mode !== "auth") return NextResponse.json({ error: "Research needs an account, so I can save what I find for you." }, { status: 403 });
  if (access.plan !== "pro") return NextResponse.json({ upgrade: true, error: "Researching a funder in depth is part of Pro." }, { status: 402 });
  const blocked = await aiGate(access, { finishing: body.action === "step" });
  if (blocked) return blocked;
  const { db: q, workspaceId: ws } = access;

  // Checked before anything is counted, so a stop never uses up one of the founder's researches.
  if ((await spending()) === "all_off") return NextResponse.json({ error: "Research is paused right now. Nothing has been used up. Please try again later." }, { status: 503 });

  if (body.action === "start") {
    let subject: Subject | null;
    if (/^app-[a-z0-9-]{4,40}$/i.test(key)) {
      const name = str(body.name, 200);
      const url = str(body.url, 1000);
      if (name.length < 3) return NextResponse.json({ error: "Give the grant a name first." }, { status: 400 });
      subject = { key, name, by: str(body.by, 200), url: url ? publicUrl(url) : null, summary: str(body.about, 1000), form: true, shared: false };
    } else {
      subject = await loadSubject(q, key);
    }
    if (!subject) return NextResponse.json({ error: "I couldn't find that funder any more. Go back to your matches and search again." }, { status: 404 });
    const research = await startResearch(q, ws, subject, capOf(access));
    if (!research) return NextResponse.json({ error: `You've used all ${capOf(access)} of your funder researches. The number is shared by all the businesses on your account. You can start another 30 days after your oldest one. Everything you've already researched stays here.` }, { status: 429 });
    return NextResponse.json({ research });
  }

  if (body.action === "rework") {
    if (!(await reworkResearch(q, ws, key))) return NextResponse.json({ error: `I can update each plan ${MAX_REWORKS} times, and you've used all ${MAX_REWORKS} for this one.` }, { status: 429 });
    return NextResponse.json({ research: await getResearch(q, ws, key) });
  }

  const founder = readFounder(body);
  if (!founder) return NextResponse.json({ error: "Set up your profile first." }, { status: 400 });
  const before = await getResearch(q, ws, key);
  if (!before) return NextResponse.json({ error: "I couldn't find that research." }, { status: 404 });
  if (before.status === "planning") founder.facts = { ...founder.facts, proof: await proofBlock(access) };
  const research = await stepResearch(q, ws, key, founder, searchCap(access));
  if (before.status === "reading" || before.status === "planning") await logAi(access, before.status === "reading" ? "research_read" : "research_plan", research?.status !== "failed" && !research?.error);
  return NextResponse.json({ research });
}
