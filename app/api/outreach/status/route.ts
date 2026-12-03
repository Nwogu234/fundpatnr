import { NextResponse, type NextRequest } from "next/server";
import { env, supabase, UUID_RE } from "@/lib/server";
import { ITEM_ID_RE } from "@/lib/outreach-db";
import type { OutreachStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAP: Record<string, OutreachStatus> = {
  queued: "Queued",
  sent: "Sent / Applied",
  applied: "Sent / Applied",
  replied: "Reply / Meeting",
  meeting: "Reply / Meeting",
};

/**
 * Callback for outreach workers. Requires Supabase + OUTREACH_WEBHOOK_SECRET.
 * Body: { workspaceId, itemId, status: "queued"|"sent"|"applied"|"replied"|"meeting" }
 * Header: x-fundpatnr-secret: <OUTREACH_WEBHOOK_SECRET>
 */
export async function POST(req: NextRequest) {
  if (!env.outreachSecret || req.headers.get("x-fundpatnr-secret") !== env.outreachSecret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = supabase();
  if (!db) return NextResponse.json({ error: "Supabase not configured" }, { status: 501 });

  const { workspaceId, itemId, status } = (await req.json().catch(() => ({}))) as { workspaceId?: string; itemId?: string; status?: string };
  const next = status ? MAP[status.toLowerCase()] : undefined;
  if (!workspaceId || !UUID_RE.test(workspaceId) || !itemId || !next) {
    return NextResponse.json({ error: "workspaceId, itemId and a valid status are required" }, { status: 400 });
  }

  if (!ITEM_ID_RE.test(itemId)) return NextResponse.json({ error: "Invalid itemId" }, { status: 400 });

  // One atomic row update, scoped to the workspace. No read-modify-write of the
  // whole workspace, so concurrent callbacks and autosaves can't overwrite each other.
  const now = new Date().toISOString();
  const { data, error } = await db
    .from("outreach_items")
    .update({ status: next, last_error: null, updated_at: now })
    .eq("id", itemId)
    .eq("workspace_id", workspaceId)
    .select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data || data.length === 0) return NextResponse.json({ error: "Item not found" }, { status: 404 });

  await db.from("outreach_events").insert({ workspace_id: workspaceId, item_id: itemId, status: next, source: "callback" }).then(() => {}, () => {});
  return NextResponse.json({ ok: true, status: next });
}
