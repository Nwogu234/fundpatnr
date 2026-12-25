import { NextResponse } from "next/server";
import { requireWorkspace } from "@/lib/auth";
import { PRIVACY } from "@/lib/policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Whether this founder joined before the privacy policy last changed and hasn't been told yet. */
export async function GET() {
  const access = await requireWorkspace({ orFirst: true });
  if (access.mode === "demo") return NextResponse.json({ tell: false });
  if (access.mode === "denied") return access.res;
  const { rowCount } = await access.db.query(
    `select 1 from workspaces w where w.id = $1 and w.created_at < $3::date + 1
        and not exists (select 1 from policy_notices n where n.user_id = $2 and n.version >= $3::date)`,
    [access.accountId, access.userId, PRIVACY.version],
  );
  return NextResponse.json({ tell: !!rowCount });
}

/** They've seen it. */
export async function POST() {
  const access = await requireWorkspace({ orFirst: true });
  if (access.mode === "demo") return NextResponse.json({ ok: true });
  if (access.mode === "denied") return access.res;
  await access.db.query(
    `insert into policy_notices (user_id, version) values ($1, $2) on conflict (user_id) do update set version = excluded.version, seen_at = now()`,
    [access.userId, PRIVACY.version],
  );
  return NextResponse.json({ ok: true });
}
