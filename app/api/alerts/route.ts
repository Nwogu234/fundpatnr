import { NextResponse, type NextRequest } from "next/server";
import { requireWorkspace } from "@/lib/auth";
import { FREE_MATCH_LIMIT } from "@/lib/limits";
import { MAX_ALERTS, addAlert, listAlerts, listMissed, removeAlert } from "@/lib/funding/alerts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * The founder's watchlist: good-fit programmes they missed (Free sees the top few in full
 * and the rest as a teaser) and their funding alerts (Pro).
 */
export async function GET() {
  const access = await requireWorkspace();
  if (access.mode === "denied") return access.res;
  if (access.mode !== "auth") return NextResponse.json({ missed: [], alerts: [], plan: "free", max: MAX_ALERTS });
  const [missed, alerts] = await Promise.all([listMissed(access.db, access.workspaceId), listAlerts(access.db, access.workspaceId)]);
  const shown = access.plan === "pro"
    ? missed
    : missed.map((m, i) => (i < FREE_MATCH_LIMIT ? m : { ...m, name: "Hidden opportunity", org: null, url: null, summary: null, why: null, locked: true }));
  return NextResponse.json({ missed: shown, alerts, plan: access.plan, max: MAX_ALERTS });
}

/** { targetId: "programme-<id>", on: true | false } turns an alert on or off. */
export async function POST(req: NextRequest) {
  let body: { targetId?: string; on?: boolean };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const access = await requireWorkspace();
  if (access.mode === "denied") return access.res;
  if (access.mode !== "auth") return NextResponse.json({ error: "Alerts need an account, so I know where to email you." }, { status: 403 });
  if (!body.targetId) return NextResponse.json({ error: "Missing targetId" }, { status: 400 });
  if (body.on === false) {
    await removeAlert(access.db, access.workspaceId, body.targetId);
    return NextResponse.json({ ok: true, on: false });
  }
  if (access.plan !== "pro") return NextResponse.json({ error: "Funding alerts are part of Pro.", upgrade: true }, { status: 402 });
  const r = await addAlert(access.db, access.workspaceId, body.targetId);
  if (r === "full") return NextResponse.json({ error: `You're watching ${MAX_ALERTS}, the most at once. Turn one off to add another.` }, { status: 409 });
  if (r === "not_programme") return NextResponse.json({ error: "I can only set alerts on grants and programmes with application rounds." }, { status: 400 });
  return NextResponse.json({ ok: true, on: true });
}
