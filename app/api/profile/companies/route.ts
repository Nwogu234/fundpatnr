import { NextResponse, type NextRequest } from "next/server";
import { requireWorkspace } from "@/lib/auth";
import { companiesHouseReady, searchCompanies } from "@/lib/profile/discover";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Searches Companies House by name or number, so the founder can pick their company. */
export async function GET(req: NextRequest) {
  const access = await requireWorkspace();
  if (access.mode === "denied") return access.res;
  if (!companiesHouseReady()) return NextResponse.json({ ready: false, items: [] });
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 120);
  const items = await searchCompanies(q);
  if (!items) return NextResponse.json({ ready: true, items: [], error: "Companies House didn't answer. Try again in a moment." }, { status: 502 });
  return NextResponse.json({ ready: true, items });
}
