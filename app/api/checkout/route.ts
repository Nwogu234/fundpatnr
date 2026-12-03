import { NextResponse, type NextRequest } from "next/server";
import { env, UUID_RE } from "@/lib/server";

export const dynamic = "force-dynamic";

/**
 * Returns the Stripe Checkout / Payment Link URL for the Pro upgrade,
 * tagged with the workspace id as client_reference_id so a Stripe webhook
 * (or the dashboard) can tie the payment to the workspace.
 */
export function GET(req: NextRequest) {
  if (!env.stripeCheckout) return NextResponse.json({ url: null, demo: true });
  const id = req.nextUrl.searchParams.get("workspace") || "";
  const url = new URL(env.stripeCheckout);
  if (UUID_RE.test(id)) url.searchParams.set("client_reference_id", id);
  return NextResponse.json({ url: url.toString(), demo: false });
}
