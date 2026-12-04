import { NextResponse, type NextRequest } from "next/server";
import { requireWorkspace } from "@/lib/auth";
import { env, UUID_RE } from "@/lib/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Returns the Stripe Checkout / Payment Link URL for the Pro upgrade, tagged with
 * the workspace id as client_reference_id so /api/stripe/webhook can mark it Pro.
 * With accounts on, the id comes from the signed-in founder's session.
 */
export async function GET(req: NextRequest) {
  const access = await requireWorkspace();
  if (access.mode === "denied") return access.res;
  if (!env.stripeCheckout) return NextResponse.json({ url: null, demo: access.mode === "demo" });

  const url = new URL(env.stripeCheckout);
  if (access.mode === "auth") {
    url.searchParams.set("client_reference_id", access.workspaceId);
    if (access.email) url.searchParams.set("prefilled_email", access.email);
  } else {
    const id = req.nextUrl.searchParams.get("workspace") || "";
    if (UUID_RE.test(id)) url.searchParams.set("client_reference_id", id);
  }
  return NextResponse.json({ url: url.toString(), demo: false });
}
