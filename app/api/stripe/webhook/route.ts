import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { db, ensureSchema, UUID_RE } from "@/lib/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Verifies a Stripe-Signature header (v1 scheme) without the Stripe SDK. */
function verify(payload: string, header: string, secret: string, toleranceSec = 300) {
  const parts = Object.fromEntries(header.split(",").map((kv) => kv.split("=") as [string, string]));
  const t = Number(parts.t);
  const sigs = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  return sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}

/**
 * Stripe webhook: on checkout.session.completed, marks the account named by
 * client_reference_id as Pro (the plan covers every business on it). Set STRIPE_WEBHOOK_SECRET and point a Stripe
 * webhook endpoint at /api/stripe/webhook.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "STRIPE_WEBHOOK_SECRET not set" }, { status: 501 });
  const raw = await req.text();
  if (!verify(raw, req.headers.get("stripe-signature") || "", secret)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }
  const event = JSON.parse(raw) as { type: string; data: { object: { client_reference_id?: string | null } } };
  if (event.type === "checkout.session.completed") {
    const id = event.data.object.client_reference_id || "";
    const pool = db();
    if (pool && UUID_RE.test(id)) {
      await ensureSchema();
      // Update only: a payment never creates a workspace nobody owns.
      await pool.query(`update workspaces set plan = 'pro', updated_at = now() where id = (select coalesce(parent_id, id) from workspaces where id = $1)`, [id]);
    }
  }
  return NextResponse.json({ received: true });
}
