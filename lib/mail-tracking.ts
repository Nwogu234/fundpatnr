import "server-only";
import { randomBytes } from "node:crypto";
import type { Pool } from "pg";
import { hashValue } from "./funding/db";
import { statusForLabel } from "./reply-sort";
import type { OutreachReply, OutreachStatus } from "./types";

/**
 * Tracking addresses on the receiving subdomain (INBOUND_DOMAIN, e.g. in.fundpatnr.com):
 *   s-<token>@  hidden Bcc on one outreach email; its arrival marks that item Sent
 *   r-<token>@  one per workspace; the founder forwards backers' replies here
 * Tokens are random, so an address can't be guessed from an item or workspace id.
 */
export const inboundDomain = () => (process.env.INBOUND_DOMAIN || "").trim().toLowerCase();
export const trackingOn = () => !!inboundDomain();

/**
 * True when an email was sent to the social radar's own address, radar-<RADAR_INBOX_TOKEN>@INBOUND_DOMAIN.
 * The token is a server setting, so the address can't be guessed from this public code.
 */
export function isRadarMail(recipients: string[]): boolean {
  const token = (process.env.RADAR_INBOX_TOKEN || "").trim().toLowerCase();
  if (!token || !inboundDomain()) return false;
  const want = `radar-${token}@${inboundDomain()}`;
  return recipients.some((raw) => (raw.match(/<([^>]+)>/)?.[1] ?? raw).trim().toLowerCase() === want);
}

type Kind = "send" | "reply";
const PREFIX: Record<Kind, string> = { send: "s", reply: "r" };

const newToken = () => randomBytes(10).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12).padEnd(12, "0");

async function tokenFor(pool: Pool, workspaceId: string, kind: Kind, itemId: string | null): Promise<string> {
  const found = await pool.query<{ token: string }>(
    `select token from mail_tokens where workspace_id = $1 and kind = $2 and item_id is not distinct from $3`,
    [workspaceId, kind, itemId],
  );
  if (found.rows[0]) return found.rows[0].token;
  const token = newToken();
  const ins = await pool.query<{ token: string }>(
    `insert into mail_tokens (token, workspace_id, item_id, kind) values ($1, $2, $3, $4)
       on conflict (workspace_id, item_id, kind) do update set kind = excluded.kind
       returning token`,
    [token, workspaceId, itemId, kind],
  );
  return ins.rows[0].token;
}

const address = (kind: Kind, token: string) => `${PREFIX[kind]}-${token}@${inboundDomain()}`;

/** The hidden Bcc address for one outreach email, or null when receiving isn't set up. */
export async function sendAddress(pool: Pool, workspaceId: string, itemId: string): Promise<string | null> {
  if (!trackingOn()) return null;
  return address("send", await tokenFor(pool, workspaceId, "send", itemId));
}

/** The address a founder forwards replies to, or null when receiving isn't set up. */
export async function replyAddress(pool: Pool, workspaceId: string): Promise<string | null> {
  if (!trackingOn()) return null;
  return address("reply", await tokenFor(pool, workspaceId, "reply", null));
}

export interface TrackedAddress {
  kind: Kind;
  workspaceId: string;
  itemId: string | null;
}

/** Finds our tracking addresses among an email's recipients and resolves them. */
export async function resolveRecipients(pool: Pool, recipients: string[]): Promise<TrackedAddress[]> {
  const domain = inboundDomain();
  if (!domain) return [];
  const tokens = new Map<string, Kind>();
  for (const raw of recipients) {
    const addr = (raw.match(/<([^>]+)>/)?.[1] ?? raw).trim().toLowerCase();
    const m = addr.match(/^([sr])-([a-z0-9]{6,40})@(.+)$/);
    if (m && m[3] === domain) tokens.set(m[2], m[1] === "s" ? "send" : "reply");
  }
  if (!tokens.size) return [];
  const { rows } = await pool.query<{ token: string; workspace_id: string; item_id: string | null; kind: Kind }>(
    `select token, workspace_id, item_id, kind from mail_tokens where token = any($1::text[])`,
    [[...tokens.keys()]],
  );
  return rows.filter((r) => tokens.get(r.token) === r.kind).map((r) => ({ kind: r.kind, workspaceId: r.workspace_id, itemId: r.item_id }));
}

/** Prefilled compose links. Gmail and Outlook on the web, plus mailto for any other app. */
export function composeLinks(m: { to: string; subject: string; body: string; bcc: string | null }) {
  const q = (o: Record<string, string>) =>
    Object.entries(o)
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join("&");
  const bcc = m.bcc ?? "";
  return {
    gmail: `https://mail.google.com/mail/?view=cm&fs=1&${q({ to: m.to, bcc, su: m.subject, body: m.body })}`,
    outlook: `https://outlook.office.com/mail/deeplink/compose?${q({ to: m.to, bcc, subject: m.subject, body: m.body })}`,
    mailto: `mailto:${m.to}?${q({ bcc, subject: m.subject, body: m.body })}`,
  };
}

/** Marks an item Sent when its hidden copy arrives. Only moves it forward from Draft or Queued. */
export async function markSent(pool: Pool, workspaceId: string, itemId: string, source: string): Promise<boolean> {
  const r = await pool.query(
    `update outreach_items set status = 'Sent / Applied', last_error = null, updated_at = now()
      where id = $1 and workspace_id = $2 and status in ('Draft', 'Queued')`,
    [itemId, workspaceId],
  );
  if (!r.rowCount) return false;
  await pool.query(`insert into outreach_events (workspace_id, item_id, status, source) values ($1, $2, 'Sent / Applied', $3)`, [workspaceId, itemId, source]);
  return true;
}

/**
 * Saves a sorted reply on its item and moves the pipeline along. An opt-out puts the
 * backer's address on the suppression list, so FundPatnr never drafts to them again.
 */
export async function applyReply(pool: Pool, workspaceId: string, itemId: string, reply: OutreachReply, source: string) {
  const cur = await pool.query<{ status: OutreachStatus; contact: string | null }>(
    `select status, contact from outreach_items where id = $1 and workspace_id = $2`,
    [itemId, workspaceId],
  );
  const row = cur.rows[0];
  if (!row) return null;
  const status = statusForLabel(reply.label, row.status);
  await pool.query(`update outreach_items set status = $1, reply = $2::jsonb, last_error = null, updated_at = now() where id = $3 and workspace_id = $4`, [
    status,
    JSON.stringify(reply),
    itemId,
    workspaceId,
  ]);
  await pool.query(`insert into outreach_events (workspace_id, item_id, status, source) values ($1, $2, $3, $4)`, [workspaceId, itemId, `${status} (${reply.label})`, source]);
  const email = row.contact?.trim().toLowerCase() ?? "";
  if (reply.label === "opt_out" && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    await pool.query(`insert into suppression_list (kind, value_hash, reason) values ('email', $1, 'opt_out') on conflict do nothing`, [hashValue(email)]);
  }
  return status;
}
