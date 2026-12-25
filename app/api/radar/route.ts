import { NextResponse } from "next/server";
import { requireWorkspace } from "@/lib/auth";
import { listLeads } from "@/lib/funding/radar";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Admins only: what the social media radar has sent in, and how each automatic check went. */
export async function GET() {
  const access = await requireWorkspace();
  if (access.mode === "denied") return access.res;
  if (access.mode !== "auth" || !access.admin) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ leads: await listLeads(access.db) });
}
