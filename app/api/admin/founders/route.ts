import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { loadFounders } from "@/lib/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const a = await requireAdmin();
  if (a.res) return a.res;
  return NextResponse.json(await loadFounders(a.db));
}
