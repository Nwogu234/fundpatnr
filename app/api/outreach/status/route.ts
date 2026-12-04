import { NextResponse, type NextRequest } from "next/server";
import { db, ensureSchema, env, UUID_RE } from "@/lib/server";
import { ITEM_ID_RE } from "@/lib/outreach-db";
import type { OutreachStatus } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAP: Record<string, OutreachStatus> = {
  queued: "Queued",
  sent: "Sent / Applied",
  applied: "Sent / Applied",
  replied: "Reply / Meeting",
  meeting: "Reply / Meeting",
};

/**
 * Callback for outreach workers. Requires a database (DATABASE_URL) + OUTREACH_WEBHOOK_SECRET.
 * Body: { workspaceId, itemId, status: "queued"|"sent"|"applied"|"replied"|"meeting" }
 * Header: x-fundpatnr-secret: <OUTREACH_WEBHOOK_SECRET>
 */
export async function POST(req: NextRequest) {
  if (!env.outreachSecret || req.headers.get("x-fundpatnr-secret") !== env.outreachSecret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const pool = db();
  if (!pool) return NextResponse.json({ error: "Database not configured" }, { status: 501 });

  const { workspaceId, itemId, status } = (await req.json().catch(() => ({}))) as { workspaceId?: string; itemId?: string; status?: string };
  const next = status ? MAP[status.toLowerCase()] : undefined;
  if (!workspaceId || !UUID_RE.test(workspaceId) || !itemId || !next) {
    return NextResponse.json({ error: "workspaceId, itemId and a valid status are required" }, { status: 400 });
  }

  if (!ITEM_ID_RE.test(itemId)) return NextResponse.json({ error: "Invalid itemId" }, { status: 400 });

  // One atomic row update, scoped to the workspace. No read-modify-write of the
  // whole workspace, so concurrent callbacks and autosaves can't overwrite each other.
  await ensureSchema();
  const { rowCount } = await pool.query(
    `update outreach_items set status = $1, last_error = null, updated_at = now() where id = $2 and workspace_id = $3`,
    [next, itemId, workspaceId],
  );
  if (!rowCount) return NextResponse.json({ error: "Item not found" }, { status: 404 });

  await pool
    .query(`insert into outreach_events (workspace_id, item_id, status, source) values ($1, $2, $3, 'callback')`, [workspaceId, itemId, next])
    .catch((e) => console.error("outreach_events insert failed", e));
  return NextResponse.json({ ok: true, status: next });
}
