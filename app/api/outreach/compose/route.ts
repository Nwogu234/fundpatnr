import { NextResponse, type NextRequest } from "next/server";
import { requireWorkspace } from "@/lib/auth";
import { isSuppressed } from "@/lib/funding/db";
import { composeLinks, sendAddress } from "@/lib/mail-tracking";
import { loadOutreach, syncOutreach, validItems } from "@/lib/outreach-db";
import { withOptOut } from "@/lib/templates";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const EMAIL_RE = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/;

/**
 * Prepares one email for the founder to send from their own Gmail, Outlook or mail app.
 * Adds the opt-out line, refuses anyone on the suppression list, and adds a hidden Bcc
 * to FundPatnr's receiving domain so the item moves to Sent by itself once it goes out.
 * Returns the prefilled compose links; nothing is sent from FundPatnr.
 */
export async function POST(req: NextRequest) {
  let body: { item?: unknown };
  try {
    body = (await req.json()) as { item?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = validItems([body.item]);
  const submitted = parsed?.[0];
  if (!submitted) return NextResponse.json({ error: "No email to prepare" }, { status: 400 });

  const access = await requireWorkspace();
  if (access.mode === "denied") return access.res;

  let item = submitted;
  if (access.mode === "auth") {
    // Save the latest edits, then work from the stored copy of this workspace's item.
    await syncOutreach(access.db, access.workspaceId, [submitted]);
    const [stored] = await loadOutreach(access.db, access.workspaceId, [submitted.id]);
    if (!stored) return NextResponse.json({ error: "That draft isn't in your workspace" }, { status: 404 });
    item = stored;
  }

  const to = item.contact.trim();
  if (!EMAIL_RE.test(to)) return NextResponse.json({ error: "Add an email address for this backer first." }, { status: 400 });
  if (item.channel !== "Direct Cold Email") return NextResponse.json({ error: "Only emails can be sent this way." }, { status: 400 });

  let bcc: string | null = null;
  if (access.mode === "auth") {
    if (await isSuppressed(access.db, to)) {
      return NextResponse.json({ error: "This person asked not to be contacted, so FundPatnr won't prepare an email to them." }, { status: 409 });
    }
    bcc = await sendAddress(access.db, access.workspaceId, item.id);
    const bodyWithOptOut = withOptOut(item.body);
    await access.db.query(
      `update outreach_items set body = $1, status = case when status = 'Draft' then 'Queued' else status end, last_error = null, updated_at = now()
        where id = $2 and workspace_id = $3`,
      [bodyWithOptOut, item.id, access.workspaceId],
    );
    await access.db.query(`insert into outreach_events (workspace_id, item_id, status, source) values ($1, $2, 'Queued', 'compose')`, [access.workspaceId, item.id]);
    item = { ...item, body: bodyWithOptOut, status: item.status === "Draft" ? "Queued" : item.status };
  } else {
    item = { ...item, body: withOptOut(item.body) };
  }

  return NextResponse.json({
    bcc,
    tracked: !!bcc,
    item: { id: item.id, body: item.body, status: item.status },
    links: composeLinks({ to, subject: item.subject, body: item.body, bcc }),
  });
}
