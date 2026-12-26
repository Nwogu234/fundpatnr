import { NextResponse, type NextRequest } from "next/server";
import { detectSectors } from "@/lib/briefing";
import { rankTargets, scoreTarget } from "@/lib/matching";
import { aiMatchReasons } from "@/lib/ai";
import { aiGate, countJudged, fundersLeft, logAi } from "@/lib/ai-gate";
import { ADMIN_LIMITS, requireWorkspace, searchCap, type WorkspaceAccess } from "@/lib/auth";
import { ACCOUNT_BUSINESSES } from "@/lib/businesses";
import { forPlan } from "@/lib/plan-view";
import { db, env, postJSON } from "@/lib/server";
import { loadCandidates } from "@/lib/funding/candidates";
import { ENOUGH_IN_DATABASE, ENOUGH_STRONG, GAP_BELOW, ensurePlan, linkFromDatabase, loadScout, noteGap, profileKey, QUICK_PAGES, runRound, searchAllowance, startQuick, stateOf } from "@/lib/funding/live-scout";
import { judgeAndRank } from "@/lib/funding/judge";
import { cleanPrefs, ENOUGH_LIKED, hasPrefs, isLiked, orderForPrefs } from "@/lib/prefs";
import { applyValues, loadValueChecks } from "@/lib/funding/values";
import { cleanValues } from "@/lib/values";
import { backfillAmounts, refreshFx } from "@/lib/funding/fx";
import { STORY_KEYS } from "@/lib/research";
import type { BucketId, Channel, FounderValues, Intake, Stage, Target } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

interface Body {
  workspaceId?: string;
  intake: Intake;
  primary?: BucketId;
  secondary?: BucketId;
  /** What the founder stands for, so saved values comparisons still apply. */
  values?: FounderValues;
  /** The founder pressed Search again. */
  fresh?: boolean;
  /** The page is asking for the next round of an ongoing search. */
  more?: boolean;
  /** The founder has nothing on their list yet: show the first few finds fast, then ask for more. */
  quick?: boolean;
  /** The kind of funding they asked for isn't working out, so suggest something to try alongside it. */
  slow?: boolean;
}

