import { NextResponse, type NextRequest } from "next/server";
import { businessLimit, requireWorkspace } from "@/lib/auth";
import { addBusiness, removeBusiness, restoreBusiness } from "@/lib/businesses";
import { UUID_RE } from "@/lib/server";
import type { Intake } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Adds, removes or brings back a business on the signed-in founder's account. */
export async function POST(req: NextRequest) {
  const access = await requireWorkspace({ orFirst: true });
  if (access.mode === "demo") return NextResponse.json({ error: "Sign in to keep more than one business." }, { status: 400 });
  if (access.mode === "denied") return access.res;
  const body = (await req.json().catch(() => ({}))) as { action?: string; id?: string; name?: string };
  const limit = businessLimit(access);
  const full = () =>
    access.plan === "pro"
      ? NextResponse.json({ error: `Pro holds ${limit} businesses, and you have ${limit}. Remove one to make room.` }, { status: 409 })
      : NextResponse.json({ upgrade: true, error: "The free plan holds one business. Go Pro to add another." }, { status: 402 });

  try {
    if (body.action === "add") {
      const name = String(body.name ?? "").trim().slice(0, 120);
      if (!name) return NextResponse.json({ error: "What's the business called?" }, { status: 400 });
      // The founder is the same person, so their name carries over. Everything else starts clean.
      const { rows } = await access.db.query<{ founder: string | null }>(`select data->'intake'->>'founderName' as founder from workspaces where id = $1`, [access.workspaceId]);
      const intake: Intake = { founderName: rows[0]?.founder ?? "", companyName: name, building: "", stage: "", spend: "", status: "", location: "", ask: 50000, moveTo: "" };
      const id = await addBusiness(access.db, access.accountId, limit, intake);
      return id ? NextResponse.json({ ok: true, id }) : full();
    }

    const id = String(body.id ?? "");
    if (!UUID_RE.test(id)) return NextResponse.json({ error: "Which business?" }, { status: 400 });
    if (body.action === "remove") {
      const ok = await removeBusiness(access.db, access.accountId, id);
      return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "That business can't be removed." }, { status: 404 });
    }
    if (body.action === "restore") {
      const r = await restoreBusiness(access.db, access.accountId, limit, id);
      if (r === "full") return full();
      return r === "ok" ? NextResponse.json({ ok: true, id }) : NextResponse.json({ error: "That business isn't on your account." }, { status: 404 });
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (e) {
    console.error("businesses failed", e);
    return NextResponse.json({ error: "That didn't save. Try again in a minute." }, { status: 500 });
  }
}
