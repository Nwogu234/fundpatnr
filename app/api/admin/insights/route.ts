import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { loadInsights } from "@/lib/admin-insights";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const a = await requireAdmin();
  if (a.res) return a.res;
  return NextResponse.json(await loadInsights(a.db));
}
