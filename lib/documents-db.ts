import "server-only";
import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import type { WorkspaceAccess } from "./auth";
import { withBrand, DEFAULT_DESIGN } from "./deck-design";
import { isMadeId, opensInBrowser, type DocumentShare, type MadeId, type StoredDocument } from "./documents";
import { db, ensureSchema, UUID_RE } from "./server";
import type { DeckDesign, Intake, InvestorSummary, Slide, Workspace } from "./types";

type Access = Extract<WorkspaceAccess, { mode: "auth" }>;

/** All uploads together stop here, so documents can never fill the database the whole app runs on. */
export const TOTAL_STORAGE = 400 * 1024 * 1024;

/** An owner check in one place: this founder's, and either about them or in the business they have open. */
const MINE = `user_id = $1 and (workspace_id is null or workspace_id = $2)`;

export async function listDocuments(a: Access): Promise<StoredDocument[]> {
  const { rows } = await a.db.query(
    `select id, kind, name, mime, size, link_url, created_at from documents where ${MINE} order by created_at desc`,
    [a.userId, a.workspaceId],
  );
  return rows.map((r) => ({ id: r.id, kind: r.kind, name: r.name, mime: r.mime, size: r.size, linkUrl: r.link_url, createdAt: r.created_at.toISOString() }));
}

export async function listShares(a: Access): Promise<DocumentShare[]> {
  const { rows } = await a.db.query(
    `select token, doc, views, last_viewed_at, created_at from document_shares where ${MINE} and revoked_at is null`,
    [a.userId, a.workspaceId],
  );
  return rows.map((r) => ({ token: r.token, doc: r.doc, views: r.views, lastViewedAt: r.last_viewed_at?.toISOString() ?? null, createdAt: r.created_at.toISOString() }));
}

/** Bytes this account has stored, across all its businesses. */
export async function storageUsed(a: Access): Promise<number> {
  const { rows } = await a.db.query(`select coalesce(sum(size), 0)::bigint as n from documents where user_id = $1`, [a.userId]);
  return Number(rows[0].n);
}

export async function findDocument(a: Access, id: string) {
  if (!UUID_RE.test(id)) return null;
  const { rows } = await a.db.query<{ id: string; workspace_id: string | null; link_url: string | null }>(
    `select id, workspace_id, link_url from documents where ${MINE} and id = $3`,
    [a.userId, a.workspaceId, id],
  );
  return rows[0] ?? null;
}

/** Switches a link on (or returns the one already on). The caller has checked the document is theirs. */
export async function startShare(a: Access, doc: string, workspaceId: string | null): Promise<DocumentShare> {
  await a.db.query(
    `insert into document_shares (token, user_id, workspace_id, doc) values ($1, $2, $3, $4) on conflict do nothing`,
    [randomBytes(24).toString("base64url"), a.userId, workspaceId, doc],
  );
  const share = (await listShares(a)).find((s) => s.doc === doc);
  if (!share) throw new Error("Could not make the link");
  return share;
}

export async function stopShare(a: Access, doc: string) {
  await a.db.query(`update document_shares set revoked_at = now() where ${MINE} and doc = $3 and revoked_at is null`, [a.userId, a.workspaceId, doc]);
}

/* ------------------------------------------------ what a link holder sees */

export type SharedDocument =
  | { type: "file"; name: string; mime: string | null; size: number }
  | { type: "deck"; company: string; slides: Slide[]; design: DeckDesign; founderLine: string }
  | { type: "summary"; company: string; summary: InvestorSummary; design: DeckDesign; contact: string; intake: Pick<Intake, "founderName" | "stage" | "status" | "location" | "ask"> }
  | { type: "grant"; company: string; answers: { title: string; question?: string; body: string }[] };

interface ShareRow {
  user_id: number;
  doc: string;
  data: Partial<Workspace> | null;
}

