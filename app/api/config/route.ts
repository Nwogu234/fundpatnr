import { NextResponse } from "next/server";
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
  };
  return NextResponse.json(cfg);
}
