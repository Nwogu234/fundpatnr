import { NextResponse, type NextRequest } from "next/server";
import { db, ensureSchema } from "@/lib/server";
import { garden } from "@/lib/funding/gardener";
import { runReaders } from "@/lib/funding/run-readers";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * The scout engine's heartbeat, called by a free GitHub Actions schedule so
 * the API keys only ever live in Vercel.
 *   ?task=readers  run the open-data readers (once a day)
 *   ?task=garden   work the queue for about three minutes (one job at a time, inside the 300-second limit)
 * Needs `Authorization: Bearer CRON_SECRET`.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const pool = db();
  if (!pool) return NextResponse.json({ error: "No database configured" }, { status: 503 });
  await ensureSchema();
  const lines: string[] = [];
  const log = (m: string) => { lines.push(m); console.log(m); };
  const task = req.nextUrl.searchParams.get("task");
  if (task === "readers") {
    const { failed } = await runReaders(pool, { limit: 500, log });
    return NextResponse.json({ ok: failed === 0, log: lines });
  }
  if (task === "garden") {
    const result = await garden(pool, { worker: `vercel-${Date.now()}`, minutes: 3, log });
    return NextResponse.json({ ok: true, ...result, log: lines });
  }
  return NextResponse.json({ error: "Unknown task" }, { status: 400 });
}
