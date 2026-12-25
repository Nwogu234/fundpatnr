import { NextResponse, type NextRequest } from "next/server";
import { requireWorkspace } from "@/lib/auth";
import { logoResponse } from "@/lib/profile/logo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Serves the founder's logo from our own domain, so the deck preview, PDF and PowerPoint
 * export can use it (many sites block other domains from loading their images).
 */
export async function GET(req: NextRequest) {
  const access = await requireWorkspace();
  if (access.mode === "denied") return access.res;
  const url = req.nextUrl.searchParams.get("url") ?? "";
  if (!url || url.length > 1000) return NextResponse.json({ error: "Missing url" }, { status: 400 });
  return logoResponse(url);
}
