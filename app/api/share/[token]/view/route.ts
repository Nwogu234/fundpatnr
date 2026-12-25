import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { countView } from "@/lib/documents-db";
import { signInReady } from "@/lib/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Counts one opening of a share link. The founder's own visits don't count, and nothing about the visitor is kept. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  if (!signInReady()) return NextResponse.json({ ok: true });
  const viewer = Number((await auth())?.user?.id);
  await countView((await params).token, Number.isInteger(viewer) ? viewer : null);
  return NextResponse.json({ ok: true });
}
