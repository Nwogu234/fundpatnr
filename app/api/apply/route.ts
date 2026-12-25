import { NextResponse, type NextRequest } from "next/server";
import { aiGate, logAi } from "@/lib/ai-gate";
import { APPLY_LIMITS, DRAFT_BATCH } from "@/lib/apply";
import { aiDraftAnswers, aiImprove, aiReadForm, aiVideoScript, type DraftContext, type DraftIn } from "@/lib/apply-ai";
import { requireWorkspace, type WorkspaceAccess } from "@/lib/auth";
import { ACCOUNT_BUSINESSES } from "@/lib/businesses";
import { readPage } from "@/lib/funding/reader";
import { proofBlock } from "@/lib/proof-db";
import type { CompanyProfile, Intake, PitchFacts } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

type Auth = Extract<WorkspaceAccess, { mode: "auth" }>;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/**
 * Each plan covers a number of applications (by id): reading, drafting and the video script for each.
 * Free counts every application ever started; Pro counts those started in the last 30 days.
 * An application already started keeps working after the limit is reached.
 */
async function claim(access: Auth, key: string): Promise<NextResponse | null> {
  const lim = APPLY_LIMITS[access.plan];
  const { rows } = await access.db.query<{ mine: boolean; others: number }>(
    `select coalesce(bool_or(app_key = $2 and workspace_id = $1), false) as mine,
            count(*) filter (where not (app_key = $2 and workspace_id = $1) and ($3::boolean or created_at >= now() - interval '30 days'))::int as others
       from applications_used where workspace_id in ${ACCOUNT_BUSINESSES}`,
    [access.workspaceId, key, lim.window === "ever"],
  );
  if (!rows[0]?.mine && (rows[0]?.others ?? 0) >= lim.applications) {
    return NextResponse.json(
      access.plan === "pro"
        ? { error: `Pro covers ${lim.applications} new applications every 30 days across your businesses, and you've started ${lim.applications}. You can keep working on those; a new one opens up as the oldest passes 30 days.` }
        : { upgrade: true, error: `The free plan covers ${lim.applications} application from start to finish. Upgrade to Pro for up to ${APPLY_LIMITS.pro.applications} a month.` },
      { status: access.plan === "pro" ? 429 : 402 },
    );
  }
  await access.db.query(`insert into applications_used (workspace_id, app_key) values ($1, $2) on conflict do nothing`, [access.workspaceId, key]);
  return null;
}

/** Only public web pages: no local or private network addresses. */
function publicUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const h = u.hostname.toLowerCase();
    if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".")) return null;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h.startsWith("[")) return null; // bare IPs
    return u.href;
  } catch {
    return null;
  }
}

function readContext(o: Record<string, unknown>): DraftContext | null {
  const intake = o.intake as Intake | undefined;
  if (!intake || typeof intake.building !== "string") return null;
  const facts = (o.facts && typeof o.facts === "object" ? o.facts : {}) as Partial<PitchFacts>;
  const profile = (o.profile && typeof o.profile === "object" ? o.profile : undefined) as Partial<CompanyProfile> | undefined;
  return { intake, facts, profile, programme: str(o.programme, 300), funder: str(o.funder, 200), about: str(o.about, 3000) };
}

function readQuestion(v: unknown): (DraftIn & { answer: string }) | null {
  const q = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  if (typeof q.id !== "string" || typeof q.question !== "string" || !q.question.trim()) return null;
  const kind = ["write", "short", "choice", "you"].includes(q.kind as string) ? (q.kind as DraftIn["kind"]) : "write";
  const lim = q.limit as { n?: unknown; unit?: unknown } | undefined;
  return {
    id: str(q.id, 40),
    section: str(q.section, 80),
    question: str(q.question, 800),
    hint: str(q.hint, 800),
    kind,
    options: Array.isArray(q.options) ? q.options.filter((x): x is string => typeof x === "string").slice(0, 20).map((x) => x.slice(0, 120)) : undefined,
    limit: lim && typeof lim.n === "number" && lim.n > 0 && lim.n < 20000 && (lim.unit === "words" || lim.unit === "chars") ? { n: Math.round(lim.n), unit: lim.unit } : undefined,
    answer: str(q.answer, 12000),
  };
}

