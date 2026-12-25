import "server-only";
import type { Pool } from "pg";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db, ensureSchema, signInReady } from "./server";
import { FOUNDER_DAILY_SEARCHES } from "./funding/live-scout";

export type WorkspaceAccess =
  | { mode: "demo" }
  | { mode: "denied"; res: NextResponse }
  | { mode: "auth"; db: Pool; userId: number; email: string | null; workspaceId: string; plan: "free" | "pro"; admin: boolean };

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
} as const;

const deny = (error: string, status: number): WorkspaceAccess => ({ mode: "denied", res: NextResponse.json({ error }, { status }) });

/**
 * Resolves the caller's workspace from their verified Auth.js session.
 * Demo mode (no DATABASE_URL) returns { mode: "demo" } and callers keep the
 * localStorage behaviour. A workspaceId sent by the browser is never trusted.
 */
export async function requireWorkspace(): Promise<WorkspaceAccess> {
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

  // One workspace per user. The unique index on user_id makes the insert race-safe.
  await pool.query(
    `insert into workspaces (id, user_id) values (gen_random_uuid(), $1) on conflict (user_id) do nothing`,
    [userId],
  );
  const { rows } = await pool.query<{ id: string; plan: string }>(`select id, plan from workspaces where user_id = $1`, [userId]);
  if (!rows[0]) return deny("Could not open your workspace.", 500);

  const email = session.user.email ?? null;
  const admin = isAdminEmail(email);
  return {
    mode: "auth",
    db: pool,
    userId,
    email,
    workspaceId: rows[0].id,
    plan: admin || rows[0].plan === "pro" ? "pro" : "free",
    admin,
  };
}

/** For the admin area's API routes: the database for an admin, or the answer to send anyone else, who is told nothing is there. */
export async function requireAdmin(): Promise<{ res: NextResponse } | { res?: undefined; db: Pool; userId: number }> {
  const access = await requireWorkspace();
  if (access.mode === "denied") return { res: access.res };
  if (access.mode !== "auth" || !access.admin) return { res: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { db: access.db, userId: access.userId };
}

/** How many web searches a day this founder may use: Free, Pro, or the admin allowance. */
export function searchCap(access: Extract<WorkspaceAccess, { mode: "auth" }>): number {
  return access.admin ? ADMIN_LIMITS.searchesPerDay : FOUNDER_DAILY_SEARCHES[access.plan];
}
