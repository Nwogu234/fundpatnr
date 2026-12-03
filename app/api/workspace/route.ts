import { NextResponse, type NextRequest } from "next/server";
import { supabase, UUID_RE } from "@/lib/server";
import type { Workspace } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const db = supabase();
  if (!db) return NextResponse.json({ workspace: null, demo: true });
  const id = req.nextUrl.searchParams.get("id") || "";
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  const { data, error } = await db.from("workspaces").select("data, plan").eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ workspace: null });
  return NextResponse.json({ workspace: { ...(data.data as Workspace), plan: data.plan } });
}

export async function POST(req: NextRequest) {
  const db = supabase();
  if (!db) return NextResponse.json({ ok: true, demo: true });
  const { workspace } = (await req.json().catch(() => ({}))) as { workspace?: Workspace };
  if (!workspace || !UUID_RE.test(workspace.id)) return NextResponse.json({ error: "Invalid workspace" }, { status: 400 });
  if (JSON.stringify(workspace).length > 500_000) return NextResponse.json({ error: "Workspace too large" }, { status: 413 });

  // The plan column is owned by the server (set it from a Stripe webhook or the dashboard);
  // the client copy never upgrades itself in the database.
  const { error } = await db.from("workspaces").upsert(
    { id: workspace.id, data: { ...workspace, plan: undefined }, updated_at: new Date().toISOString() },
    { onConflict: "id", ignoreDuplicates: false },
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
