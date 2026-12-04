import "server-only";
import type { Pool } from "pg";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db, ensureSchema, signInReady } from "./server";

export type WorkspaceAccess =
  | { mode: "demo" }
  | { mode: "denied"; res: NextResponse }
  | { mode: "auth"; db: Pool; userId: number; email: string | null; workspaceId: string; plan: "free" | "pro" };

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

  return {
    mode: "auth",
    db: pool,
    userId,
    email: session.user.email ?? null,
    workspaceId: rows[0].id,
    plan: rows[0].plan === "pro" ? "pro" : "free",
  };
}
