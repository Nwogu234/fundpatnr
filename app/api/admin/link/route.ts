import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { spending } from "@/lib/claude-usage";
import { addLink, cleanLink, takeOut } from "@/lib/funding/admin-links";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 180;

/** { url } reads a funding page and offers it to founders. { url, action: "remove" } takes it out again. */
export async function POST(req: NextRequest) {
  const a = await requireAdmin();
  if (a.res) return a.res;
  const body = (await req.json().catch(() => ({}))) as { url?: unknown; action?: unknown };
  const url = typeof body.url === "string" && body.url.length < 2000 ? cleanLink(body.url) : null;
  if (!url) return NextResponse.json({ error: "That doesn't look like a web link. Copy the whole address from your browser." }, { status: 400 });
  if (body.action === "remove") return NextResponse.json({ ok: true, removed: await takeOut(a.db, url) });
  if ((await spending()) === "all_off") return NextResponse.json({ error: "Spending is stopped, so I can't read pages. Turn it back on from Costs first." }, { status: 409 });
  try {
    return NextResponse.json(await addLink(a.db, url));
  } catch (e) {
    const reason = (e as Error).message;
    console.error(`admin link failed for ${url}: ${reason}`);
    const plain = /^(That's|I couldn't)/.test(reason) ? reason
      : /daily Claude cap/.test(reason) ? "I've read as many pages as I'm allowed today. Paste it again tomorrow."
      : "I opened the page but couldn't make sense of it. Try again in a few minutes.";
    return NextResponse.json({ error: plain }, { status: 502 });
  }
}
