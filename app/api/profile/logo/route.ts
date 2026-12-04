import { NextResponse, type NextRequest } from "next/server";
import { requireWorkspace } from "@/lib/auth";
import { safeFetchBytes } from "@/lib/profile/discover";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX = 2_000_000;

/**
 * Serves the founder's logo from our own domain, so the deck preview, PDF and PowerPoint
 * export can use it (many sites block other domains from loading their images).
 * Images only, at most 2 MB, and locked down so an SVG can never run script here.
 */
export async function GET(req: NextRequest) {
  const access = await requireWorkspace();
  if (access.mode === "denied") return access.res;
  const url = req.nextUrl.searchParams.get("url") ?? "";
  if (!url || url.length > 1000) return NextResponse.json({ error: "Missing url" }, { status: 400 });
  const r = await safeFetchBytes(url, "image/*", MAX);
  const type = (r?.type ?? "").split(";")[0].trim().toLowerCase();
  const ok = /^image\/(png|jpeg|gif|webp|svg\+xml|x-icon|vnd\.microsoft\.icon|avif)$/.test(type);
  if (!r || !ok || r.truncated) return NextResponse.json({ error: "Not an image we can use" }, { status: 404 });
  return new NextResponse(new Uint8Array(r.bytes), {
    headers: {
      "content-type": type,
      "cache-control": "private, max-age=86400",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "x-content-type-options": "nosniff",
    },
  });
}
