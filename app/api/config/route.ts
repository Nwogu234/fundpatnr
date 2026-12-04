import { NextResponse } from "next/server";
import { aiConfigured } from "@/lib/ai";
import { env, signInReady } from "@/lib/server";
import type { AppConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

export function GET() {
  const cfg: AppConfig = {
    scoutLive: !!env.scoutWebhook,
    outreachLive: !!env.outreachWebhook,
    accounts: !!env.databaseUrl,
    signInReady: signInReady(),
    checkout: !!env.stripeCheckout,
    ai: !!env.databaseUrl && aiConfigured(),
  };
  return NextResponse.json(cfg);
}
