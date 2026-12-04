import { NextResponse, type NextRequest } from "next/server";
import { requireWorkspace } from "@/lib/auth";
import { loadOutreach, syncOutreach, validItems } from "@/lib/outreach-db";
import { env, postJSON } from "@/lib/server";
import type { OutreachItem } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface Body {
  workspaceId?: string; // demo mode only; ignored when accounts are on
  plan?: "free" | "pro"; // demo mode only
  founder: { name: string; company: string };
  items: OutreachItem[];
}

type Result = { id: string; status: OutreachItem["status"]; error?: string };

/**
 * Dispatches approved outreach items to OUTREACH_WEBHOOK_URL
 * (Instantly / Resend / Playwright auto-apply worker). In demo mode the
 * dispatch is simulated and every item is marked as sent/applied.
 *
 * With accounts on, the caller must be signed in: the workspace and plan come from
 * their session, and only items stored in that workspace's outreach_items are sent.
 * If the worker fails, items go back to "Draft" with an error so they can be retried.
 */
export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const submitted = validItems(body.items);
  if (!submitted || submitted.length === 0) {
    return NextResponse.json({ error: "No items to dispatch" }, { status: 400 });
  }

  const access = await requireWorkspace();
  if (access.mode === "denied") return access.res;

  let workspaceId: string;
  let plan: "free" | "pro";
  let items: OutreachItem[];

  if (access.mode === "auth") {
    workspaceId = access.workspaceId;
    plan = access.plan; // server-owned, set by the Stripe webhook
    if (plan !== "pro") return NextResponse.json({ error: "Automated dispatch is a Pro feature." }, { status: 402 });
    try {
      // Save the latest edits first (the autosave may not have landed yet), then
      // send what is stored for this workspace, never another workspace's rows.
      await syncOutreach(access.db, workspaceId, submitted);
      items = await loadOutreach(access.db, workspaceId, submitted.map((i) => i.id));
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Could not load outreach" }, { status: 500 });
    }
    items = items.filter((i) => i.status === "Draft" || i.status === "Queued");
    if (!items.length) return NextResponse.json({ error: "None of these drafts can be sent." }, { status: 400 });
  } else {
    workspaceId = body.workspaceId ?? "";
    plan = body.plan === "pro" ? "pro" : "free"; // demo mode trusts the browser
    if (plan !== "pro") return NextResponse.json({ error: "Automated dispatch is a Pro feature." }, { status: 402 });
    items = submitted;
  }

  const payload = {
    event: "outreach.launch",
    workspaceId,
    founder: { name: String(body.founder?.name ?? "").slice(0, 200), company: String(body.founder?.company ?? "").slice(0, 200) },
    callbackUrl: env.appUrl ? `${env.appUrl.replace(/\/$/, "")}/api/outreach/status` : null,
    items: items.map((i) => ({
      id: i.id,
      type: i.kind === "grant" || i.channel === "Application Portal" ? "application" : i.channel === "Warm Intro / LinkedIn" ? "linkedin" : "email",
      mode: i.mode,
      to: i.contact,
      targetName: i.targetName,
      targetOrg: i.targetOrg,
      subject: i.subject,
      body: i.body,
    })),
  };

  let results: Result[];
  let source: "live" | "demo" = "demo";

  if (env.outreachWebhook) {
    source = "live";
    try {
      const res = await postJSON(env.outreachWebhook, payload, env.outreachSecret ? { "x-fundpatnr-secret": env.outreachSecret } : {});
      if (!res.ok) {
        // Nothing was accepted: put them back to Draft so they can be retried straight away.
        results = items.map((i) => ({ id: i.id, status: "Draft", error: `Sending service returned HTTP ${res.status}` }));
      } else {
        // Workers may return per-item statuses; otherwise treat accepted items as queued
        // and let the worker call /api/outreach/status when each one is sent.
        const r = res.json as { results?: { id: string; status?: string; error?: string }[] } | null;
        const map = new Map((r?.results ?? []).map((x) => [x.id, x]));
        results = items.map((i) => {
          const x = map.get(i.id);
          if (x?.status === "sent" || x?.status === "applied") return { id: i.id, status: "Sent / Applied" };
          if (x?.status === "failed" || x?.status === "error") return { id: i.id, status: "Draft", error: x.error || "The sending service couldn't send this one" };
          return { id: i.id, status: "Queued" };
        });
      }
    } catch (e) {
      const timedOut = e instanceof Error && e.name === "AbortError";
      results = items.map((i) => ({ id: i.id, status: "Draft", error: timedOut ? "Sending service timed out" : e instanceof Error ? e.message : "Dispatch failed" }));
    }
  } else if (access.mode === "auth") {
    // No sending service is connected. Never claim a message went out when it didn't:
    // leave everything as a draft and say why.
    return NextResponse.json({ error: "Sending isn't switched on yet. Your drafts are saved; copy them into your own email for now." }, { status: 503 });
  } else {
    // Anonymous demo mode only: a simulated send, clearly labelled as demo in the response.
    results = items.map((i) => ({ id: i.id, status: "Sent / Applied" }));
  }

  if (access.mode === "auth") {
    const pool = access.db;
    try {
      await Promise.all(
        results.map((r) =>
          pool.query(`update outreach_items set status = $1, last_error = $2, updated_at = now() where id = $3 and workspace_id = $4`, [
            r.status,
            r.error ?? null,
            r.id,
            workspaceId,
          ]),
        ),
      );
      await pool.query(
        `insert into outreach_events (workspace_id, item_id, status, source, error)
           select $1, x.id, x.status, $2, x.error from jsonb_to_recordset($3::jsonb) as x(id text, status text, error text)`,
        [workspaceId, source, JSON.stringify(results.map((r) => ({ id: r.id, status: r.status, error: r.error ?? null })))],
      );
    } catch (e) {
      console.error("outreach status write failed", e);
    }
  }

  return NextResponse.json({ source, results });
}
