import { NextResponse, type NextRequest } from "next/server";
import { requireWorkspace } from "@/lib/auth";
import { fileResponse, findDocument, stopShare } from "@/lib/documents-db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };
const missing = () => NextResponse.json({ error: "I can't find that document." }, { status: 404 });

/** The founder's own copy of a file. */
export async function GET(_req: NextRequest, { params }: Params) {
  const access = await requireWorkspace();
  if (access.mode === "demo") return missing();
  if (access.mode === "denied") return access.res;
  const doc = await findDocument(access, (await params).id);
  return (doc && (await fileResponse(doc.id, access.userId))) || missing();
}

/** Deletes a document for good, and any link to it. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const access = await requireWorkspace();
  if (access.mode === "demo") return missing();
  if (access.mode === "denied") return access.res;
  const doc = await findDocument(access, (await params).id);
  if (!doc) return missing();
  await stopShare(access, `file:${doc.id}`);
  await access.db.query(`delete from documents where id = $1 and user_id = $2`, [doc.id, access.userId]);
  return NextResponse.json({ ok: true });
}
