import "server-only";
import { NextResponse } from "next/server";
import { ADMIN_LIMITS, type WorkspaceAccess } from "./auth";
import { ACCOUNT_BUSINESSES } from "./businesses";
import { AI_LIMITS, aiConfigured } from "./ai";

type AuthAccess = Extract<WorkspaceAccess, { mode: "auth" }>;

/**
 * Claude only runs for signed-in founders (never in anonymous demo mode), within an hourly limit.
 * Correcting a founder's wording ('tidy') has its own monthly limit and doesn't count here.
 * Returns null when the call may go ahead, or a response explaining why not.
 */
export async function aiGate(access: WorkspaceAccess): Promise<NextResponse | null> {
  if (access.mode === "denied") return access.res;
  if (access.mode !== "auth" || !aiConfigured()) return NextResponse.json({ ai: false }, { status: 404 });
  const { rows } = await access.db.query<{ n: number }>(
    `select count(*)::int as n from ai_runs where workspace_id in ${ACCOUNT_BUSINESSES} and kind <> 'tidy' and created_at >= now() - interval '60 minutes'`,
    [access.workspaceId],
  );
  if ((rows[0]?.n ?? 0) >= (access.admin ? ADMIN_LIMITS.aiPerHour : AI_LIMITS[access.plan])) {
    return NextResponse.json({ ai: false, error: "You've hit this hour's limit for AI writing. The built-in version is used until it resets." }, { status: 429 });
  }
  return null;
}

export async function logAi(access: AuthAccess, kind: string, ok: boolean) {
  await access.db
    .query(`insert into ai_runs (workspace_id, kind, ok) values ($1, $2, $3)`, [access.workspaceId, kind, ok])
    .catch((e) => console.error("ai_runs insert failed", e));
}

export const aiAvailable = (access: WorkspaceAccess): access is AuthAccess => access.mode === "auth" && aiConfigured();
