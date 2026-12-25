import { NextResponse, type NextRequest } from "next/server";
import { sharedLogo } from "@/lib/documents-db";
import { logoResponse } from "@/lib/profile/logo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The founder's logo for a shared deck or summary. The address comes from their profile, never from the visitor. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const url = await sharedLogo((await params).token);
  return url ? logoResponse(url) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
