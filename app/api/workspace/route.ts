import { after, NextResponse, type NextRequest } from "next/server";
import { requireWorkspace } from "@/lib/auth";
import { noteCountry } from "@/lib/origins";
import { loadOutreach, syncOutreach, validItems } from "@/lib/outreach-db";
import type { Workspace } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Returns the signed-in founder's workspace. The id comes from their session,
 * never from the query string. Outreach is read from the outreach_items table.
 */
export async function GET(req: NextRequest) {
  const access = await requireWorkspace();
  if (access.mode === "demo") return NextResponse.json({ workspace: null, demo: true });
  if (access.mode === "denied") return access.res;
  const { db, userId, workspaceId, email, plan, admin } = access;
  const country = req.headers.get("x-vercel-ip-country");
  after(() => noteCountry(db, userId, country));

  try {
    const { rows } = await db.query<{ data: Partial<Workspace>; updated_at: Date }>(`select data, updated_at from workspaces where id = $1`, [workspaceId]);
    const stored = rows[0]?.data ?? {};
    const outreach = await loadOutreach(db, workspaceId);
    const fresh = Object.keys(stored).length === 0;
    return NextResponse.json({
      email,
      fresh,
      id: workspaceId,
      plan,
      admin,
      workspace: fresh
        ? null
        : { ...stored, id: workspaceId, plan, outreach, updatedAt: stored.updatedAt ?? rows[0].updated_at.toISOString() },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not load workspace" }, { status: 500 });
  }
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
  try {
    // The free export count only ever goes up: a browser can't reset it by saving a lower number.
    await db.query(
      `update workspaces
          set data = jsonb_set($2::jsonb, '{exportsUsed}', to_jsonb(greatest(coalesce((data->>'exportsUsed')::int, 0), coalesce(($2::jsonb->>'exportsUsed')::int, 0)))),
              updated_at = now()
        where id = $1`,
      [workspaceId, JSON.stringify(rest)],
    );
    await syncOutreach(db, workspaceId, items, { deleteMissing: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not save" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, id: workspaceId });
}
