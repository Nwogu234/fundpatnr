import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { loadFunders } from "@/lib/admin-insights";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const a = await requireAdmin();
  if (a.res) return a.res;
  return NextResponse.json(await loadFunders(a.db));
}
