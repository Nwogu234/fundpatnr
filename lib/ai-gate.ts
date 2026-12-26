import "server-only";
import { NextResponse } from "next/server";
import { ADMIN_LIMITS, type WorkspaceAccess } from "./auth";
import { ACCOUNT_BUSINESSES } from "./businesses";
import { AI_LIMITS, aiConfigured } from "./ai";
import { founderSpendGbp } from "./claude-usage";
import { FUNDERS_JUDGED, PRO_CLAUDE_GBP } from "./limits";

type AuthAccess = Extract<WorkspaceAccess, { mode: "auth" }>;

const OVER = "You've used all the AI help your plan includes for now. It's counted over the last 30 days, so more becomes available as your earlier use passes 30 days. Everything already saved stays here.";

/** The answer to send when this account has reached its limit in pounds, or null while there's some left. */
export async function overSpend(access: AuthAccess): Promise<NextResponse | null> {
  const cap = access.admin ? ADMIN_LIMITS.claudeGbp : access.plan === "pro" ? PRO_CLAUDE_GBP : Infinity;
  if (cap === Infinity || (await founderSpendGbp(access.db, access.accountId)) < cap) return null;
  return NextResponse.json({ ai: false, error: OVER }, { status: 429 });
}

/** How many more funders Claude may check in depth for this account right now. */
export async function fundersLeft(access: AuthAccess): Promise<number> {
  const { rows } = await access.db.query<{ n: number }>(
    `select coalesce(sum(funders_judged), 0)::int as n from founder_claude_usage where account_id = $1 and day > current_date - 30`, [access.accountId]);
  return Math.max(0, (access.admin ? ADMIN_LIMITS.fundersJudged : FUNDERS_JUDGED[access.plan]) - (rows[0]?.n ?? 0));
}

export async function countJudged(access: AuthAccess, n: number): Promise<void> {
  if (!n) return;
  await access.db.query(
    `insert into founder_claude_usage (account_id, funders_judged) values ($1, $2)
     on conflict (account_id, day) do update set funders_judged = founder_claude_usage.funders_judged + excluded.funders_judged`, [access.accountId, n])
    .catch((e) => console.error("counting checked funders failed", (e as Error).message));
}

/**
 * Claude only runs for signed-in founders (never in anonymous demo mode), within an hourly limit and a monthly limit in pounds.
 * `finishing` is for the next step of work already started, which the monthly limit doesn't cut off halfway.
 * Correcting a founder's wording ('tidy') has its own monthly limit and doesn't count here.
 * Returns null when the call may go ahead, or a response explaining why not.
 */
export async function aiGate(access: WorkspaceAccess, { finishing = false }: { finishing?: boolean } = {}): Promise<NextResponse | null> {
  if (access.mode === "denied") return access.res;
  if (access.mode !== "auth" || !aiConfigured()) return NextResponse.json({ ai: false }, { status: 404 });
  const { rows } = await access.db.query<{ n: number }>(
    `select count(*)::int as n from ai_runs where workspace_id in ${ACCOUNT_BUSINESSES} and kind <> 'tidy' and created_at >= now() - interval '60 minutes'`,
    [access.workspaceId],
  );
  if ((rows[0]?.n ?? 0) >= (access.admin ? ADMIN_LIMITS.aiPerHour : AI_LIMITS[access.plan])) {
    return NextResponse.json({ ai: false, error: "You've hit this hour's limit for AI writing. The built-in version is used until it resets." }, { status: 429 });
  }
  return finishing ? null : overSpend(access);
}

export async function logAi(access: AuthAccess, kind: string, ok: boolean) {
  await access.db
    .query(`insert into ai_runs (workspace_id, kind, ok) values ($1, $2, $3)`, [access.workspaceId, kind, ok])
    .catch((e) => console.error("ai_runs insert failed", e));
}

export const aiAvailable = (access: WorkspaceAccess): access is AuthAccess => access.mode === "auth" && aiConfigured();
