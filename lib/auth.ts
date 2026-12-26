import "server-only";
import type { Pool } from "pg";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { openPayer } from "./claude-usage";
import { BUSINESS_HEADER, BUSINESS_LIMITS } from "./limits";
import { db, ensureSchema, signInReady, UUID_RE } from "./server";
import { FOUNDER_DAILY_SEARCHES } from "./funding/live-scout";

export type WorkspaceAccess =
  | { mode: "demo" }
  | { mode: "denied"; res: NextResponse }
  | {
      mode: "auth"; db: Pool; userId: number; email: string | null;
      /** The business this request is about. */
      workspaceId: string;
      /** The founder's first business, which holds the plan and stands for the whole account. */
      accountId: string;
      plan: "free" | "pro"; admin: boolean;
    };

/**
 * Admins are listed by email in the ADMIN_EMAILS server setting (comma-separated), never in the
 * database or anything a founder can send, so nobody can make themselves an admin. An admin always
 * has Pro without paying, and much higher limits (see ADMIN_LIMITS) so testing never gets stuck.
 */
export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const list = (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}

/** Admin limits: far above Pro, but still finite, so a stuck loop can't run up paid search or Claude bills. */
export const ADMIN_LIMITS = {
  aiPerHour: 300,
  liveScoutsPerHour: 50,
  moreLikePerDay: 10,
  searchesPerDay: 300,
  researchPerMonth: 40,
  businesses: 10,
  claudeGbp: 20,
  fundersJudged: 1000,
} as const;

const deny = (error: string, status: number): WorkspaceAccess => ({ mode: "denied", res: NextResponse.json({ error }, { status }) });

/**
 * Resolves the caller's workspace from their verified Auth.js session.
 * Demo mode (no DATABASE_URL) returns { mode: "demo" } and callers keep the
 * localStorage behaviour. The browser names the business it has open in a header, which only
 * counts if that business is on the signed-in founder's own account. With no header it is their
 * first one. If the named business can't be opened the request is refused, never quietly sent to
 * another business, unless the caller passes orFirst (loading the page, managing the list).
 */
export async function requireWorkspace({ orFirst = false }: { orFirst?: boolean } = {}): Promise<WorkspaceAccess> {
  const payer = openPayer();
  const pool = db();
  if (!pool) return { mode: "demo" };
  if (!signInReady()) return deny("Sign-in isn't configured. Set AUTH_SECRET, AUTH_RESEND_KEY and EMAIL_FROM.", 503);

  try {
    await ensureSchema();
  } catch (e) {
    return deny(`Database unavailable: ${e instanceof Error ? e.message : "error"}`, 503);
  }

  const session = await auth();
  const userId = Number(session?.user?.id);
  if (!session?.user || !Number.isInteger(userId)) return deny("Please sign in.", 401);

  // The first business, one per user. The unique index on user_id makes the insert race-safe.
  await pool.query(
    `insert into workspaces (id, user_id) values (gen_random_uuid(), $1) on conflict (user_id) do nothing`,
    [userId],
  );
  const { rows } = await pool.query<{ id: string; plan: string }>(`select id, plan from workspaces where user_id = $1`, [userId]);
  if (!rows[0]) return deny("Could not open your workspace.", 500);

  const email = session.user.email ?? null;
  const admin = isAdminEmail(email);
  const accountId = rows[0].id;
  payer.accountId = accountId;
  const plan = admin || rows[0].plan === "pro" ? "pro" : "free";

  let workspaceId = accountId;
  const asked = (await headers()).get(BUSINESS_HEADER);
  if (asked && asked !== accountId) {
    const found = UUID_RE.test(asked)
      ? await pool.query(`select 1 from workspaces where id = $1 and parent_id = $2 and archived_at is null`, [asked, accountId])
      : null;
    if (found?.rows.length && plan === "pro") workspaceId = asked;
    else if (!orFirst) return found?.rows.length ? deny("This business needs Pro. It's saved, and opens again when you upgrade.", 402) : deny("That business isn't on your account any more. Reload the page.", 404);
  }

  return {
    mode: "auth",
    db: pool,
    userId,
    email,
    workspaceId,
    accountId,
    plan,
    admin,
  };
}

/** For the admin area's API routes: the database for an admin, or the answer to send anyone else, who is told nothing is there. */
export async function requireAdmin(): Promise<{ res: NextResponse } | { res?: undefined; db: Pool; userId: number }> {
  const access = await requireWorkspace({ orFirst: true });
  if (access.mode === "denied") return { res: access.res };
  if (access.mode !== "auth" || !access.admin) return { res: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { db: access.db, userId: access.userId };
}

/** How many web searches a day this founder may use: Free, Pro, or the admin allowance. */
export function searchCap(access: Extract<WorkspaceAccess, { mode: "auth" }>): number {
  return access.admin ? ADMIN_LIMITS.searchesPerDay : FOUNDER_DAILY_SEARCHES[access.plan];
}

/** How many businesses this account may hold. */
export function businessLimit(access: Extract<WorkspaceAccess, { mode: "auth" }>): number {
  return access.admin ? ADMIN_LIMITS.businesses : BUSINESS_LIMITS[access.plan];
}
