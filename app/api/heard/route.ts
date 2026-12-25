import { NextResponse, type NextRequest } from "next/server";
import { requireWorkspace } from "@/lib/auth";
import { HEARD } from "@/lib/origins";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Whether to ask this founder how they heard about us. */
export async function GET() {
  const access = await requireWorkspace({ orFirst: true });
  if (access.mode === "demo") return NextResponse.json({ ask: false });
  if (access.mode === "denied") return access.res;
  const { rowCount } = await access.db.query(`select 1 from heard_from where user_id = $1`, [access.userId]);
  return NextResponse.json({ ask: !rowCount });
}

export async function POST(req: NextRequest) {
  const access = await requireWorkspace({ orFirst: true });
  if (access.mode === "demo") return NextResponse.json({ ok: true });
  if (access.mode === "denied") return access.res;
  const { answer } = (await req.json().catch(() => ({}))) as { answer?: unknown };
  if (typeof answer !== "string" || !(answer === "skipped" || Object.hasOwn(HEARD, answer))) {
    return NextResponse.json({ error: "Pick one of the answers." }, { status: 400 });
  }
  await access.db.query(`insert into heard_from (user_id, answer) values ($1, $2) on conflict (user_id) do nothing`, [access.userId, answer]);
  return NextResponse.json({ ok: true });
}
