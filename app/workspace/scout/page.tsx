"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CountUp } from "@/components/motion";
import { Thinking, usePartner } from "@/components/partner";
import { EmptyState, Loading, LockIcon, ModeBadge, PageHeader } from "@/components/ui";
import { formatGBP } from "@/lib/briefing";
import { FREE_MATCH_LIMIT, useWorkspace } from "@/lib/store";
import { draftForTarget } from "@/lib/templates";
import type { OutreachItem, Target, TargetKind } from "@/lib/types";

const FILTERS: { id: "all" | TargetKind; label: string }[] = [
  { id: "all", label: "All" },
  { id: "angel", label: "Angels" },
  { id: "micro_vc", label: "Pre-seed funds" },
  { id: "grant", label: "Grants" },
];

const KIND_LABEL: Record<TargetKind, string> = { angel: "Angel investor", micro_vc: "Pre-seed fund", grant: "Grant" };

const SCAN_STEPS = [
  "Reading your story to work out your exact niche…",
  "Planning searches across investors, grants, corporates and competitions…",
  "Looking for startups like yours that raised money, and who backed them…",
  "Searching for angels and funds with a thesis in your space…",
  "Reading the funders' own pages…",
  "Pulling out amounts, deadlines and how to apply, with the exact words…",
  "Saving what I found to the funding database…",
  "Scoring stage, sector, cheque size and timing…",
];
const STEP_MS = 5000;

type Allowance = { used: number; cap: number; proCap: number; plan: "free" | "pro" };
type ScoutSummary = { niche: string | null; planned: number; done: number; searches: number; pages: number; found: number; checked: number; judged?: number; ruledOut?: number; strong?: number; more: boolean; fromDatabase?: number; limited?: boolean; allowance?: Allowance } | null;
type ScoutResponse = { source?: "live" | "demo"; results?: Target[]; note?: string | null; error?: string; scout?: ScoutSummary };
/** Rounds the page runs by itself while the founder is here. The rest finishes overnight. */
const MAX_ROUNDS = 8;

/** Re-search on open when the list is missing, is old sample data, or is more than a day old. */
function stale(targets: Target[], source: "demo" | "live" | null, at?: string | null): boolean {
  if (!targets.length || source !== "live" || targets.some((t) => t.illustrative)) return true;
  return !at || Date.now() - new Date(at).getTime() > 24 * 60 * 60 * 1000;
}

