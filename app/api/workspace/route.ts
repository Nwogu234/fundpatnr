import { NextResponse, type NextRequest } from "next/server";
import { requireWorkspace } from "@/lib/auth";
import { loadOutreach, syncOutreach, validItems } from "@/lib/outreach-db";
import type { Workspace } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Returns the signed-in founder's workspace. The id comes from their session,
 * never from the query string. Outreach is read from public.outreach_items.
 */
export async function GET() {
  const access = await requireWorkspace();
  if (access.mode === "demo") return NextResponse.json({ workspace: null, demo: true });
  if (access.mode === "denied") return access.res;
  const { db, workspaceId, user } = access;

  const { data, error } = await db.from("workspaces").select("data, plan, updated_at").eq("id", workspaceId).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let outreach;
  try {
    outreach = await loadOutreach(db, workspaceId);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not load outreach" }, { status: 500 });
  }

  const stored = (data.data ?? {}) as Partial<Workspace>;
  const fresh = Object.keys(stored).length === 0;
  return NextResponse.json({
    email: user.email ?? null,
    fresh,
    workspace: fresh
      ? null
      : { ...stored, id: workspaceId, plan: data.plan === "pro" ? "pro" : "free", outreach, updatedAt: stored.updatedAt ?? data.updated_at },
    id: workspaceId,
    plan: data.plan === "pro" ? "pro" : "free",
  });
}

export async function POST(req: NextRequest) {
  const access = await requireWorkspace();
  if (access.mode === "demo") return NextResponse.json({ ok: true, demo: true });
  if (access.mode === "denied") return access.res;
  const { db, workspaceId } = access;

  const { workspace } = (await req.json().catch(() => ({}))) as { workspace?: Workspace };
  if (!workspace || typeof workspace !== "object") return NextResponse.json({ error: "Invalid workspace" }, { status: 400 });
  if (JSON.stringify(workspace).length > 500_000) return NextResponse.json({ error: "Workspace too large" }, { status: 413 });
  const items = validItems(workspace.outreach ?? []);
  if (!items) return NextResponse.json({ error: "Invalid outreach items" }, { status: 400 });

  // id and plan are owned by the server; outreach lives in its own table.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id: _id, plan: _plan, outreach: _outreach, ...rest } = workspace;
  const now = new Date().toISOString();
  const { error } = await db.from("workspaces").update({ data: rest, updated_at: now }).eq("id", workspaceId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  try {
    await syncOutreach(db, workspaceId, items, { deleteMissing: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not save outreach" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, id: workspaceId });
}
