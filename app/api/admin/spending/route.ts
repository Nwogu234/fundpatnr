import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { loadCosts } from "@/lib/admin";
import { setSpending, type Spending } from "@/lib/claude-usage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** What Claude and the searches have cost, and the stop button. */
export async function GET() {
  const a = await requireAdmin();
  if (a.res) return a.res;
  return NextResponse.json(await loadCosts(a.db));
}

const MODES: Spending[] = ["on", "background_off", "all_off"];

export async function POST(req: NextRequest) {
  const a = await requireAdmin();
  if (a.res) return a.res;
  const { mode } = (await req.json().catch(() => ({}))) as { mode?: Spending };
  if (!mode || !MODES.includes(mode)) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  await setSpending(mode);
  return NextResponse.json({ ok: true, mode });
}
