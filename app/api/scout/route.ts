import { NextResponse, type NextRequest } from "next/server";
import { detectSectors } from "@/lib/briefing";
import { rankTargets, scoreTarget } from "@/lib/matching";
import { SEED_TARGETS } from "@/lib/seed";
import { aiMatchReasons } from "@/lib/ai";
import { aiGate, logAi } from "@/lib/ai-gate";
import { requireWorkspace, type WorkspaceAccess } from "@/lib/auth";
import { FREE_MATCH_LIMIT } from "@/lib/limits";
import { db, env, postJSON } from "@/lib/server";
import { loadCandidates } from "@/lib/funding/candidates";
import type { BucketId, Channel, Intake, Stage, Target } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 90;

interface Body {
  workspaceId?: string;
  intake: Intake;
  primary?: BucketId;
  secondary?: BucketId;
  fresh?: boolean;
}

/** Live scout runs allowed per workspace per rolling hour, when accounts are on. */
const SCOUT_LIMITS = { free: 2, pro: 5 } as const;

const KINDS = ["angel", "micro_vc", "grant"] as const;
const CHANNELS: Channel[] = ["Direct Cold Email", "Application Portal", "Warm Intro / LinkedIn"];

/** Accepts loosely-shaped results from Firecrawl/Perplexity/Make/n8n and normalises them. */
function normalise(raw: Record<string, unknown>, i: number): Target {
  const s = (k: string, d = "") => (typeof raw[k] === "string" ? (raw[k] as string) : d);
  const n = (k: string, d = 0) => (typeof raw[k] === "number" ? (raw[k] as number) : Number(raw[k]) || d);
  const arr = (k: string) => (Array.isArray(raw[k]) ? (raw[k] as unknown[]).map(String) : []);
  const kind = KINDS.includes(raw.kind as (typeof KINDS)[number]) ? (raw.kind as Target["kind"]) : "angel";
  const contact = s("contact", s("email", s("url", "")));
  const channel = CHANNELS.includes(raw.channel as Channel)
    ? (raw.channel as Channel)
    : contact.includes("@")
      ? "Direct Cold Email"
      : "Application Portal";
  return {
    id: s("id", `live-${Date.now()}-${i}`),
    kind,
    name: s("name", "Unnamed target"),
    org: s("org", s("organisation", "")),
    chequeMin: n("chequeMin", n("min", 10000)),
    chequeMax: n("chequeMax", n("max", 100000)),
    stages: (arr("stages").filter((x) => ["idea", "prototype", "live", "revenue"].includes(x)) as Stage[]).length
      ? (arr("stages") as Stage[])
      : ["idea", "prototype", "live", "revenue"],
    sectors: arr("sectors").length ? arr("sectors").map((x) => x.toLowerCase()) : ["generalist"],
    requiresUkLtd: !!raw.requiresUkLtd,
    seis: !!raw.seis,
    channel,
    contact,
    thesis: s("thesis", s("summary", "")),
    timing: s("timing", ""),
    illustrative: false,
    match: typeof raw.match === "number" ? Math.round(raw.match as number) : undefined,
    source: "live",
  };
}

