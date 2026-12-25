import { after, NextResponse, type NextRequest } from "next/server";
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
 *   &background=1  reply straight away and keep working after the reply (for schedulers
 *                  such as cron-job.org that stop waiting after 30 seconds)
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
  if (task === "readers" && req.nextUrl.searchParams.get("background") === "1") {
    after(async () => { await runReaders(pool, { limit: 500, log }); });
    return NextResponse.json({ ok: true, started: true }, { status: 202 });
  }
  if (task === "readers") {
    const { failed } = await runReaders(pool, { limit: 500, log });
    return NextResponse.json({ ok: failed === 0, log: lines });
  }
  if (task === "garden" && req.nextUrl.searchParams.get("background") === "1") {
    after(async () => { await garden(pool, { worker: `vercel-${Date.now()}`, minutes: 2.5, log }); });
    return NextResponse.json({ ok: true, started: true }, { status: 202 });
  }
  if (task === "garden") {
    const result = await garden(pool, { worker: `vercel-${Date.now()}`, minutes: 2.5, log });
    // A failing status turns the GitHub run red, so a broken reader is noticed the same day.
    return NextResponse.json({ ok: !result.blocked, ...result, log: lines }, { status: result.blocked ? 500 : 200 });
  }
  return NextResponse.json({ error: "Unknown task" }, { status: 400 });
}
