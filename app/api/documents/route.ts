import { NextResponse, type NextRequest } from "next/server";
import { requireWorkspace } from "@/lib/auth";
import { fileType, kindOf, MAX_FILE_BYTES, sizeLabel, STORAGE_LIMIT, type DocumentsResponse } from "@/lib/documents";
import { listDocuments, listShares, storageUsed, TOTAL_STORAGE } from "@/lib/documents-db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Everything in the founder's folder: uploads, the links that are on, and space used. Never the files themselves. */
export async function GET() {
  const access = await requireWorkspace();
  if (access.mode === "demo") return NextResponse.json({ documents: [], shares: [], used: 0, limit: 0 } satisfies DocumentsResponse);
  if (access.mode === "denied") return access.res;
  const [documents, shares, used] = await Promise.all([listDocuments(access), listShares(access), storageUsed(access)]);
  return NextResponse.json({ documents, shares, used, limit: STORAGE_LIMIT[access.plan] } satisfies DocumentsResponse);
}

/** Adds a file, or a link to one kept elsewhere (Google Drive, a video). Form fields: kind, name, and file or link. */
export async function POST(req: NextRequest) {
  const access = await requireWorkspace();
  if (access.mode === "demo") return bad("Sign in to store documents.", 401);
  if (access.mode === "denied") return access.res;
  const form = await req.formData().catch(() => null);
  if (!form) return bad("That upload didn't arrive in one piece. Try again.");

  const kind = kindOf(String(form.get("kind") ?? ""));
  if (!kind) return bad("Choose what kind of document this is.");
  const workspaceId = kind.personal ? null : access.workspaceId;
  const typed = String(form.get("name") ?? "").trim().slice(0, 160);

  const link = String(form.get("link") ?? "").trim();
  if (link) {
    let url: URL;
    try { url = new URL(link); } catch { return bad("That doesn't look like a web link."); }
    if (url.protocol !== "https:" || link.length > 1000) return bad("Use a link that starts with https://");
    const { rowCount } = await access.db.query(
      `insert into documents (user_id, workspace_id, kind, name, link_url)
       select $1, $2, $3, $4, $5 where (select count(*) from documents where user_id = $1) < 300`,
      [access.userId, workspaceId, kind.id, typed || url.hostname, url.toString()],
    );
    return rowCount ? NextResponse.json({ ok: true }) : bad("Your folder is full. Delete something you no longer need.", 409);
  }

  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return bad("Choose a file first.");
  if (file.size > MAX_FILE_BYTES) return bad(`That file is ${sizeLabel(file.size)}. The most I can take is ${sizeLabel(MAX_FILE_BYTES)}. Keep it in Google Drive or Dropbox and add the link instead.`, 413);
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = fileType(file.name, bytes);
  if (!mime) return bad("I can take PDF, Word, Excel, PowerPoint, PNG and JPG files. Save it as one of those and try again.", 415);

  const limit = STORAGE_LIMIT[access.plan];
  const used = await storageUsed(access);
  if (used + file.size > limit) return bad(`That would go over your ${sizeLabel(limit)} of space. Delete something you no longer need, or add a link instead.`, 409);
  const { rows: total } = await access.db.query(`select coalesce(sum(size), 0)::bigint as n from documents`);
  if (Number(total[0].n) + file.size > TOTAL_STORAGE) return bad("I can't take more files right now. Add a link to it instead.", 503);

  await access.db.query(
    `with d as (insert into documents (user_id, workspace_id, kind, name, mime, size) values ($1, $2, $3, $4, $5, $6) returning id)
     insert into document_files (document_id, bytes) select id, $7 from d`,
    [access.userId, workspaceId, kind.id, file.name.slice(-160), mime, file.size, bytes],
  );
  return NextResponse.json({ ok: true });
}