/**
 * "Apply with me". Signed-in founders only (Claude never runs in demo mode).
 *   { kind: "read", appId, programme, url?, pasted? }        read the form from the page or pasted text
 *   { kind: "draft", appId, ...context, questions, earlier } draft up to 8 answers
 *   { kind: "improve", appId, ...context, question, instruction }
 *   { kind: "video", appId, ...context, seconds, brief }     a short pitch video script
 */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (raw.length > 120_000) return NextResponse.json({ error: "That's too much text in one go. Paste one section of the form at a time." }, { status: 413 });
  const body = (() => { try { return JSON.parse(raw) as Record<string, unknown>; } catch { return null; } })();
  if (!body || !["read", "draft", "improve", "video"].includes(body.kind as string)) return NextResponse.json({ error: "Unknown request" }, { status: 400 });

  const access = await requireWorkspace();
  const blocked = await aiGate(access);
  if (blocked || access.mode !== "auth") return blocked ?? NextResponse.json({ ai: false }, { status: 404 });

  const appId = str(body.appId, 40);
  const programme = str(body.programme, 300);
  if (!/^[a-z0-9-]{4,40}$/i.test(appId)) return NextResponse.json({ error: "Which application?" }, { status: 400 });
  const over = await claim(access, appId);
  if (over) return over;

  if (body.kind === "read") {
    let text = str(body.pasted, 60_000).trim();
    const url = str(body.url, 1000).trim();
    let via = "pasted";
    if (!text) {
      const safe = url ? publicUrl(url) : null;
      if (!safe) return NextResponse.json({ error: "Paste the link to the grant's page, starting with https://, or paste the questions instead." }, { status: 400 });
      const page = await readPage(access.db, safe).catch(() => null);
      if (!page) {
        return NextResponse.json(
          { unreadable: true, error: "I couldn't read that page. It may need a login, or be a PDF. Open the form, copy the questions, and paste them here instead." },
          { status: 422 },
        );
      }
      text = page.text;
      via = "page";
    }
    const form = await aiReadForm(text, { programme, url });
    await logAi(access, "apply_read", !!form);
    if (!form) return NextResponse.json({ error: "I couldn't make sense of that this time. Try again in a minute, or paste the questions." }, { status: 502 });
    return NextResponse.json({ ai: true, via, form });
  }

  const ctx = readContext(body);
  if (!ctx) return NextResponse.json({ error: "Set up your profile first." }, { status: 400 });
  ctx.facts = { ...ctx.facts, proof: await proofBlock(access) };

  if (body.kind === "draft") {
    const qs = (Array.isArray(body.questions) ? body.questions : []).map(readQuestion).filter((q): q is DraftIn & { answer: string } => !!q).slice(0, DRAFT_BATCH);
    if (!qs.length) return NextResponse.json({ error: "No questions to answer." }, { status: 400 });
    const earlier = (Array.isArray(body.earlier) ? body.earlier : [])
      .map((e) => (e && typeof e === "object" ? (e as Record<string, unknown>) : {}))
      .map((e) => ({ question: str(e.question, 200), answer: str(e.answer, 300) }))
      .filter((e) => e.question && e.answer)
      .slice(0, 12);
    const answers = await aiDraftAnswers(ctx, qs, earlier);
    await logAi(access, "apply_draft", !!answers);
    if (!answers) return NextResponse.json({ error: "I couldn't draft those answers this time. Try again in a minute." }, { status: 502 });
    return NextResponse.json({ ai: true, answers });
  }

  if (body.kind === "improve") {
    const q = readQuestion(body.question);
    if (!q || !q.answer.trim()) return NextResponse.json({ error: "Which answer?" }, { status: 400 });
    const { rows } = await access.db.query<{ n: number }>(
      `select count(*)::int as n from ai_runs where workspace_id in ${ACCOUNT_BUSINESSES} and kind = 'apply_improve' and created_at >= now() - interval '30 days'`,
      [access.workspaceId],
    );
    const cap = APPLY_LIMITS[access.plan].improves;
    if ((rows[0]?.n ?? 0) >= cap) {
      return NextResponse.json(
        { error: `That's ${cap} rewrites this month, the most your plan covers. You can still edit any answer by hand.` },
        { status: 429 },
      );
    }
    const answer = await aiImprove(ctx, q, str(body.instruction, 300));
    await logAi(access, "apply_improve", !!answer);
    if (!answer) return NextResponse.json({ error: "I couldn't rewrite that one inside its limit. Try again, or edit it by hand." }, { status: 502 });
    return NextResponse.json({ ai: true, answer });
  }

  const seconds = Math.max(30, Math.min(300, Math.round(Number(body.seconds) || 90)));
  const video = await aiVideoScript(ctx, seconds, str(body.brief, 1500));
  await logAi(access, "apply_video", !!video);
  if (!video) return NextResponse.json({ error: "I couldn't write the script this time. Try again in a minute." }, { status: 502 });
  return NextResponse.json({ ai: true, video: { ...video, createdAt: new Date().toISOString() } });
}
