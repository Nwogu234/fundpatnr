import { NextResponse } from "next/server";
import { anonKey } from "@/lib/auth";
import { env } from "@/lib/server";
import type { AppConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

export function GET() {
  const cfg: AppConfig = {
    scoutLive: !!env.scoutWebhook,
    outreachLive: !!env.outreachWebhook,
    supabase: !!(env.supabaseUrl && env.supabaseServiceKey),
    checkout: !!env.stripeCheckout,
    auth: env.supabaseUrl && env.supabaseServiceKey && anonKey ? { url: env.supabaseUrl, anonKey } : null,
  };
  return NextResponse.json(cfg);
}