/** The quick first look shows this many at most, and only ones Claude scored at least this well. */
const QUICK_SHOWN = 5;
const QUICK_MIN_FIT = 40;
/** How many candidates the first look has Claude judge. Few, so it stays fast. */
const QUICK_JUDGED = 20;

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
    const limit = access.admin ? ADMIN_LIMITS.liveScoutsPerHour : SCOUT_LIMITS[access.plan];
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { rows } = await access.db.query<{ n: number }>(
      `select count(*)::int as n from scout_runs where workspace_id in ${ACCOUNT_BUSINESSES} and source = 'live' and created_at >= now() - interval '60 minutes'`,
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
      note = `Live scout returned no usable results (HTTP ${res.status}). Showing matches from the funding database instead.`;
    } catch (e) {
      note = `Live scout unavailable (${e instanceof Error ? e.message : "error"}). Showing matches from the funding database instead.`;
    }
    if (!logged) await logScout(workspaceId, "live", 0);
  }

  // Real funding only. The founder's own deep search runs a round at a time (Claude plans
  // it from their story), then everything in the funding database that fits them is ranked,
  // with what their search found first.
  const pool = db();
  if (!pool) {
    return NextResponse.json({ source: "live", results: [], note: "The funding database isn't connected on this server, so there's nothing real to show yet.", scout: null });
  }
  const started = Date.now();
  // Currency rates, at most once a day, so amounts show in pounds even before the gardener runs.
  if ((await refreshFx(pool)) > 0) await backfillAmounts(pool);
  let scout: ScoutSummary | null = null;
  let tags: string[] = [];
  let story = "";
  let ranRound = false;
  let fromDatabase = 0;
  let limited = false;
  /** A full pass has already judged this founder's matches, so few strong fits means the database is thin for them. */
  let knownThin = false;
  const quick = !!body.quick && !body.more && access.mode === "auth";

  if (access.mode === "auth" && workspaceId) {
    try {
      story = await storyOf(pool, workspaceId);
      let row = quick ? await startQuick(pool, workspaceId, intake) : await ensurePlan(pool, workspaceId, intake, story, !!body.fresh && !body.more);
      tags = row.tags;
      // The shared database first: link every niche match already saved. Only search the web
      // when there aren't enough, when the founder asks (Search again), or to carry on a search.
      const inDatabase = await linkFromDatabase(pool, workspaceId, tags.length ? tags : detectSectors(intake.building).filter((t) => t !== "generalist"), intake);
      // Thin overall, or thin for the kind of money they asked for.
      knownThin = !quick && (await isThin(pool, workspaceId, profileKey(intake)) || await likedThin(pool, workspaceId, intake));
      const needWeb = !!body.fresh || inDatabase < ENOUGH_IN_DATABASE || knownThin || (!!body.more && row.next_index > 0);
      if (!needWeb) {
        fromDatabase = inDatabase;
      } else if (row.next_index < row.plan.length) {
        const budget = quick ? 14_000 : Math.min(50_000, 100_000 - (Date.now() - started));
        const round = await runRound(pool, workspaceId, searchCap(access), budget, quick ? QUICK_PAGES : undefined);
        ranRound = round.ran > 0;
        limited = !!round.limited;
        if (round.problem) note = round.problem;
        row = (await loadScout(pool, workspaceId)) ?? row;
      } else if (body.fresh) {
        note = "I've run every search I planned for you today. I'll look again tomorrow, and the database keeps growing overnight.";
      }
      const st = stateOf(row)!;
      const { rows } = await pool.query<{ n: number }>(`select count(*)::int as n from scout_hits where workspace_id = $1`, [workspaceId]);
      const allowance = await searchAllowance(pool, workspaceId, access.plan, searchCap(access));
      scout = { niche: st.niche, planned: st.planned, done: st.done, searches: st.searches, pages: st.pages, found: rows[0]?.n ?? 0, checked: 0, judged: 0, ruledOut: 0, strong: 0, more: !fromDatabase && !limited && st.done < st.planned && !note, fromDatabase, limited, allowance, first: quick };
      // The first look is only a start: the full pass always follows, and it explains any limit.
      if (quick) { scout.more = true; scout.fromDatabase = 0; scout.limited = false; note = null; }
    } catch (e) {
      console.error("founder search failed", e);
      note = "The live web search hit a problem this time. These are the matches already in the funding database.";
    }
  }

  let results: Target[] = [];
  try {
    const all = await loadCandidates(pool, intake, workspaceId);
    if (scout) scout.checked = all.length;
    results = rankTargets(all, intake, primary, secondary, tags);
    // The first look judges what was just found for them, then the best of the rest.
    if (quick) {
      const turn = (t: Target) => Number(!!t.foundForYou) + Number(isLiked(t, intake.prefs));
      results = [...results].sort((a, b) => turn(b) - turn(a)).slice(0, QUICK_JUDGED);
    }
  } catch (e) {
    console.error("funding database lookup failed", e);
    return NextResponse.json({ error: "I couldn't reach the funding database just now. Your current list is still here." }, { status: 503 });
  }
  if (access.mode === "auth" && workspaceId) {
    // Claude ranks the shortlist against the founder's whole profile. Saved judgements are reused,
    // so each round only pays for funders it hasn't seen.
    try {
      const gate = await aiGate(access);
      const allowAi = !gate;
      // Out of Claude for now: say so, because the order below is then only a rough one.
      if (gate?.status === 429 && !quick && !note) note = ((await gate.json()) as { error?: string }).error ?? null;
      const outcome = await judgeAndRank(pool, {
        workspaceId, profileKey: profileKey(intake), intake, niche: scout?.niche ?? null, story, allowAi,
        timeoutMs: quick ? 25_000 : Math.min(45_000, 112_000 - (Date.now() - started)), screen: !quick,
        maxNew: await fundersLeft(access),
      }, results);
      if (outcome.judgedNow) { await logAi(access, "matches", true); await countJudged(access, outcome.judgedNow); }
      if (outcome.heldBack && !quick && !note) note = "I've checked as many funders in detail as your plan includes for now. The ones I haven't checked are at the bottom of your list. I can check more as your earlier checks pass 30 days.";
      // Values already compared move the order here; new ones are compared by /api/scout/values.
      results = applyValues(outcome.results, await loadValueChecks(pool, workspaceId, cleanValues(body.values)));
      if (scout) { scout.judged = outcome.judged; scout.ruledOut = outcome.ruledOut; scout.strong = outcome.strong; }
      if (scout && !quick && !knownThin && ((scout.strong < ENOUGH_STRONG && (await isThin(pool, workspaceId, profileKey(intake)))) || (await likedThin(pool, workspaceId, intake)))) {
        // Plenty shared their words, but few really fit: search the web for them after all.
        if (scout.fromDatabase && scout.done < scout.planned && scout.allowance.used < scout.allowance.cap) { scout.more = true; scout.fromDatabase = 0; }
        if (scout.strong < GAP_BELOW) {
          const row = await loadScout(pool, workspaceId);
          if (row) await noteGap(pool, row, intake);
        }
      }
    } catch (e) {
      console.error("ranking with Claude failed", e);
    }
  }
  // The kinds of money the founder asked for come first. The scores don't change.
  results = orderForPrefs(quick ? results.filter((t) => t.judged && (t.match ?? 0) >= QUICK_MIN_FIT) : results, cleanPrefs(intake.prefs), !!body.slow);
  results = results.slice(0, quick ? QUICK_SHOWN : 60);
  if (!body.more) await logScout(workspaceId, "live", results.length);
  return NextResponse.json({ source: "live", results: forPlan(access, results), note, scout });
}