/** The live share behind a token, or null when it was never made, is switched off, or its business was removed. */
async function liveShare(token: string): Promise<ShareRow | null> {
  const pool = db();
  if (!pool || !/^[\w-]{32}$/.test(token)) return null;
  await ensureSchema();
  const { rows } = await pool.query<ShareRow>(
    // archived_at arrives with multiple businesses; reading it through jsonb works with or without the column.
    `select s.user_id, s.doc, case when s.doc like 'file:%' then null else w.data end as data
       from document_shares s left join workspaces w on w.id = s.workspace_id
      where s.token = $1 and s.revoked_at is null
        and (s.workspace_id is null or (w.id is not null and ((to_jsonb(w) - 'data'::text) ->> 'archived_at') is null))`,
    [token],
  );
  return rows[0] ?? null;
}

/** Exactly what one share link shows and nothing else from the workspace. */
export async function loadShared(token: string): Promise<SharedDocument | null> {
  const s = await liveShare(token);
  if (!s) return null;
  if (s.doc.startsWith("file:")) {
    const { rows } = await db()!.query(`select name, mime, size from documents where id = $1 and user_id = $2 and link_url is null`, [s.doc.slice(5), s.user_id]);
    return rows[0] ? { type: "file", name: rows[0].name, mime: rows[0].mime, size: rows[0].size } : null;
  }
  const ws = s.data;
  if (!ws || !isMadeId(s.doc)) return null;
  return madeShared(s.doc, ws, token);
}

function madeShared(id: MadeId, ws: Partial<Workspace>, token: string): SharedDocument | null {
  const intake = ws.intake;
  const company = intake?.companyName?.trim() || ws.profile?.name || "Our company";
  const branded = withBrand(ws.deckDesign ?? DEFAULT_DESIGN, ws.profile);
  const design = { ...branded, logo: branded.logo ? `/s/${token}/logo` : undefined };
  if (id === "deck")
    return ws.slides?.length
      ? { type: "deck", company, slides: ws.slides, design, founderLine: [intake?.founderName?.trim(), intake?.location?.trim()].filter(Boolean).join(" · ") }
      : null;
  if (id === "summary")
    return ws.summary?.sections?.length
      ? {
          type: "summary",
          company,
          summary: ws.summary,
          design,
          contact: ws.profile?.website?.replace(/^https?:\/\//, "").replace(/\/$/, "") ?? "",
          intake: { founderName: intake?.founderName ?? "", stage: intake?.stage ?? "", status: intake?.status ?? "", location: intake?.location ?? "", ask: intake?.ask ?? 0 },
        }
      : null;
  return ws.grantAnswers?.length ? { type: "grant", company, answers: ws.grantAnswers.map((x) => ({ title: x.title, question: x.question, body: x.body })) } : null;
}

export async function sharedFile(token: string): Promise<NextResponse | null> {
  const s = await liveShare(token);
  return s?.doc.startsWith("file:") ? fileResponse(s.doc.slice(5), s.user_id) : null;
}

export async function sharedLogo(token: string): Promise<string | null> {
  const s = await liveShare(token);
  return s?.data?.profile?.logoUrl ?? null;
}

export async function countView(token: string, viewerId: number | null) {
  const s = await liveShare(token);
  if (!s || s.user_id === viewerId) return;
  await db()!.query(`update document_shares set views = views + 1, last_viewed_at = now() where token = $1`, [token]);
}

/** The stored file, for its owner or a live link. Never cached, so switching a link off works at once. */
export async function fileResponse(id: string, userId: number): Promise<NextResponse | null> {
  const { rows } = await db()!.query<{ name: string; mime: string; bytes: Buffer }>(
    `select d.name, d.mime, f.bytes from documents d join document_files f on f.document_id = d.id where d.id = $1 and d.user_id = $2`,
    [id, userId],
  );
  const d = rows[0];
  if (!d) return null;
  const name = encodeURIComponent(d.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return new NextResponse(new Uint8Array(d.bytes), {
    headers: {
      "content-type": d.mime,
      "content-disposition": `${opensInBrowser(d.mime) ? "inline" : "attachment"}; filename*=UTF-8''${name}`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex, nofollow",
      "referrer-policy": "no-referrer",
    },
  });
}
