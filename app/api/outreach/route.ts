import { NextResponse, type NextRequest } from "next/server";
import { env, postJSON, supabase, UUID_RE } from "@/lib/server";
import type { OutreachItem } from "@/lib/types";

export const dynamic = "force-dynamic";

interface Body {
  workspaceId: string;
  plan: "free" | "pro";
  founder: { name: string; company: string };
  items: OutreachItem[];
}

/**
 * Dispatches approved outreach items to OUTREACH_WEBHOOK_URL
 * (Instantly / Resend / Playwright auto-apply worker). In demo mode the
 * dispatch is simulated and every item is marked as sent/applied.
 */
export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!Array.isArray(body.items) || body.items.length === 0) {
    return NextResponse.json({ error: "No items to dispatch" }, { status: 400 });
  }
  // When Supabase is connected, the server-owned plan column (set by the Stripe
  // webhook) is the source of truth; in demo mode the client's plan is trusted.
  let plan = body.plan;
  const planDb = supabase();
  if (planDb && UUID_RE.test(body.workspaceId) && process.env.STRIPE_WEBHOOK_SECRET) {
    const { data } = await planDb.from("workspaces").select("plan").eq("id", body.workspaceId).maybeSingle();
    plan = data?.plan === "pro" ? "pro" : "free";
  }
  if (plan !== "pro") {
    return NextResponse.json({ error: "Automated dispatch is a Pro feature." }, { status: 402 });
  }

  const payload = {
    event: "outreach.launch",
    workspaceId: body.workspaceId,
    founder: body.founder,
    callbackUrl: env.appUrl ? `${env.appUrl.replace(/\/$/, "")}/api/outreach/status` : null,
    items: body.items.map((i) => ({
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

  let results: { id: string; status: OutreachItem["status"]; error?: string }[];
  let source: "live" | "demo" = "demo";

  if (env.outreachWebhook) {
    source = "live";
    try {
      const res = await postJSON(env.outreachWebhook, payload, env.outreachSecret ? { "x-fundpatnr-secret": env.outreachSecret } : {});
      if (!res.ok) {
        results = body.items.map((i) => ({ id: i.id, status: "Queued", error: `Worker returned HTTP ${res.status}` }));
      } else {
        // Workers may return per-item statuses; otherwise treat accepted items as queued
        // and let the worker call /api/outreach/status when each one is sent.
        const r = res.json as { results?: { id: string; status?: string }[] } | null;
        const map = new Map((r?.results ?? []).map((x) => [x.id, x.status]));
        results = body.items.map((i) => {
          const s = map.get(i.id);
          return { id: i.id, status: s === "sent" || s === "applied" ? "Sent / Applied" : "Queued" };
        });
      }
    } catch (e) {
      results = body.items.map((i) => ({ id: i.id, status: "Queued", error: e instanceof Error ? e.message : "Dispatch failed" }));
    }
  } else {
    results = body.items.map((i) => ({ id: i.id, status: "Sent / Applied" }));
  }

  const db = supabase();
  if (db && UUID_RE.test(body.workspaceId)) {
    await db
      .from("outreach_events")
      .insert(results.map((r) => ({ workspace_id: body.workspaceId, item_id: r.id, status: r.status, source, error: r.error ?? null })))
      .then(() => {}, () => {});
  }

  return NextResponse.json({ source, results });
}
