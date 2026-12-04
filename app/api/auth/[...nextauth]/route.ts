import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handlers } from "@/auth";
import { ensureSchema, signInReady } from "@/lib/server";

export const runtime = "nodejs";

// Make sure the Auth.js tables exist before the adapter touches them.
async function guard() {
  if (!signInReady()) return NextResponse.json({ error: "Sign-in isn't configured." }, { status: 503 });
  await ensureSchema();
  return null;
}

export async function GET(req: NextRequest) {
  return (await guard()) ?? handlers.GET(req);
}

export async function POST(req: NextRequest) {
  return (await guard()) ?? handlers.POST(req);
}
