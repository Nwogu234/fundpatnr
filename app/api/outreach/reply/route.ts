import { NextResponse, type NextRequest } from "next/server";
import { aiAvailable, aiGate, logAi } from "@/lib/ai-gate";
import { requireWorkspace } from "@/lib/auth";
import { applyReply, markSent, replyAddress } from "@/lib/mail-tracking";
import { ITEM_ID_RE, loadOutreach } from "@/lib/outreach-db";
import { sortReply } from "@/lib/reply-sort";
import type { OutreachReply } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The address this founder forwards backers' replies to. */
export async function GET() {
  const access = await requireWorkspace();
  if (access.mode === "denied") return access.res;
  if (access.mode !== "auth") return NextResponse.json({ address: null });
  return NextResponse.json({ address: await replyAddress(access.db, access.workspaceId) });
}

/**
 * "Got a reply" / "I sent it" buttons.
 *   { itemId, action: "sent" }               the founder sent it without the hidden copy
 *   { itemId, action: "reply", text? }       a reply came in; with text, Claude sorts it
 */
export async function POST(req: NextRequest) {
  let body: { itemId?: string; action?: string; text?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const itemId = typeof body.itemId === "string" && ITEM_ID_RE.test(body.itemId) ? body.itemId : null;
  if (!itemId) return NextResponse.json({ error: "Which item?" }, { status: 400 });

  const access = await requireWorkspace();
  if (access.mode === "denied") return access.res;
  if (access.mode !== "auth") return NextResponse.json({ error: "Sign in to track replies." }, { status: 401 });

  const [item] = await loadOutreach(access.db, access.workspaceId, [itemId]);
  if (!item) return NextResponse.json({ error: "That item isn't in your workspace" }, { status: 404 });

  if (body.action === "sent") {
    await markSent(access.db, access.workspaceId, itemId, "founder");
    const [fresh] = await loadOutreach(access.db, access.workspaceId, [itemId]);
    return NextResponse.json({ item: fresh });
  }

  const text = typeof body.text === "string" ? body.text.trim().slice(0, 20000) : "";
  let reply: OutreachReply = { label: "other", summary: "", nextStep: "", receivedAt: new Date().toISOString(), by: "founder" };
  let sortedBy: "ai" | "founder" = "founder";

  if (text && aiAvailable(access)) {
    const blocked = await aiGate(access);
    if (!blocked) {
      const sorted = await sortReply(text, [item], `This reply answers item ${item.id}.`);
      await logAi(access, "reply_sort", !!sorted);
      if (sorted) {
        reply = sorted.reply;
        sortedBy = "ai";
      }
    }
  }
  if (sortedBy === "founder" && text) reply = { ...reply, summary: text.slice(0, 200) };

  await applyReply(access.db, access.workspaceId, itemId, reply, sortedBy === "ai" ? "reply_button_ai" : "reply_button");
  const [fresh] = await loadOutreach(access.db, access.workspaceId, [itemId]);
  return NextResponse.json({ item: fresh });
}
