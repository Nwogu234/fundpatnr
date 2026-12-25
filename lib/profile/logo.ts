import "server-only";
import { NextResponse } from "next/server";
import { safeFetchBytes } from "./discover";

const MAX = 2_000_000;

/** Fetches a logo and serves it: images only, at most 2 MB, and locked down so an SVG can never run script here. */
export async function logoResponse(url: string): Promise<NextResponse> {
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
