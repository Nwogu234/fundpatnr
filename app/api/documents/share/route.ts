import { NextResponse, type NextRequest } from "next/server";
import { requireWorkspace } from "@/lib/auth";
import { isMadeId, madeDocuments } from "@/lib/documents";
import { findDocument, startShare, stopShare } from "@/lib/documents-db";
import type { Workspace } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Switches one document's link on or off. Body: { doc: "deck" | "summary" | "grant" | "file:<id>", on: boolean } */
export async function POST(req: NextRequest) {
  const access = await requireWorkspace();
  if (access.mode === "demo") return bad("Sign in to share documents.", 401);
  if (access.mode === "denied") return access.res;
  const { doc, on } = (await req.json().catch(() => ({}))) as { doc?: unknown; on?: unknown };
  if (typeof doc !== "string" || typeof on !== "boolean") return bad("Say which document, and on or off.");

  if (!on) {
    await stopShare(access, doc);
    return NextResponse.json({ share: null });
  }
  if (doc.startsWith("file:")) {
    const file = await findDocument(access, doc.slice(5));
    if (!file) return bad("I can't find that document.", 404);
    if (file.link_url) return bad("That one is already a link. Share it from where it's kept.");
    return NextResponse.json({ share: await startShare(access, `file:${file.id}`, file.workspace_id) });
  }
  if (!isMadeId(doc)) return bad("I can't find that document.", 404);
  const { rows } = await access.db.query<{ data: Partial<Workspace> }>(`select data from workspaces where id = $1`, [access.workspaceId]);
  const ws = rows[0]?.data ?? {};
  const made = madeDocuments({ slides: ws.slides ?? null, summary: ws.summary ?? null, grantAnswers: ws.grantAnswers ?? null }).find((d) => d.id === doc);
  if (!made?.exists) return bad("That one isn't written yet.", 409);
  return NextResponse.json({ share: await startShare(access, doc, access.workspaceId) });
}
