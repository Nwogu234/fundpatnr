import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { OutreachItem } from "./types";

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
  created_at: string | null;
  updated_at: string | null;
}

const str = (v: unknown, max = 20000) => (typeof v === "string" ? v.slice(0, max) : "");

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
    created_at: i.createdAt || now,
    updated_at: i.updatedAt || now,
  };
}

export function rowToItem(r: OutreachRow): OutreachItem {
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
    createdAt: r.created_at ?? new Date().toISOString(),
    updatedAt: r.updated_at ?? new Date().toISOString(),
    ...(r.last_error ? { lastError: r.last_error } : {}),
  };
}

export async function loadOutreach(db: SupabaseClient, workspaceId: string, ids?: string[]) {
  let q = db.from("outreach_items").select("*").eq("workspace_id", workspaceId);
  if (ids) q = q.in("id", ids);
  const { data, error } = await q.order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return ((data ?? []) as OutreachRow[]).map(rowToItem);
}

export function validItems(raw: unknown): OutreachItem[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_ITEMS) return null;
  const items = raw.filter((x): x is OutreachItem => !!x && typeof x === "object" && typeof (x as OutreachItem).id === "string");
  return items.every((i) => ITEM_ID_RE.test(i.id)) ? items : null;
}

/**
 * Writes the client's copy of outreach items to outreach_items, one row each.
 * - Rows owned by another workspace are never touched (ids are global).
 * - A row is only overwritten when the client's copy is newer, so a status set
 *   by the worker callback isn't clobbered by a stale autosave.
 * - With deleteMissing, rows the client no longer has are removed.
 */
export async function syncOutreach(db: SupabaseClient, workspaceId: string, items: OutreachItem[], { deleteMissing = false } = {}) {
  const ids = items.map((i) => i.id);
  const existing = new Map<string, { workspace_id: string; updated_at: string | null }>();
  if (ids.length) {
    const { data, error } = await db.from("outreach_items").select("id, workspace_id, updated_at").in("id", ids);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) existing.set(r.id as string, r as { workspace_id: string; updated_at: string | null });
  }
  const rows = items
    .filter((i) => {
      const cur = existing.get(i.id);
      if (!cur) return true;
      if (cur.workspace_id !== workspaceId) return false;
      return !cur.updated_at || Date.parse(i.updatedAt) > Date.parse(cur.updated_at);
    })
    .map((i) => itemToRow(i, workspaceId));
  if (rows.length) {
    const { error } = await db.from("outreach_items").upsert(rows, { onConflict: "id" });
    if (error) throw new Error(error.message);
  }
  if (deleteMissing) {
    let del = db.from("outreach_items").delete().eq("workspace_id", workspaceId);
    if (ids.length) del = del.not("id", "in", `(${ids.map((id) => `"${id}"`).join(",")})`);
    const { error } = await del;
    if (error) throw new Error(error.message);
  }
  return { written: rows.length, skipped: items.length - rows.length };
}
