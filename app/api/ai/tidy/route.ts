import { NextResponse, type NextRequest } from "next/server";
import { aiAvailable, logAi, overSpend } from "@/lib/ai-gate";
import { requireWorkspace } from "@/lib/auth";
import { ACCOUNT_BUSINESSES } from "@/lib/businesses";
import { TIDY_LIMITS, worthTidying } from "@/lib/tidy";
import { aiTidy } from "@/lib/tidy-ai";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/**
 * Cleans up what a founder typed or spoke into one text box. Nothing is saved here: the box shows the
 * clean version and the founder can go back to their own words. It has its own monthly limit and
 * doesn't use up the hourly one for writing (lib/ai-gate.ts).
 */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (raw.length > 20_000) return NextResponse.json({ error: "That's too long to clean up." }, { status: 413 });
  const body = (() => { try { return JSON.parse(raw) as Record<string, unknown>; } catch { return null; } })();
  const text = typeof body?.text === "string" ? body.text : "";
  if (!worthTidying(text)) return NextResponse.json({ error: "There's nothing to clean up." }, { status: 400 });

  const access = await requireWorkspace();
  if (access.mode === "denied") return access.res;
  if (!aiAvailable(access)) return NextResponse.json({ ai: false }, { status: 404 });

  const { rows } = await access.db.query<{ n: number }>(
    `select count(*)::int as n from ai_runs where workspace_id in ${ACCOUNT_BUSINESSES} and kind = 'tidy' and created_at >= now() - interval '30 days'`,
    [access.workspaceId],
  );
  const limit = TIDY_LIMITS[access.admin ? "admin" : access.plan];
  if ((rows[0]?.n ?? 0) >= limit) return NextResponse.json({ limit }, { status: 429 });
  const over = await overSpend(access);
  if (over) return over;

  const max = Number(body?.maxLength);
  const tidied = await aiTidy({
    text,
    question: str(body?.question, 400),
    names: Array.isArray(body?.names) ? body.names.slice(0, 5).map((n) => str(n, 120)) : [],
    ...(Number.isInteger(max) && max > 0 ? { maxLength: max } : {}),
  });
  await logAi(access, "tidy", !!tidied);
  // No version we can trust: the box keeps the founder's own words.
  return NextResponse.json({ ai: true, tidied });
}
