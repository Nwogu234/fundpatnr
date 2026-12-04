import "server-only";
import type { Pool } from "pg";
import type { OutreachItem, OutreachReply } from "./types";

export const ITEM_ID_RE = /^[\w.:-]{1,160}$/;
const MAX_ITEMS = 300;

const STATUSES: OutreachItem["status"][] = ["Draft", "Queued", "Sent / Applied", "Reply / Meeting"];

export interface OutreachRow {
  id: string;
  workspace_id: string;
  target_id: string | null;
  target_name: string | null;
  target_org: string | null;
  kind: string | null;
  channel: string | null;
  contact: string | null;
  subject: string | null;
  body: string | null;
  mode: string | null;
  approved: boolean | null;
  status: string | null;
  last_error: string | null;
  created_at: string | Date | null;
  updated_at: string | Date | null;
  reply?: OutreachReply | null;
}

const str = (v: unknown, max = 20000) => (typeof v === "string" ? v.slice(0, max) : "");
const iso = (v: unknown, fallback: string) => {
  const t = typeof v === "string" || v instanceof Date ? new Date(v) : null;
  return t && !Number.isNaN(t.getTime()) ? t.toISOString() : fallback;
};

export function itemToRow(i: OutreachItem, workspaceId: string, now = new Date().toISOString()): OutreachRow {
  return {
    id: i.id,
    workspace_id: workspaceId,
    target_id: str(i.targetId, 200),
    target_name: str(i.targetName, 300),
    target_org: str(i.targetOrg, 300),
    kind: str(i.kind, 40),
    channel: str(i.channel, 60),
    contact: str(i.contact, 500),
    subject: str(i.subject, 1000),
    body: str(i.body),
    mode: i.mode === "autopilot" ? "autopilot" : "review",
    approved: !!i.approved,
    status: STATUSES.includes(i.status) ? i.status : "Draft",
    last_error: i.lastError ? str(i.lastError, 1000) : null,
    created_at: iso(i.createdAt, now),
    updated_at: iso(i.updatedAt, now),
  };
}

export function rowToItem(r: OutreachRow): OutreachItem {
  const now = new Date().toISOString();
  return {
    id: r.id,
    targetId: r.target_id ?? "",
    targetName: r.target_name ?? "",
    targetOrg: r.target_org ?? "",
    kind: (r.kind as OutreachItem["kind"]) || "angel",
    channel: (r.channel as OutreachItem["channel"]) || "Direct Cold Email",
    contact: r.contact ?? "",
    subject: r.subject ?? "",
    body: r.body ?? "",
    mode: r.mode === "autopilot" ? "autopilot" : "review",
    approved: !!r.approved,
    status: STATUSES.includes(r.status as OutreachItem["status"]) ? (r.status as OutreachItem["status"]) : "Draft",
    createdAt: iso(r.created_at, now),
    updatedAt: iso(r.updated_at, now),
    ...(r.last_error ? { lastError: r.last_error } : {}),
    ...(r.reply ? { reply: r.reply } : {}),
  };
}

export async function loadOutreach(pool: Pool, workspaceId: string, ids?: string[]) {
  const { rows } = ids
    ? await pool.query<OutreachRow>(`select * from outreach_items where workspace_id = $1 and id = any($2::text[]) order by created_at`, [workspaceId, ids])
    : await pool.query<OutreachRow>(`select * from outreach_items where workspace_id = $1 order by created_at`, [workspaceId]);
  return rows.map(rowToItem);
}

export function validItems(raw: unknown): OutreachItem[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_ITEMS) return null;
  const items = raw.filter((x): x is OutreachItem => !!x && typeof x === "object" && typeof (x as OutreachItem).id === "string");
  return items.every((i) => ITEM_ID_RE.test(i.id)) ? items : null;
}

/**
 * Writes the browser's copy of outreach items, one row each, in one statement:
 * - a row owned by another workspace is never touched (ids are global);
 * - an existing row is only overwritten when the browser's copy is newer, so a
 *   status set by the worker callback isn't clobbered by a stale autosave.
 * With deleteMissing, rows the browser no longer has are removed.
 */
export async function syncOutreach(pool: Pool, workspaceId: string, items: OutreachItem[], { deleteMissing = false } = {}) {
  const rows = items.map((i) => itemToRow(i, workspaceId));
  if (rows.length) {
    await pool.query(
      `insert into outreach_items
         select * from jsonb_populate_recordset(null::outreach_items, $1::jsonb)
       on conflict (id) do update set
         target_id = excluded.target_id, target_name = excluded.target_name, target_org = excluded.target_org,
         kind = excluded.kind, channel = excluded.channel, contact = excluded.contact,
         subject = excluded.subject, body = excluded.body, mode = excluded.mode, approved = excluded.approved,
         status = excluded.status, last_error = excluded.last_error, updated_at = excluded.updated_at
       where outreach_items.workspace_id = excluded.workspace_id
         and (outreach_items.updated_at is null or outreach_items.updated_at < excluded.updated_at)`,
      [JSON.stringify(rows)],
    );
  }
  if (deleteMissing) {
    await pool.query(`delete from outreach_items where workspace_id = $1 and not (id = any($2::text[]))`, [workspaceId, items.map((i) => i.id)]);
  }
}
