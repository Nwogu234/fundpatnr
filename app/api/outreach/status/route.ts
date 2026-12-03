import { NextResponse, type NextRequest } from "next/server";
import { env, supabase, UUID_RE } from "@/lib/server";
import type { OutreachStatus, Workspace } from "@/lib/types";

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

  const { data, error } = await db.from("workspaces").select("data").eq("id", workspaceId).maybeSingle();
  if (error || !data) return NextResponse.json({ error: "Workspace not found" }, { status: 404 });

  const ws = data.data as Workspace;
  const now = new Date().toISOString();
  let found = false;
  ws.outreach = (ws.outreach ?? []).map((o) => {
    if (o.id !== itemId) return o;
    found = true;
    return { ...o, status: next, updatedAt: now, lastError: undefined };
  });
  if (!found) return NextResponse.json({ error: "Item not found" }, { status: 404 });
  ws.updatedAt = now;

  await db.from("workspaces").update({ data: ws, updated_at: now }).eq("id", workspaceId);
  await db.from("outreach_events").insert({ workspace_id: workspaceId, item_id: itemId, status: next, source: "callback" }).then(() => {}, () => {});
  return NextResponse.json({ ok: true, status: next });
}
