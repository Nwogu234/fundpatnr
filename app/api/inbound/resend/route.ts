import { after, NextResponse, type NextRequest } from "next/server";
import type { Pool } from "pg";
import { Resend } from "resend";
import { addFinds, runRadar } from "@/lib/funding/radar";
import { applyReply, isRadarMail, markSent, resolveRecipients } from "@/lib/mail-tracking";
import { loadOutreach } from "@/lib/outreach-db";
import { addressesIn, sortReply } from "@/lib/reply-sort";
import { parseFinds } from "@/lib/radar";
import { db, ensureSchema } from "@/lib/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

interface ReceivedData {
  email_id: string;
  from: string;
  to?: string[];
  cc?: string[];
  bcc?: string[];
  received_for?: string[];
  subject?: string;
}

let resend: Resend | null = null;
const client = () => (resend ??= new Resend(process.env.RESEND_API_KEY));

/** Strips tags from an HTML email when it has no plain-text part. */
const htmlToText = (html: string) =>
  html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/p>|<\/div>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();

/** Saves the finds in an email from the social radar, then checks them after replying to Resend. */
async function radarMail(pool: Pool, emailId: string) {
  // Read first and claim second, so a failed read is retried by Resend instead of lost.
  const got = await client().emails.receiving.get(emailId);
  if (got.error || !got.data) return NextResponse.json({ error: "Couldn't read the email" }, { status: 502 });
  const claimed = await pool.query(`insert into inbound_emails (email_id, kind) values ($1, 'radar') on conflict (email_id) do nothing`, [emailId]);
  if (!claimed.rowCount) return NextResponse.json({ duplicate: true });
  const { added, repeats } = await addFinds(pool, parseFinds(got.data.text || htmlToText(got.data.html || "")));
  const outcome = `radar: ${added} new, ${repeats} repeats`;
  await pool.query(`update inbound_emails set outcome = $1 where email_id = $2`, [outcome, emailId]);
  if (added) after(() => runRadar(pool, 200));
  return NextResponse.json({ ok: true, outcome });
}

/**
 * Resend "email.received" webhook for INBOUND_DOMAIN.
 *  - s-<token>@ : the hidden Bcc on an outreach email. Marks that item Sent.
 *  - r-<token>@ : a reply the founder forwarded. Claude works out which backer it's from
 *                 and what they said, and the item moves to Reply / Meeting.
 *  - radar-<token>@ : funding Muse found on social media. Each find is checked on the funder's own site.
 * Every request is checked against RESEND_WEBHOOK_SECRET; each email is handled once.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  const pool = db();
  if (!secret || !pool) return NextResponse.json({ error: "Receiving isn't set up" }, { status: 503 });

  const payload = await req.text();
  let event: { type: string; data: unknown };
  try {
    event = client().webhooks.verify({
      payload,
      headers: {
        id: req.headers.get("svix-id") ?? "",
        timestamp: req.headers.get("svix-timestamp") ?? "",
        signature: req.headers.get("svix-signature") ?? "",
      },
      webhookSecret: secret,
    }) as { type: string; data: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
  if (event.type !== "email.received") return NextResponse.json({ ignored: event.type });

  const data = event.data as ReceivedData;
  if (!data?.email_id) return NextResponse.json({ error: "No email id" }, { status: 400 });
  await ensureSchema();

  const recipients = [...(data.to ?? []), ...(data.cc ?? []), ...(data.bcc ?? []), ...(data.received_for ?? [])];
  if (isRadarMail(recipients)) return radarMail(pool, data.email_id);

  const tracked = await resolveRecipients(pool, recipients);
  if (!tracked.length) return NextResponse.json({ ignored: "no tracking address" });

  // Handle each email once, even if Resend retries the webhook.
  const first = tracked[0];
  const claimed = await pool.query(
    `insert into inbound_emails (email_id, workspace_id, item_id, kind) values ($1, $2, $3, $4) on conflict (email_id) do nothing`,
    [data.email_id, first.workspaceId, first.itemId, first.kind],
  );
  if (!claimed.rowCount) return NextResponse.json({ duplicate: true });

  const outcomes: string[] = [];
  for (const t of tracked) {
    if (t.kind === "send" && t.itemId) {
      outcomes.push((await markSent(pool, t.workspaceId, t.itemId, "bcc")) ? `sent:${t.itemId}` : `already:${t.itemId}`);
      continue;
    }
    if (t.kind !== "reply") continue;

    // A forwarded reply: read it, then let Claude match it to an item and sort it.
    const got = await client().emails.receiving.get(data.email_id);
    if (got.error || !got.data) {
      outcomes.push(`read_failed:${got.error?.message ?? "unknown"}`);
      continue;
    }
    const text = (got.data.text || htmlToText(got.data.html || "")).slice(0, 20000);
    const items = (await loadOutreach(pool, t.workspaceId)).filter((i) => i.status !== "Draft");
    if (!items.length) {
      outcomes.push("no_items");
      continue;
    }
    // A direct match on the backer's address (from the forwarded headers) is the strongest hint.
    const found = new Set(addressesIn(`${data.from}\n${text}`));
    const byAddress = items.filter((i) => i.contact && found.has(i.contact.trim().toLowerCase()));
    const hint = byAddress.length === 1 ? `The backer's address ${byAddress[0].contact} appears in the email; that is item ${byAddress[0].id}.` : undefined;
    const sorted = await sortReply(`Subject: ${data.subject ?? ""}\n\n${text}`, items, hint);
    const itemId = sorted?.itemId ?? (byAddress.length === 1 ? byAddress[0].id : null);
    if (!sorted || !itemId) {
      outcomes.push("unmatched");
      continue;
    }
    await applyReply(pool, t.workspaceId, itemId, sorted.reply, "forwarded");
    outcomes.push(`reply:${itemId}:${sorted.reply.label}`);
  }

  await pool.query(`update inbound_emails set outcome = $1 where email_id = $2`, [outcomes.join(" ").slice(0, 500), data.email_id]);
  return NextResponse.json({ ok: true, outcomes });
}
