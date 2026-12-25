import { NextResponse, type NextRequest } from "next/server";
import { aiGate, logAi } from "@/lib/ai-gate";
import { requireWorkspace } from "@/lib/auth";
import { ACCOUNT_BUSINESSES } from "@/lib/businesses";
import type { Intake } from "@/lib/types";
import { VOICE_LIMITS, type VoiceField } from "@/lib/voice";
import { aiVoice } from "@/lib/voice-ai";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const rows = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max).map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {})) : []);

/**
 * Works out what a founder asked for on the Talk screen. It receives text, never audio, and only
 * proposes: the browser shows each change and saves it once the founder agrees.
 */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (raw.length > 90_000) return NextResponse.json({ error: "That's too much in one go." }, { status: 413 });
  const body = (() => { try { return JSON.parse(raw) as Record<string, unknown>; } catch { return null; } })();
  const said = str(body?.said, 1500).trim();
  const intake = body?.intake as Intake | undefined;
  if (!said || !intake || typeof intake.building !== "string") return NextResponse.json({ error: "I didn't catch that." }, { status: 400 });

  const access = await requireWorkspace();
  const blocked = await aiGate(access);
  if (blocked || access.mode !== "auth") return blocked ?? NextResponse.json({ ai: false }, { status: 404 });

  if (!access.admin) {
    const { rows: used } = await access.db.query<{ n: number }>(
      `select count(*)::int as n from ai_runs where workspace_id in ${ACCOUNT_BUSINESSES} and kind = 'voice' and created_at >= now() - interval '30 days'`,
      [access.workspaceId],
    );
    const limit = VOICE_LIMITS[access.plan];
    if ((used[0]?.n ?? 0) >= limit) {
      return NextResponse.json(
        access.plan === "pro"
          ? { error: `That's your ${limit} spoken requests for the last 30 days. Everything still works by hand in your workspace.` }
          : { upgrade: true, error: `The free plan covers ${limit} spoken requests a month. Pro covers ${VOICE_LIMITS.pro}.` },
        { status: access.plan === "pro" ? 429 : 402 },
      );
    }
  }

  const fields: VoiceField[] = rows(body?.fields, 300)
    .map((f) => ({ key: str(f.key, 220), label: str(f.label, 200), value: str(f.value, 3100), kind: f.kind === "money" ? ("money" as const) : ("text" as const), ...(f.long === true ? { long: true } : {}) }))
    .filter((f) => f.key);
  const shares = rows(body?.shares, 60).map((s) => ({ key: str(s.key, 80), label: str(s.label, 200) })).filter((s) => s.key);
  const reply = await aiVoice({ said, intake, fields, shares, snapshot: str(body?.snapshot, 6000) });
  await logAi(access, "voice", !!reply);
  if (!reply) return NextResponse.json({ error: "I couldn't work that out just now. Try again in a moment." }, { status: 502 });
  return NextResponse.json({ ai: true, reply });
}