export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const { intake, primary, secondary } = body;
  if (!intake) return NextResponse.json({ error: "Missing intake" }, { status: 400 });

  // With accounts on, the workspace comes from the signed-in session, not the body.
  const access = await requireWorkspace();
  if (access.mode === "denied") return access.res;
  const workspaceId = access.mode === "auth" ? access.workspaceId : undefined;

  // Rate limit live scouting (each run costs a paid crawl).
  if (access.mode === "auth" && env.scoutWebhook) {
    const limit = SCOUT_LIMITS[access.plan];
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { rows } = await access.db.query<{ n: number }>(
      `select count(*)::int as n from scout_runs where workspace_id = $1 and source = 'live' and created_at >= now() - interval '60 minutes'`,
      [workspaceId],
    );
    const count = rows[0]?.n ?? 0;
    if (count >= limit) {
      return NextResponse.json(
        {
          error: `You've run ${limit} live searches in the last hour${access.plan === "free" ? " (the free limit)" : ""}. Your current list is still here. Try again in a little while.`,
          limit,
        },
        { status: 429, headers: { "retry-after": "900" } },
      );
    }
  }

  let note: string | null = null;

  if (env.scoutWebhook) {
    // Every live attempt counts toward the limit, whether or not it returns results.
    let logged = false;
    try {
      const res = await postJSON(
        env.scoutWebhook,
        {
          event: "scout.requested",
          workspaceId,
          profile: { ...intake, sectors: detectSectors(intake.building), primaryBucket: primary, secondaryBucket: secondary },
          want: { angels: true, microVcs: true, grants: true, limit: 15 },
        },
        {},
        45000,
      );
      const payload = res.json as { results?: unknown[] } | unknown[] | null;
      const list = Array.isArray(payload) ? payload : payload?.results;
      if (res.ok && Array.isArray(list) && list.length) {
        const results = list
          .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
          .map(normalise)
          .map((t) => {
            const scored = scoreTarget(t, intake, primary, secondary);
            return t.match != null ? { ...scored, match: t.match } : scored;
          })
          .sort((a, b) => (b.match ?? 0) - (a.match ?? 0));
        await logScout(workspaceId, "live", results.length);
        logged = true;
        return NextResponse.json({ source: "live", results: forPlan(access, await withReasons(access, intake, results)), note: null });
      }
      note = `Live scout returned no usable results (HTTP ${res.status}). Showing built-in matches instead.`;
    } catch (e) {
      note = `Live scout unavailable (${e instanceof Error ? e.message : "error"}). Showing built-in matches instead.`;
    }
    if (!logged) await logScout(workspaceId, "live", 0);
  }

  // Real funding from the funding database, once the readers and gardener have filled it.
  const pool = db();
  if (pool) {
    try {
      const candidates = await loadCandidates(pool, intake);
      if (candidates.length >= MIN_REAL_RESULTS) {
        const results = rankTargets(candidates, intake, primary, secondary).slice(0, 40);
        await logScout(workspaceId, "live", results.length);
        return NextResponse.json({ source: "live", results: forPlan(access, await withReasons(access, intake, results)), note });
      }
    } catch (e) {
      console.error("funding database lookup failed", e);
    }
  }

  // Demo / fallback: rank the illustrative dataset. Scores are deterministic, so
  // scanning again gives the same honest answer rather than a nudged one.
  const results = rankTargets(SEED_TARGETS, intake, primary, secondary).map((t) => ({ ...t, source: "demo" as const }));
  if (!env.scoutWebhook) await logScout(workspaceId, "demo", results.length);
  return NextResponse.json({ source: "demo", results: forPlan(access, await withReasons(access, intake, results)), note });
}

const AI_REASON_COUNT = 6;

/** Below this many real matches, show the demo list instead of a thin real one. */
const MIN_REAL_RESULTS = 8;

/**
 * Free accounts get full details for their top matches only. The rest keep their
 * score, type and cheque range (so the founder sees what Pro unlocks) but not who
 * they are or how to reach them. Demo mode has no server-side plan, so it is untouched.
 */
function forPlan(access: WorkspaceAccess, results: Target[]): Target[] {
  if (access.mode !== "auth" || access.plan === "pro") return results;
  return results.map((t, i) =>
    i < FREE_MATCH_LIMIT
      ? t
      : { ...t, name: "Hidden match", org: "Included in Pro", contact: "", thesis: "Upgrade to see who this is and how to reach them.", timing: "", fitNotes: undefined, notesBy: undefined },
  );
}

/** When Claude is on, it rewrites the fit notes for the top matches. Scores and order stay rule-based. */
async function withReasons(access: WorkspaceAccess, intake: Intake, results: Target[]): Promise<Target[]> {
  if (access.mode !== "auth" || (await aiGate(access))) return results;
  const top = results.slice(0, AI_REASON_COUNT);
  const reasons = await aiMatchReasons(intake, top);
  await logAi(access, "matches", !!reasons);
  if (!reasons) return results;
  return results.map((t) => (reasons.has(t.id) ? { ...t, fitNotes: reasons.get(t.id), notesBy: "ai" as const } : t));
}

async function logScout(workspaceId: string | undefined, source: string, count: number) {
  const pool = db();
  if (!pool || !workspaceId) return;
  await pool
    .query(`insert into scout_runs (workspace_id, source, result_count) values ($1, $2, $3)`, [workspaceId, source, count])
    .catch((e) => console.error("scout_runs insert failed", e));
}