type ScoutSummary = {
  niche: string | null; planned: number; done: number; searches: number; pages: number; found: number; checked: number;
  /** Matches Claude has judged against this founder's profile, and how many it ruled out. */
  judged: number; ruledOut: number; strong: number; more: boolean;
  fromDatabase: number; limited: boolean; allowance: { used: number; cap: number; proCap: number; plan: "free" | "pro" };
  /** These are the first few finds; the full search follows. */
  first?: boolean;
};

/** Whether a full pass over this founder's matches found too few strong fits. */
async function isThin(pool: NonNullable<ReturnType<typeof db>>, workspaceId: string, key: string): Promise<boolean> {
  const { rows } = await pool.query<{ screened: boolean; strong: number }>(
    `select exists (select 1 from fit_screens where workspace_id = $1 and profile_key = $2) as screened,
            (select count(*)::int from fit_checks where workspace_id = $1 and profile_key = $2 and fit >= 65 and eligible <> 'no') as strong`,
    [workspaceId, key],
  );
  return !!rows[0]?.screened && rows[0].strong < ENOUGH_STRONG;
}

/** The money types Claude's judgements use for each kind a founder can ask for. */
const JUDGED_AS: Record<string, string[]> = {
  accelerator: ["accelerator"], grant: ["grant", "prize"], angel: ["angel", "angel_network"], fund: ["vc_fund", "government_fund", "corporate"], loan: ["loan"],
};

/** Whether a full pass found too few strong fits of the kind of money this founder asked for. */
async function likedThin(pool: NonNullable<ReturnType<typeof db>>, workspaceId: string, intake: Intake): Promise<boolean> {
  const prefs = cleanPrefs(intake.prefs);
  const types = prefs.likes.flatMap((l) => JUDGED_AS[l] ?? []);
  if (!hasPrefs(prefs) || !types.length) return false;
  const { rows } = await pool.query<{ screened: boolean; strong: number }>(
    `select exists (select 1 from fit_screens where workspace_id = $1 and profile_key = $2) as screened,
            (select count(*)::int from fit_checks where workspace_id = $1 and profile_key = $2 and fit >= 65 and eligible <> 'no' and money_type = any($3::text[])) as strong`,
    [workspaceId, profileKey(intake), types],
  );
  return !!rows[0]?.screened && rows[0].strong < ENOUGH_LIKED;
}

/** The founder's own words from the pitch pack, to help Claude plan their search. Their personal story stays out: it's for what they write, not for search engines. */
async function storyOf(pool: NonNullable<ReturnType<typeof db>>, workspaceId: string): Promise<string> {
  try {
    const { rows } = await pool.query<{ facts: Record<string, string> | null }>(`select data->'pitchFacts' as facts from workspaces where id = $1`, [workspaceId]);
    const f = rows[0]?.facts ?? {};
    return Object.entries(f).filter(([k, v]) => typeof v === "string" && v.trim() && !(STORY_KEYS as readonly string[]).includes(k)).map(([k, v]) => `${k}: ${v.trim()}`).join("\n");
  } catch {
    return "";
  }
}

const AI_REASON_COUNT = 6;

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