export default function ScoutPage() {
  const { ws, update, isPro, openUpgrade, config, ready } = useWorkspace();
  const { celebrate, say } = usePartner();
  const [scanning, setScanning] = useState(false);
  const [scanStep, setScanStep] = useState(0);
  const [filter, setFilter] = useState<"all" | TargetKind>("all");
  const [note, setNote] = useState<string | null>(null);
  const [summary, setSummary] = useState<ScoutSummary>(null);
  const [digging, setDigging] = useState(false);
  const autoRan = useRef(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const call = useCallback(
    async (fresh: boolean, more: boolean) => {
      if (!ws.briefing) return null;
      const r = await fetch("/api/scout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspaceId: ws.id, intake: ws.intake, primary: ws.briefing.primary, secondary: ws.briefing.secondary, fresh, more }),
      });
      return { status: r.status, data: (await r.json().catch(() => ({}))) as ScoutResponse };
    },
    [ws.briefing, ws.id, ws.intake],
  );

  const apply = useCallback(
    (data: ScoutResponse) => {
      const { results = [], source = "live", note: n = null, scout: sc = null } = data;
      setNote(n);
      setSummary(sc);
      update((w) => {
        // Drafts written to the old sample profiles go: their contacts were placeholders.
        const sample = new Set(w.targets.filter((t) => t.illustrative).map((t) => t.id));
        const outreach = w.outreach.filter((o) => !(o.status === "Draft" && (sample.has(o.targetId) || /@example\.com$/i.test(o.contact))));
        return { ...w, targets: results, outreach, scoutedAt: new Date().toISOString(), scoutSource: source };
      });
    },
    [update],
  );

  /** Keeps searching, a round at a time, while the founder is on the page. */
  const dig = useCallback(
    async (first: ScoutSummary) => {
      let sc = first;
      setDigging(true);
      try {
        for (let round = 0; sc?.more && round < MAX_ROUNDS && alive.current; round++) {
          const res = await call(false, true);
          if (!res || !Array.isArray(res.data.results)) break;
          apply(res.data);
          sc = res.data.scout ?? null;
        }
      } catch {
        /* the rest finishes overnight */
      } finally {
        if (alive.current) setDigging(false);
      }
    },
    [call, apply],
  );

  const scout = useCallback(
    async (fresh: boolean) => {
      if (!ws.briefing) return;
      setScanning(true);
      setScanStep(0);
      setNote(null);
      const timer = setInterval(() => setScanStep((s) => Math.min(s + 1, SCAN_STEPS.length - 1)), STEP_MS);
      let next: ScoutSummary = null;
      try {
        const res = await call(fresh, false);
        if (!res || !Array.isArray(res.data.results)) {
          // Keep the current list; explain what happened in the partner's voice.
          setNote(res?.data.error ?? "Scouting failed. Try again in a moment.");
          if (res?.status === 429) say("I've hit the search limit for now. Your current list is still good to work from.");
          return;
        }
        apply(res.data);
        next = res.data.scout ?? null;
      } catch {
        setNote("Scouting failed. Check your connection and try again.");
      } finally {
        clearInterval(timer);
        setScanning(false);
      }
      if (next?.more) void dig(next);
    },
    [ws.briefing, call, apply, dig, say],
  );

  // Changing where they'd move changes what fits: search again with the new answer.
  const moveSeen = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!ready) return;
    const m = ws.intake.moveTo ?? "";
    if (moveSeen.current !== undefined && moveSeen.current !== m && autoRan.current) void scout(true);
    moveSeen.current = m;
  }, [ready, ws.intake.moveTo, scout]);

  useEffect(() => {
    if (!ready || !ws.briefing || autoRan.current) return;
    autoRan.current = true;
    // A stale list gets a full search; otherwise carry on digging where the search left off.
    if (stale(ws.targets, ws.scoutSource, ws.scoutedAt)) void scout(false);
    else void dig({ niche: null, planned: 1, done: 0, searches: 0, pages: 0, found: 0, checked: 0, more: true });
  }, [ready, ws.briefing, ws.targets, ws.scoutSource, ws.scoutedAt, scout]);

  if (!ready) return <Loading />;
  if (!ws.briefing)
    return (
      <EmptyState
        title="Let's set up your profile first"
        body="I can't tell you who fits until I know what you're building, how far along you are and what the money is for. Without that, any list of investors is a guess."
        action={<Link href="/workspace" className="btn-primary">Set up your profile</Link>}
      />
    );

  // Sample profiles from before live search are never shown.
  const ranked = ws.targets.filter((t) => !t.illustrative);
  const visible = filter === "all" ? ranked : ranked.filter((t) => t.kind === filter);
  const unlockedIds = new Set(ranked.slice(0, FREE_MATCH_LIMIT).map((t) => t.id));
  const inCampaign = new Set(ws.outreach.map((o) => o.targetId));

  function addToCampaign(t: Target, el?: Element | null) {
    if (inCampaign.has(t.id)) return;
    const first = name(t);
    const what = t.kind === "grant" || t.channel === "Application Portal" ? "an application" : t.channel === "Warm Intro / LinkedIn" ? "a LinkedIn note" : "an email";
    if (ws.outreach.length === 0) celebrate(<>First one in. I&apos;ve drafted {what} to {first}. It&apos;s waiting in Outreach.</>, el);
    else say(<>Drafted {what} to {first}. It&apos;s in Outreach.</>);
    const { subject, body } = draftForTarget(ws.intake, ws.briefing, t);
    const now = new Date().toISOString();
    const item: OutreachItem = {
      id: `out-${t.id}-${Date.now().toString(36)}`,
      targetId: t.id,
      targetName: t.name,
      targetOrg: t.org,
      kind: t.kind,
      channel: t.channel,
      contact: t.contact,
      subject,
      body,
      mode: "review",
      approved: false,
      status: "Draft",
      createdAt: now,
      updatedAt: now,
    };
    update((w) => ({ ...w, outreach: [...w.outreach, item] }));
    // Claude rewrites emails and LinkedIn notes; applications keep the structured template.
    if (config.ai && t.kind !== "grant" && t.channel !== "Application Portal") void aiRewrite(item, t);
  }

  async function aiRewrite(item: OutreachItem, t: Target) {
    try {
      const r = await fetch("/api/ai/draft", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ intake: ws.intake, briefing: ws.briefing, target: t }),
      });
      if (!r.ok) return;
      const d = (await r.json()) as { subject?: string; body?: string };
      if (!d.subject || !d.body) return;
      const now = new Date().toISOString();
      // Only replace the template if the founder hasn't started editing it.
      update((w) => ({
        ...w,
        outreach: w.outreach.map((o) =>
          o.id === item.id && o.updatedAt === item.updatedAt ? { ...o, subject: d.subject!, body: d.body!, updatedAt: now } : o,
        ),
      }));
    } catch {
      /* keep the template draft */
    }
  }

  const topNames = ranked.slice(0, 3).length;
  const headerNote = scanning
    ? null
    : ranked.length === 0
      ? null
      : inCampaign.size === 0
        ? <>I found {ranked.length} that fit. Start with the top {topNames}: they match your stage and cheque size best. Tap <strong className="font-medium text-ink">Add to outreach</strong> and I&apos;ll draft the first message.</>
        : <>{inCampaign.size} added so far. Most founders get their first meeting from five to ten good asks, so keep it short and specific.</>;

  return (
    <div>
      <PageHeader
        eyebrow="Who fits"
        title="A short list, with a reason for every name."
        note={headerNote}
        actions={
          <button
            className="btn-ghost"
            onClick={() => (summary?.limited ? openUpgrade(limitText(summary.allowance)) : scout(true))}
            disabled={scanning || digging}
            title={digging ? "Still searching: new finds appear as they come in" : undefined}
          >
            {scanning || digging ? "Searching…" : summary?.limited && !isPro ? "Get more searches" : "Search again"}
          </button>
        }
      >
        Angels, pre-seed funds and grants, scored on four things: your stage, your sector, the size of your ask, and whether now is a good time for them.
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {ws.scoutSource === "live" && ranked.length > 0 && <ModeBadge live liveLabel="Real funders, with sources" />}
          {ws.scoutedAt && ws.scoutSource === "live" && <span className="text-xs text-ink-400">Updated {new Date(ws.scoutedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</span>}
        </div>
      </PageHeader>

      {!scanning && (
        <MoveCard
          value={ws.intake.moveTo ?? ""}
          onChange={(moveTo) => update((w) => ({ ...w, intake: { ...w.intake, moveTo } }))}
        />
      )}

      {!scanning && digging && !summary && (
        <div className="card mb-6 overflow-hidden">
          <div className="relative h-1 overflow-hidden bg-ink-100"><div className="scan-bar absolute inset-y-0 w-1/3 bg-mint" /></div>
          <p className="p-5 text-sm text-ink-600">Picking up your search where it left off. New finds appear here as they come in, usually within a minute.</p>
        </div>
      )}
      {!scanning && summary?.limited && <LimitCard a={summary.allowance} isPro={isPro} onUpgrade={() => openUpgrade(limitText(summary.allowance))} />}
      {!scanning && summary && (summary.searches > 0 || !!summary.fromDatabase) && <ScaleBar s={summary} digging={digging} isPro={isPro} onUpgrade={() => openUpgrade(limitText(summary.allowance))} />}
      {note && <div className="mb-6 rounded-xl bg-ink-50 px-4 py-3 text-sm text-ink-600">{note}</div>}

      {!scanning && ranked.length === 0 && ws.scoutSource === "live" && (
        <div className="card mb-8 p-6">
          <p className="font-display text-lg font-semibold">No real matches yet</p>
          <p className="mt-2 max-w-xl text-sm text-ink-600">
            I only show funders and grants I&apos;ve read on their own pages, so you can check every detail. I haven&apos;t found one that fits you yet. The funding database grows every night, and each search reads new pages.
          </p>
          <button className="btn-primary mt-4" onClick={() => scout(true)}>Search the web again</button>
        </div>
      )}

      {scanning && (
        <div className="card mb-8 overflow-hidden">
          <div className="relative h-1 overflow-hidden bg-ink-100">
            <div className="scan-bar absolute inset-y-0 w-1/3 bg-mint" />
          </div>
          <div className="grid gap-2 md:grid-cols-[1fr_1fr] md:items-center">
            <Thinking lines={[SCAN_STEPS[scanStep]]} compact />
            <ul className="space-y-2 px-6 pb-8 text-[13px] md:py-8">
              {SCAN_STEPS.slice(0, scanStep).map((s) => (
                <li key={s} className="anim-rise-sm flex items-center gap-2 text-ink-400">
                  <svg viewBox="0 0 20 20" className="anim-pop h-3.5 w-3.5 text-mint" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>
                  {s}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {!scanning && ranked.length > 0 && (
        <>
          <div className="mb-5 flex gap-2 overflow-x-auto pb-1">
            {FILTERS.map((f) => {
              const n = f.id === "all" ? ranked.length : ranked.filter((t) => t.kind === f.id).length;
              return (
                <button
                  key={f.id}
                  onClick={() => setFilter(f.id)}
                  className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${filter === f.id ? "border-ink bg-ink text-white" : "border-ink-100 bg-white text-ink-600 hover:border-ink-200"}`}
                >
                  {f.label} <span className="opacity-60">{n}</span>
                </button>
              );
            })}
          </div>

          <div key={filter} className="stagger grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {visible.filter((t, k) => isPro || unlockedIds.has(t.id) || k < FREE_MATCH_LIMIT + 9).map((t, k) => {
              const locked = !isPro && !unlockedIds.has(t.id);
              return (
                <TargetCard
                  key={t.id}
                  index={k}
                  t={t}
                  locked={locked}
                  added={inCampaign.has(t.id)}
                  onAdd={(el) => addToCampaign(t, el)}
                  onUnlock={() => openUpgrade(`You're seeing your top ${FREE_MATCH_LIMIT} matches. Upgrade to see all ${ranked.length}.`)}
                />
              );
            })}
          </div>

          {!isPro && ranked.length > FREE_MATCH_LIMIT && (
            <div className="card mt-8 flex flex-col items-start justify-between gap-4 bg-ink p-6 text-white sm:flex-row sm:items-center">
              <div>
                <p className="font-display text-xl font-semibold">{ranked.length - FREE_MATCH_LIMIT} more backers fit you</p>
                <p className="mt-1 text-sm text-ink-200">Free shows your top {FREE_MATCH_LIMIT}. Pro shows every angel, fund and grant that matched.</p>
              </div>
              <button className="btn bg-white text-ink hover:bg-ink-50" onClick={() => openUpgrade(`See all ${ranked.length} matches.`)}>See the full list</button>
            </div>
          )}

          <p className="mt-6 text-xs text-ink-400">
            Every entry links to the page I found it on. Amounts and deadlines change, so open the source and check before you apply.
          </p>
        </>
      )}
    </div>
  );
}

function limitText(a?: Allowance) {
  return a ? `You've used ${a.used} of today's ${a.cap} web searches. Pro searches ${a.proCap} times a day and unlocks every match.` : "Pro searches three times as much every day and unlocks every match.";
}

function LimitCard({ a, isPro, onUpgrade }: { a?: Allowance; isPro: boolean; onUpgrade: () => void }) {
  return (
    <div className="card mb-6 flex flex-col items-start justify-between gap-4 bg-ink p-6 text-white sm:flex-row sm:items-center">
      <div>
        <p className="font-display text-xl font-semibold">You&apos;ve used today&apos;s {a?.cap ?? ""} web searches</p>
        <p className="mt-1 max-w-xl text-sm text-ink-200">
          {isPro
            ? "Your searches reset at midnight GMT. I'll finish the rest of your plan overnight, and everything I find appears here."
            : <>They reset at midnight GMT, and I&apos;ll keep working through your plan overnight. Founders often send dozens of applications before one lands, so volume matters: Pro runs {a?.proCap ?? 90} web searches a day instead of {a?.cap ?? 30}, and shows every match with names, sources and how to reach them.</>}
        </p>
      </div>
      {!isPro && <button className="btn shrink-0 bg-white text-ink hover:bg-ink-50" onClick={onUpgrade}>Upgrade to Pro</button>}
    </div>
  );
}

function ScaleBar({ s, digging, isPro, onUpgrade }: { s: NonNullable<ScoutSummary>; digging: boolean; isPro: boolean; onUpgrade: () => void }) {
  const stats = [
    { n: s.searches, label: s.searches === 1 ? "search run" : "searches run" },
    { n: s.pages, label: s.pages === 1 ? "page read" : "pages read" },
    { n: s.checked, label: "funders checked" },
    { n: s.found, label: s.fromDatabase ? "matched your niche" : "found for you" },
  ];
  return (
    <div className="card mb-6 overflow-hidden">
      {digging && (
        <div className="relative h-1 overflow-hidden bg-ink-100">
          <div className="scan-bar absolute inset-y-0 w-1/3 bg-mint" />
        </div>
      )}
      <div className="p-5">
        <p className="text-sm text-ink-600">
          {s.niche ? <>I&apos;m hunting for money for <strong className="font-medium text-ink">{s.niche}</strong>. </> : null}
          {s.fromDatabase
            ? `${s.fromDatabase} matches for your niche were already in our database, so I didn't need to search the web. Press Search again and I'll search the web for more.`
            : digging
            ? `Still digging: ${s.done} of ${s.planned} planned searches done. New finds appear as I go.`
            : s.done < s.planned
              ? `${s.done} of ${s.planned} planned searches done. I'll finish the rest tonight.`
              : `All ${s.planned} planned searches done. Press Search again and I'll plan new ones.`}
        </p>
        {!!s.judged && (
          <p className="mt-2 text-xs text-ink-400">
            Claude has judged {s.judged} of these against your business model, customers, stage and company type{s.ruledOut ? `, and ruled out ${s.ruledOut} that don't fit or can't fund you` : ""}. {s.strong ? `${s.strong} look like strong fits (65% or more).` : "None is a strong fit yet, so I'll keep searching for funders who back businesses like yours."} The score is Claude's judgement, not a keyword match.
          </p>
        )}
        {s.allowance && (
          <p className="mt-2 text-xs text-ink-400">
            {Math.max(0, s.allowance.cap - s.allowance.used)} of your {s.allowance.cap} web searches left today, reset at midnight GMT.
            {!isPro && <> <button className="font-medium text-mint-700 underline-offset-2 hover:underline" onClick={onUpgrade}>Pro gets {s.allowance.proCap} a day</button>.</>}
          </p>
        )}
        <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {stats.map((x) => (
            <div key={x.label}>
              <dt className="sr-only">{x.label}</dt>
              <dd className="font-display text-3xl font-semibold leading-none text-ink"><CountUp to={x.n} start duration={700} /></dd>
              <dd className="mt-1 text-xs text-ink-400">{x.label}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

function amount(t: Target) {
  if (!t.chequeMax) return "Not published";
  return t.chequeMin && t.chequeMin !== t.chequeMax ? `${formatGBP(t.chequeMin)}–${formatGBP(t.chequeMax)}` : formatGBP(t.chequeMax);
}

function hostOf(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return "link"; }
}

function name(t: Target) {
  return t.name;
}

function sizeLabel(t: Target): string {
  if (t.label === "Loan") return "Loan size";
  if (t.label === "Prize or competition") return "Prize";
  if (t.kind === "grant") return t.label && t.label !== "Grant" ? "Amount" : "Grant size";
  return "Cheque size";
}

function TargetCard({ t, index, locked, added, onAdd, onUnlock }: { t: Target; index: number; locked: boolean; added: boolean; onAdd: (el: Element) => void; onUnlock: () => void }) {
  const match = t.match ?? 0;
  const tone = match >= 80 ? "text-mint-700 bg-mint-50" : match >= 65 ? "text-ink bg-ink-50" : "text-ink-600 bg-ink-50";
  return (
    <article className={`card relative flex flex-col overflow-hidden ${locked ? "" : "lift"}`} style={{ ["--i" as string]: index }}>
      <div className={`flex flex-1 flex-col p-5 ${locked ? "pointer-events-none select-none blur-[5px]" : ""}`} aria-hidden={locked}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-ink-400">{t.label ?? KIND_LABEL[t.kind]}</p>
            <h3 className="mt-1 font-display text-lg font-semibold leading-snug">{t.name}</h3>
            <p className="text-sm text-ink-400">{t.org}</p>
          </div>
          <div className={`shrink-0 rounded-xl px-2.5 py-1.5 text-center ${tone}`}>
            <div className="font-display text-xl font-semibold leading-none">{locked ? match : <CountUp to={match} start duration={900} />}%</div>
            <div className="mt-0.5 text-[10px] font-medium">fit</div>
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs text-ink-400">{sizeLabel(t)}</dt>
            <dd className="font-semibold">{amount(t)}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">How to reach</dt>
            <dd className="font-semibold">{t.channel}</dd>
          </div>
        </dl>
        {t.relocateTo?.length ? (
          <p className="mt-3 rounded-lg bg-mint-50 px-3 py-2 text-xs text-mint-700">
            You&apos;d move to {t.relocateTo.map(countryName).join(" or ")} to take part{t.visa ? ", and they help with the visa" : ""}.
          </p>
        ) : null}
        {t.eligible === "after_incorporating" && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">You&apos;d need to register a limited company before taking this money.</p>
        )}

        {(t.why?.length || t.evidence?.length) ? (
          <div className="mt-4 rounded-xl bg-mint-50 p-3 text-sm">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-mint-700">Why them, for you</p>
            <ul className="mt-1.5 space-y-1 text-ink">
              {(t.why ?? []).map((w) => <li key={w} className="flex gap-1.5"><span className="text-mint">→</span>{w}</li>)}
            </ul>
            {t.evidence?.length ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {t.evidence.map((e) => e.url
                  ? <a key={e.label} href={e.url} target="_blank" rel="noopener noreferrer" className="chip bg-white text-ink-600 hover:text-ink">{e.label} ↗</a>
                  : <span key={e.label} className="chip bg-white text-ink-600">{e.label}</span>)}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="mt-4 space-y-2 text-sm">
          <p><span className="font-medium text-ink">What they back: </span><span className="text-ink-600">{t.thesis}</span></p>
          {t.timing && <p><span className="font-medium text-ink">Why now: </span><span className="text-ink-600">{t.timing}</span></p>}
        </div>

        {t.fitNotes && t.fitNotes.length > 0 && (
          <ul className="mt-3 space-y-1 text-xs text-ink-600">
            {t.notesBy === "ai" && <li className="text-[11px] font-medium text-ink-400">Claude&apos;s read</li>}
            {t.fitNotes.map((n) => (
              <li key={n} className="flex gap-1.5"><span className="text-mint">{t.notesBy === "ai" ? "•" : "✓"}</span>{n}</li>
            ))}
          </ul>
        )}

        <div className="mt-auto flex items-center justify-between gap-2 pt-5">
          {t.sourceUrl ? (
            <a href={t.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-mint-700 underline-offset-2 hover:underline" title={t.checkedAt ? `Checked ${new Date(t.checkedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : undefined}>
              Source: {hostOf(t.sourceUrl)}
              {t.checkedAt && <span className="text-ink-400"> · checked {new Date(t.checkedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>}
            </a>
          ) : (
            <span className="chip bg-mint-50 text-mint-700">Real funder</span>
          )}
          <button className={added ? "btn-ghost !py-2 text-xs !opacity-100" : "btn-primary !py-2 text-xs"} onClick={(e) => onAdd(e.currentTarget)} disabled={added}>
            {added ? (
              <span className="anim-pop inline-flex items-center gap-1 text-mint-700">
                <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>
                In outreach
              </span>
            ) : (
              "Add to outreach"
            )}
          </button>
        </div>
      </div>
      {locked && (
        <button onClick={onUnlock} className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/50 px-6 text-center text-ink">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-ink text-white"><LockIcon /></span>
          <span className="text-xs font-medium text-ink-400">{t.label ?? KIND_LABEL[t.kind]} · {t.match ?? 0}% fit</span>
          {t.why?.[0] && <span className="max-w-[16rem] text-sm font-medium leading-snug">{t.why[0]}</span>}
          <span className="text-sm font-semibold text-mint-700">See who it is with Pro</span>
        </button>
      )}
    </article>
  );
}

const COUNTRY_NAME: Record<string, string> = {
  CL: "Chile", BR: "Brazil", MX: "Mexico", CO: "Colombia", AR: "Argentina", PE: "Peru", UY: "Uruguay", KR: "South Korea", JP: "Japan", SG: "Singapore",
  PT: "Portugal", ES: "Spain", FR: "France", DE: "Germany", NL: "the Netherlands", EE: "Estonia", LT: "Lithuania", IT: "Italy", IE: "Ireland",
  GB: "the UK", US: "the US", CA: "Canada", AU: "Australia", AE: "the UAE", SA: "Saudi Arabia", TW: "Taiwan", HK: "Hong Kong",
};
function countryName(code: string) {
  return COUNTRY_NAME[code] ?? code;
}

/** One small question: would they move country for the right money? Some programmes pay founders from abroad to move, with a visa. */
function MoveCard({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value && value !== "anywhere" && value !== "no" ? value : "");
  const answered = !!value && !editing;
  if (answered)
    return (
      <p className="mb-6 text-sm text-ink-600">
        {value === "no" ? "Only showing money you can take where you are." : value === "anywhere" ? "Also showing programmes that pay founders to move there, anywhere in the world." : <>Also showing programmes that pay founders to move to <strong className="font-medium text-ink">{value}</strong>.</>}{" "}
        <button className="font-medium text-mint-700 underline-offset-2 hover:underline" onClick={() => setEditing(true)}>Change</button>
      </p>
    );
  const pick = (v: string) => { onChange(v); setEditing(false); };
  return (
    <div className="card mb-6 p-5">
      <p className="font-display text-lg font-semibold">Would you move country for the right funding?</p>
      <p className="mt-1 max-w-xl text-sm text-ink-600">Some governments give founders from abroad equity-free money and a visa to build there for a few months. Say yes and I&apos;ll include them.</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button className="btn-ghost !py-2 text-sm" onClick={() => pick("no")}>No, I&apos;ll stay put</button>
        <button className="btn-primary !py-2 text-sm" onClick={() => pick("anywhere")}>Yes, anywhere</button>
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) pick(text.trim()); }}>
          <input className="input !w-56 !py-2 text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder="Or where? e.g. Portugal, Latin America" aria-label="Where you'd move" />
          <button className="btn-ghost !py-2 text-sm" disabled={!text.trim()}>Save</button>
        </form>
      </div>
    </div>
  );
}
