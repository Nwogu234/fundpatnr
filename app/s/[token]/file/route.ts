import { NextResponse, type NextRequest } from "next/server";
import { sharedFile } from "@/lib/documents-db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (await sharedFile(token)) ?? NextResponse.redirect(new URL(`/s/${encodeURIComponent(token)}`, req.nextUrl.origin));
}
