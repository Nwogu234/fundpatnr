"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CountUp } from "@/components/motion";
import { Thinking, usePartner } from "@/components/partner";
import { EmptyState, Loading, LockIcon, ModeBadge, PageHeader } from "@/components/ui";
import { SharedValues, ValuesCard } from "@/components/values";
import { RouteCheckCard } from "@/components/preferences";
import { SpeakInput } from "@/components/SpeakField";
import { formatGBP } from "@/lib/briefing";
import { FREE_MATCH_LIMIT, useWorkspace } from "@/lib/store";
import { bestToResearch, researchHref } from "@/lib/research";
import { isApplication, reachOf, splitOutreach } from "@/lib/reach";
import { checkRoute, cleanPrefs, hasPrefs, isLiked, listTypes, typeOf } from "@/lib/prefs";
import { answeredValues } from "@/lib/values";
import { useWriteTo } from "@/lib/write-to";
import type { Target, TargetKind } from "@/lib/types";

type Filter = "all" | "asked" | "accelerator" | TargetKind;
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "accelerator", label: "Accelerators" },
  { id: "angel", label: "Angels" },
  { id: "micro_vc", label: "Pre-seed funds" },
  { id: "grant", label: "Grants" },
];

/** Accelerators are stored with the funds, but founders look for them by name. */
const inFilter = (t: Target, f: Filter) => {
  const accelerator = typeOf(t) === "accelerator";
  return f === "all" || (f === "asked" ? !!askedFor(t) : f === "accelerator" ? accelerator : t.kind === f && !accelerator);
};

const KIND_LABEL: Record<TargetKind, string> = { angel: "Angel investor", micro_vc: "Pre-seed fund", grant: "Grant" };

const SCAN_STEPS = [
  "Working out who funds businesses like yours…",
  "Searching for grants, prizes and local funding you could apply for…",
  "Reading the funders' own pages…",
  "Checking who can apply, how much they give and the deadline…",
  "Choosing the first funders that match your business…",
];
const STEP_MS = 5000;

type Allowance = { used: number; cap: number; proCap: number; plan: "free" | "pro" };
type ScoutSummary = { niche: string | null; planned: number; done: number; searches: number; pages: number; found: number; checked: number; judged?: number; ruledOut?: number; strong?: number; more: boolean; fromDatabase?: number; limited?: boolean; allowance?: Allowance; first?: boolean } | null;
type ScoutResponse = { source?: "live" | "demo"; results?: Target[]; note?: string | null; error?: string; scout?: ScoutSummary };
/** Rounds the page runs by itself while the founder is here. The rest finishes overnight. */
const MAX_ROUNDS = 8;

type HuntState = { id: number; seed: string; pattern: string | null; planned: number; done: number; searches: number; pages: number; found: number; more: boolean; createdAt: string };
type HuntResponse = { hunt?: HuntState; note?: string | null; error?: string; upgrade?: boolean };
/** Rounds of a "more like this" search the page runs while the founder is here. */
const MAX_HUNT_ROUNDS = 4;
/** The reason a "more like this" search gives everything it finds (see lib/funding/more-like.ts). */
const ASKED_FOR = /^Like (.+), which you asked for more of$/;
const askedFor = (t: Target) => t.why?.map((w) => w.match(ASKED_FOR)?.[1]).find(Boolean);

/** Re-search on open when the list is missing, is old sample data, or is more than a day old. */
function stale(targets: Target[], source: "demo" | "live" | null, at?: string | null): boolean {
  if (!targets.length || source !== "live" || targets.some((t) => t.illustrative)) return true;
  return !at || Date.now() - new Date(at).getTime() > 24 * 60 * 60 * 1000;
}

export default function ScoutPage() {
  const { ws, update, isPro, openUpgrade, config, ready } = useWorkspace();
  const { celebrate, say } = usePartner();
  const writeTo = useWriteTo();
  const [scanning, setScanning] = useState(false);
  const [scanStep, setScanStep] = useState(0);
  const [filter, setFilter] = useState<Filter>("all");
  const [hunts, setHunts] = useState<HuntState[]>([]);
  const [huntsLeft, setHuntsLeft] = useState(1);
  const [hunting, setHunting] = useState<string | null>(null);
  const [huntNote, setHuntNote] = useState<string | null>(null);
  const [watched, setWatched] = useState<Set<string>>(new Set());
  const [note, setNote] = useState<string | null>(null);
  const [summary, setSummary] = useState<ScoutSummary>(null);
  const [digging, setDigging] = useState(false);
  const autoRan = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  /** The kind of funding they asked for is slow or saying no, so the list should include something to try alongside it. */
  const slow = checkRoute(ws)?.status;
  const call = useCallback(
    async (fresh: boolean, more: boolean, quick = false) => {
      if (!ws.briefing) return null;
      const r = await fetch("/api/scout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspaceId: ws.id, intake: ws.intake, primary: ws.briefing.primary, secondary: ws.briefing.secondary, values: ws.founderValues, fresh, more, quick, slow: !!slow }),
      });
      return { status: r.status, data: (await r.json().catch(() => ({}))) as ScoutResponse };
    },
    [ws.briefing, ws.id, ws.intake, ws.founderValues, slow],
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
      // Nothing real to show yet: get the first few finds up fast, then load the rest as they come.
      // Otherwise keep the current list on screen while the search runs.
      const quick = !ws.targets.some((t) => !t.illustrative);
      if (quick) setScanning(true); else setDigging(true);
      setScanStep(0);
      setNote(null);
      const timer = setInterval(() => setScanStep((s) => Math.min(s + 1, SCAN_STEPS.length - 1)), STEP_MS);
      let next: ScoutSummary = null;
      try {
        const res = await call(fresh, false, quick);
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
        if (!next?.more) setDigging(false);
      }
      if (next?.more) void dig(next);
    },
    [ws.briefing, ws.targets, call, apply, dig, say],
  );

  const loadHunts = useCallback(async () => {
    try {
      const r = await fetch("/api/scout/more-like");
      if (!r.ok) return;
      const d = (await r.json()) as { hunts?: HuntState[]; left?: number };
      if (!alive.current) return;
      setHunts(d.hunts ?? []);
      setHuntsLeft(d.left ?? 0);
    } catch { /* the panel still works without the history */ }
  }, []);
  useEffect(() => { if (ready && config.accounts) void loadHunts(); }, [ready, config.accounts, loadHunts]);

  // Programmes the founder has an alert on (Pro), so each card shows its bell state.
  useEffect(() => {
    if (!ready || !config.accounts) return;
    fetch("/api/alerts").then((r) => r.json()).then((d: { alerts?: { id: string }[] }) => {
      if (alive.current) setWatched(new Set((d.alerts ?? []).map((a) => `programme-${a.id}`)));
    }).catch(() => {});
  }, [ready, config.accounts]);

  /** Funding alerts (Pro): an email when the round opens, and reminders before it closes. */
  const toggleAlert = useCallback(async (t: Target) => {
    const on = !watched.has(t.id);
    if (on && !isPro) { openUpgrade(`Pro watches ${t.name} for you: an email the day it opens, and reminders 14 days and 3 days before it closes.`); return; }
    if (!config.accounts) { setNote("Alerts need an account, so I know where to email you."); return; }
    setWatched((w) => { const n = new Set(w); if (on) n.add(t.id); else n.delete(t.id); return n; });
    const r = await fetch("/api/alerts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ targetId: t.id, on }) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { error?: string } | undefined;
    if (!r?.ok) {
      setWatched((w) => { const n = new Set(w); if (on) n.delete(t.id); else n.add(t.id); return n; });
      setNote(d?.error ?? "That alert didn't save. Try again in a moment.");
      return;
    }
    if (on) say(<>I&apos;m watching {t.name}. I&apos;ll email you when it opens and before it closes.</>);
  }, [watched, isPro, openUpgrade, config.accounts, say]);

  /** "Find more like this" (Pro): a search just for opportunities of the same kind. */
  const moreLike = useCallback(
    async (input: { targetId?: string; text?: string }, label: string) => {
      const upsell = `Pro can ask for more like ${label}. I work out what makes it special, then search the world for others of that kind, just for you.`;
      if (!isPro) { openUpgrade(upsell); return; }
      if (hunting) return;
      if (config.accounts && huntsLeft <= 0) { setHuntNote("You've used today's \"more like this\" search. It resets at midnight GMT, and everything it found stays on your list."); return; }
      setHunting(label);
      setHuntNote(null);
      say(<>Looking for more like {label}. I&apos;ll add what I find to your list.</>);
      const post = async (body: object) => {
        const r = await fetch("/api/scout/more-like", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        return { status: r.status, data: (await r.json().catch(() => ({}))) as HuntResponse };
      };
      try {
        let res = await post({ intake: ws.intake, ...input });
        if (!res.data.hunt) {
          if (res.data.upgrade) openUpgrade(upsell);
          else setHuntNote(res.data.error ?? "That search didn't start. Try again in a moment.");
          return;
        }
        setHuntsLeft((n) => Math.max(0, n - 1));
        let h = res.data.hunt;
        setHunts((list) => [h, ...list.filter((x) => x.id !== h.id)]);
        for (let round = 1; h.more && round < MAX_HUNT_ROUNDS && alive.current; round++) {
          res = await post({ huntId: h.id });
          if (!res.data.hunt) break;
          h = res.data.hunt;
          setHunts((list) => list.map((x) => (x.id === h.id ? h : x)));
          if (res.data.note) setHuntNote(res.data.note);
        }
        if (res.data.note) setHuntNote(res.data.note);
        // Claude ranks what the search found against the founder's profile, with everything else.
        const ranked = await call(false, false);
        if (ranked && Array.isArray(ranked.data.results)) {
          apply(ranked.data);
          const n = ranked.data.results.filter((t) => askedFor(t) === h.seed).length;
          if (n) {
            setFilter("asked");
            celebrate(<>{n} like {h.seed}, ranked for you.</>);
          } else if (!res.data.note) {
            setHuntNote(h.more ? `Still searching for more like ${h.seed}. I'll finish tonight, and new finds appear here.` : `I didn't find one like ${h.seed} that fits you yet. The search is saved, and the database grows every night.`);
          }
        }
      } catch {
        setHuntNote("The search was interrupted. Whatever it found is saved, and I'll finish the rest tonight.");
      } finally {
        if (alive.current) setHunting(null);
      }
    },
    [isPro, openUpgrade, hunting, config.accounts, huntsLeft, say, celebrate, ws.intake, call, apply],
  );

  // Once a search settles, compare what the founder stands for with what their best matches say.
  // It runs once per set of answers and list, and again if some pages weren't read in time.
  const [comparing, setComparing] = useState(false);
  const [valuesNote, setValuesNote] = useState<string | null>(null);
  const comparedFor = useRef("");
  const { founderValues, scoutedAt, intake, briefing } = ws;
  useEffect(() => {
    if (!ready || !config.accounts || !config.ai || !briefing || !answeredValues(founderValues) || scanning || digging || hunting || comparing || !scoutedAt) return;
    const job = JSON.stringify([founderValues, scoutedAt]);
    if (comparedFor.current === job) return;
    comparedFor.current = job;
    setComparing(true);
    setValuesNote(null);
    void (async () => {
      try {
        for (let round = 0; round < 2; round++) {
          const r = await fetch("/api/scout/values", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ intake, primary: briefing.primary, secondary: briefing.secondary, values: founderValues, slow: !!slow }),
          });
          const d = (await r.json().catch(() => ({}))) as { results?: Target[]; waiting?: number; error?: string };
          if (!alive.current) return;
          if (!r.ok || !Array.isArray(d.results)) { setValuesNote(d.error ?? "I couldn't compare your answers with your matches just now. Your list hasn't changed."); return; }
          const results = d.results;
          update((w) => ({ ...w, targets: results }));
          if (!d.waiting) return;
        }
        setValuesNote("Some funders' websites didn't load, so I couldn't compare them with your answers. I'll try again next time you open this page.");
      } catch {
        if (alive.current) setValuesNote("I was interrupted while comparing your answers. Your list hasn't changed.");
      } finally {
        if (alive.current) setComparing(false);
      }
    })();
  }, [ready, config.accounts, config.ai, briefing, founderValues, scoutedAt, intake, scanning, digging, hunting, comparing, slow, update]);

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
        title="Set up your profile to see your funding matches"
        body="I need to know what your business does, how far along it is and what you'd spend the funding on. Then I can find investors and grants that match."
        action={<Link href="/workspace" className="btn-primary">Set up your profile</Link>}
      />
    );

  // Sample profiles from before live search are never shown.
  const ranked = ws.targets.filter((t) => !t.illustrative);
  const askedCount = ranked.filter((t) => askedFor(t)).length;
  const visible = ranked.filter((t) => inFilter(t, filter));
  const prefs = cleanPrefs(intake.prefs);
  const unlockedIds = new Set(ranked.slice(0, FREE_MATCH_LIMIT).map((t) => t.id));
  const people = splitOutreach(ws).people;
  const inCampaign = new Set(people.map((o) => o.targetId));
  const applying = new Set((ws.applications ?? []).map((a) => a.targetId));
  const started = inCampaign.size + (ws.applications?.length ?? 0);

  const topNames = ranked.slice(0, 3).length;
  const headerNote = scanning
    ? null
    : ranked.length === 0
      ? null
      : started === 0
        ? <>I found {ranked.length} funder{ranked.length === 1 ? "" : "s"} that match{ranked.length === 1 ? "es" : ""} your business. Start with the one{topNames === 1 ? "" : "s"} at the top{hasPrefs(intake.prefs) ? "" : ", which match best"}. For an investor, tap <strong className="font-medium text-ink">Write to them</strong> and I&apos;ll write the first message. For a grant, tap <strong className="font-medium text-ink">Apply with me</strong> and I&apos;ll write the answers on the form.</>
        : <>You&apos;ve started {started} message{started === 1 ? "" : "s"} or application{started === 1 ? "" : "s"} so far. Aim to contact five to ten funders.</>;

  return (
    <div>
      <PageHeader
        eyebrow="Funding matches"
        title="Investors and grants that match your business"
        note={headerNote}
        actions={
          <>
          <Link href="/workspace/scout/missed" className="btn-ghost">Closed grants and alerts</Link>
          <button
            className="btn-ghost"
            onClick={() => (summary?.limited ? openUpgrade(limitText(summary.allowance)) : scout(true))}
            disabled={scanning || digging}
            title={digging ? "Still searching: new finds appear as they come in" : undefined}
          >
            {scanning || digging ? "Searching…" : summary?.limited && !isPro ? "Get more searches" : "Search again"}
          </button>
          </>
        }
      >
        Grants, prizes, loans and investors for any kind of business. Each one has a match score, up to 100%. It looks at how far along your business is, what it does, how much funding you need, and whether they are open now. The card says why they match. If you answer the five questions below, funders with the same goals as you move up.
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

      {!scanning && (
        <p className="mb-6 text-sm text-ink-600">
          {hasPrefs(prefs)
            ? [prefs.likes.length && `You asked for ${listTypes(prefs.likes)}, so the ones that match your business come first.`, prefs.avoids.length && `You'd rather avoid ${listTypes(prefs.avoids)}, so ${prefs.avoids.length > 1 ? "those are" : "that is"} at the end of the list.`].filter(Boolean).join(" ")
            : "Showing every kind of funding, best match first."}{" "}
          <Link href="/workspace/plan" className="font-medium text-mint-700 underline-offset-2 hover:underline">{hasPrefs(prefs) ? "Change" : "Choose the kinds you'd like"}</Link>
        </p>
      )}
      {!scanning && !digging && <RouteCheckCard className="mb-6" />}

      {!scanning && config.accounts && config.ai && (
        <ValuesCard business={intake.companyName} value={founderValues} busy={comparing} note={valuesNote} onChange={(v) => update((w) => ({ ...w, founderValues: v }))} />
      )}

      {!scanning && digging && !summary && (
        <div className="card mb-6 overflow-hidden">
          <div className="relative h-1 overflow-hidden bg-ink-100"><div className="scan-bar absolute inset-y-0 w-1/3 bg-mint" /></div>
          <p className="p-5 text-sm text-ink-600">Continuing your last search. New funders appear here as they come in, usually within a minute.</p>
        </div>
      )}
      {!scanning && summary?.limited && <LimitCard a={summary.allowance} isPro={isPro} onUpgrade={() => openUpgrade(limitText(summary.allowance))} />}
      {!scanning && digging && summary?.first && (
        <div className="card mb-6 overflow-hidden" role="status">
          <div className="relative h-1 overflow-hidden bg-ink-100"><div className="scan-bar absolute inset-y-0 w-1/3 bg-mint" /></div>
          <p className="p-5 text-sm text-ink-600">
            {ranked.length
              ? <><strong className="font-medium text-ink">{ranked.length === 1 ? "Here is the first funder I found." : `Here are the first ${ranked.length} funders I found.`}</strong> I&apos;m still searching, and new ones appear here as I find them. You can close this page, and I&apos;ll finish the search tonight.</>
              : <><strong className="font-medium text-ink">I haven&apos;t found a good match yet, so I&apos;m searching more places.</strong> This usually takes a minute or two, and matches appear here as I find them. You can close this page, and I&apos;ll finish the search tonight.</>}
          </p>
        </div>
      )}
      {!scanning && summary && !summary.first && (summary.searches > 0 || !!summary.fromDatabase) && <ScaleBar s={summary} digging={digging} isPro={isPro} onUpgrade={() => openUpgrade(limitText(summary.allowance))} />}
      {note && <div className="mb-6 rounded-xl bg-ink-50 px-4 py-3 text-sm text-ink-600">{note}</div>}
      {!scanning && ws.scoutSource === "live" && (
        <MoreLikePanel
          isPro={isPro}
          hunts={hunts}
          left={huntsLeft}
          hunting={hunting}
          note={huntNote}
          onStart={(text) => moreLike({ text }, text)}
          onShow={() => setFilter("asked")}
          canShow={askedCount > 0}
        />
      )}

      {!scanning && !digging && ranked.length === 0 && ws.scoutSource === "live" && (
        <div className="card mb-8 p-6">
          <p className="font-display text-lg font-semibold">No funding matches found yet</p>
          <p className="mt-2 max-w-xl text-sm text-ink-600">
            I only show funders and grants whose own page I&apos;ve read, and I haven&apos;t found one that matches your business yet. I add new ones every night, or you can search again now.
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
          {bestToResearch(ranked).length > 0 && (
            <div className="card mb-6 flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center">
              <div>
                <p className="font-display text-lg font-semibold">Research your best matches before you apply</p>
                <p className="mt-1 max-w-2xl text-sm text-ink-600">Pick a funder and I&apos;ll find out who they&apos;ve funded, how they choose, how to contact them, and what to say in your application.</p>
              </div>
              <Link href="/workspace/scout/research" className="btn-primary shrink-0">Research my best matches{!isPro && " · Pro"}</Link>
            </div>
          )}
          <div className="mb-5 flex gap-2 overflow-x-auto pb-1">
            {[...FILTERS, ...(askedCount ? [{ id: "asked" as const, label: "Similar to ones you asked for" }] : [])].map((f) => {
              const n = ranked.filter((t) => inFilter(t, f.id)).length;
              if (!n && f.id === "accelerator") return null;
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
                  applying={applying.has(t.id)}
                  onAdd={(el) => writeTo(t, el)}
                  onMoreLike={() => moreLike({ targetId: t.id }, t.name)}
                  huntingThis={hunting === t.name}
                  watching={watched.has(t.id)}
                  onAlert={t.id.startsWith("programme-") ? () => toggleAlert(t) : undefined}
                  liked={isLiked(t, prefs)}
                  isPro={isPro}
                  onUnlock={() => openUpgrade(`You're seeing your top ${FREE_MATCH_LIMIT} matches. Upgrade to see all ${ranked.length}.`)}
                />
              );
            })}
            {digging && filter === "all" && Array.from({ length: 3 }, (_, i) => <LoadingCard key={`loading-${i}`} />)}
          </div>

          {!isPro && ranked.length > FREE_MATCH_LIMIT && (
            <div className="card mt-8 flex flex-col items-start justify-between gap-4 bg-ink p-6 text-white sm:flex-row sm:items-center">
              <div>
                <p className="font-display text-xl font-semibold">{ranked.length - FREE_MATCH_LIMIT === 1 ? "1 more funder matches your business" : `${ranked.length - FREE_MATCH_LIMIT} more funders match your business`}</p>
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

/** Holds a place in the list for a match that is still being found. */
function LoadingCard() {
  return (
    <div className="card animate-pulse p-6" aria-hidden>
      <div className="h-3 w-24 rounded bg-ink-100" />
      <div className="mt-4 h-5 w-3/4 rounded bg-ink-100" />
      <div className="mt-6 h-3 w-full rounded bg-ink-50" />
      <div className="mt-2 h-3 w-5/6 rounded bg-ink-50" />
      <div className="mt-8 h-9 w-full rounded-xl bg-ink-50" />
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
    { n: s.found, label: s.fromDatabase ? "already in our list" : "found for you" },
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
          {s.niche ? <>I&apos;m searching for funding for <strong className="font-medium text-ink">{s.niche}</strong>. </> : null}
          {s.fromDatabase
            ? `${s.fromDatabase} matches for your niche were already in our database, so I didn't need to search the web. Press Search again and I'll search the web for more.`
            : digging
            ? `Still searching: ${s.done} of ${s.planned} planned searches done. New finds appear as I go.`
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


function sizeLabel(t: Target): string {
  if (t.label === "Loan") return "Loan size";
  if (t.label === "Prize or competition") return "Prize";
  if (t.kind === "grant") return t.label && t.label !== "Grant" ? "Amount" : "Grant size";
  return "Cheque size";
}

const REACH_LABEL = { email: "By email", linkedin: "On LinkedIn", website: "Through their website", none: "No contact listed" } as const;

function TargetCard({ t, liked, index, locked, added, applying, onAdd, onUnlock, onMoreLike, huntingThis, isPro, watching, onAlert }: { t: Target; liked: boolean; index: number; locked: boolean; added: boolean; applying: boolean; onAdd: (el: Element) => void; onUnlock: () => void; onMoreLike: () => void; huntingThis: boolean; isPro: boolean; watching: boolean; onAlert?: () => void }) {
  const match = t.match ?? 0;
  const form = isApplication(t);
  const tone = match >= 80 ? "text-mint-700 bg-mint-50" : match >= 65 ? "text-ink bg-ink-50" : "text-ink-600 bg-ink-50";
  return (
    <article className={`card relative flex flex-col overflow-hidden ${locked ? "" : "lift"}`} style={{ ["--i" as string]: index }}>
      <div className={`flex flex-1 flex-col p-5 ${locked ? "pointer-events-none select-none blur-[5px]" : ""}`} aria-hidden={locked}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-ink-400">{t.label ?? KIND_LABEL[t.kind]}</p>
            <h3 className="mt-1 font-display text-lg font-semibold leading-snug">{t.name}</h3>
            <p className="text-sm text-ink-400">{t.org}</p>
            {(liked || t.backup) && <p className="chip mt-2 bg-mint-50 text-mint-700">{liked ? "A kind you asked for" : "Worth applying for as well"}</p>}
          </div>
          <div className={`shrink-0 rounded-xl px-2.5 py-1.5 text-center ${tone}`}>
            <div className="font-display text-xl font-semibold leading-none">{locked ? match : <CountUp to={match} start duration={900} />}%</div>
            <div className="mt-0.5 text-[10px] font-medium">match</div>
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs text-ink-400">{sizeLabel(t)}</dt>
            <dd className="font-semibold">{amount(t)}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">How to reach</dt>
            <dd className="font-semibold">{form ? "Application form" : REACH_LABEL[reachOf(t)]}</dd>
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
            <p className="text-[11px] font-semibold uppercase tracking-wide text-mint-700">Why they match your business</p>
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
          {t.timing && <p><span className="font-medium text-ink">Timing: </span><span className="text-ink-600">{t.timing}</span></p>}
        </div>

        {t.fitNotes && t.fitNotes.length > 0 && (
          <ul className="mt-3 space-y-1 text-xs text-ink-600">
            {t.notesBy === "ai" && <li className="text-[11px] font-medium text-ink-400">Claude&apos;s notes</li>}
            {t.fitNotes.map((n) => (
              <li key={n} className="flex gap-1.5"><span className="text-mint">{t.notesBy === "ai" ? "•" : "✓"}</span>{n}</li>
            ))}
          </ul>
        )}

        {t.values && <SharedValues v={t.values} match={match} />}

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Link href={researchHref(t.id)} className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-600 hover:text-ink" title="Who they fund, how they decide, how to approach them, and what to say">
          <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 text-mint" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M10 5.5C8.5 4 6 3.5 3 3.5v11c3 0 5.5.5 7 2 1.5-1.5 4-2 7-2v-11c-3 0-5.5.5-7 2Zm0 0v11" /></svg>
          Research this funder
          {!isPro && <span className="chip bg-ink-50 !py-0 text-[10px] text-ink-400">Pro</span>}
        </Link>
        <button
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-600 hover:text-ink"
          onClick={onMoreLike}
          disabled={huntingThis}
          title="I'll search for more opportunities of this kind, just for you"
        >
          <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 text-mint" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><circle cx="8.5" cy="8.5" r="5" /><path d="m12.5 12.5 4 4M8.5 6.5v4M6.5 8.5h4" /></svg>
          {huntingThis ? "Finding more like this…" : "Find more like this"}
          {!isPro && <span className="chip bg-ink-50 !py-0 text-[10px] text-ink-400">Pro</span>}
        </button>
        {onAlert && (
          <button
            className={`inline-flex items-center gap-1.5 text-xs font-medium ${watching ? "text-mint-700" : "text-ink-600 hover:text-ink"}`}
            onClick={onAlert}
            title={watching ? "Turn off this alert" : "Email me when it opens, and before it closes"}
          >
            <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 text-mint" fill={watching ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 8a5 5 0 0 1 10 0c0 4 1.5 5.5 1.5 5.5h-13S5 12 5 8ZM8.5 16.5a1.6 1.6 0 0 0 3 0" /></svg>
            {watching ? "Alert on" : "Alert me"}
            {!isPro && <span className="chip bg-ink-50 !py-0 text-[10px] text-ink-400">Pro</span>}
          </button>
        )}
        </div>

        <div className="mt-auto flex items-center justify-between gap-2 pt-5">
          {t.sourceUrl ? (
            <a href={t.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-mint-700 underline-offset-2 hover:underline" title={t.checkedAt ? `Checked ${new Date(t.checkedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : undefined}>
              Source: {hostOf(t.sourceUrl)}
              {t.checkedAt && <span className="text-ink-400"> · checked {new Date(t.checkedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>}
            </a>
          ) : (
            <span className="chip bg-mint-50 text-mint-700">Real funder</span>
          )}
          {form ? (
            <Link href={`/workspace/apply?target=${encodeURIComponent(t.id)}`} className={`${applying ? "btn-ghost" : "btn-primary"} shrink-0 !py-2 text-xs`} title="I'll draft every answer on the application form with you">
              {applying ? "Open application" : "Apply with me"}
            </Link>
          ) : added ? (
            <Link href="/workspace/outreach" className="btn-ghost shrink-0 !py-2 text-xs" title="Your message is waiting in Outreach">
              <span className="anim-pop inline-flex items-center gap-1 text-mint-700">
                <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>
                Open message
              </span>
            </Link>
          ) : (
            <button className="btn-primary shrink-0 !py-2 text-xs" onClick={(e) => onAdd(e.currentTarget)}>Write to them</button>
          )}
        </div>
      </div>
      {locked && (
        <button onClick={onUnlock} className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/50 px-6 text-center text-ink">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-ink text-white"><LockIcon /></span>
          <span className="text-xs font-medium text-ink-400">{t.label ?? KIND_LABEL[t.kind]} · {t.match ?? 0}% match</span>
          {t.why?.[0] && <span className="max-w-[16rem] text-sm font-medium leading-snug">{t.why[0]}</span>}
          <span className="text-sm font-semibold text-mint-700">Upgrade to Pro to see the name</span>
        </button>
      )}
    </article>
  );
}

function MoreLikePanel({ isPro, hunts, left, hunting, note, onStart, onShow, canShow }: {
  isPro: boolean; hunts: HuntState[]; left: number; hunting: string | null; note: string | null;
  onStart: (text: string) => void; onShow: () => void; canShow: boolean;
}) {
  const [text, setText] = useState("");
  const latest = hunts.slice(0, 3);
  return (
    <div className="card mb-6 p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-mint-700">Find more like this</p>
        <span className="chip bg-ink text-[10px] text-white">Pro</span>
      </div>
      <p className="mt-1.5 font-display text-lg font-semibold">Search for funding similar to a grant you already know</p>
      <p className="mt-1 max-w-2xl text-sm text-ink-600">
        Tap <strong className="font-medium text-ink">Find more like this</strong> on any card, or name a grant or programme you&apos;ve seen anywhere, like Start-Up Chile. I look at who runs it, what it gives and who can apply, then search worldwide for similar ones.
      </p>
      <form
        className="mt-4 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => { e.preventDefault(); if (text.trim().length >= 3) onStart(text.trim()); }}
      >
        <SpeakInput
          className="input" wrap="flex-1"
          placeholder="Name or link of the grant, e.g. Start-Up Chile"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={300}
          aria-label="A grant or programme you want more like"
        />
        <button className="btn-primary shrink-0" disabled={!!hunting || text.trim().length < 3}>
          {hunting ? "Searching…" : "Find more like this"}
        </button>
      </form>
      <p className="mt-2 text-xs text-ink-400">
        {isPro
          ? left > 0 ? "You have one of these today. It runs 10 web searches from your daily allowance and resets at midnight GMT." : "You've used today's. It resets at midnight GMT, and what it found stays on your list."
          : "Part of Pro: one of these a day, each one runs 10 web searches."}
      </p>

      {latest.length > 0 && (
        <ul className="mt-4 divide-y divide-ink-100 border-t border-ink-100">
          {latest.map((h) => (
            <li key={h.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <div className="min-w-0">
                <p className="text-sm font-semibold">More like {h.seed}</p>
                {h.pattern && <p className="mt-0.5 text-xs text-ink-600">{h.pattern}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-3 text-xs text-ink-400">
                {hunting === h.seed || h.more ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-mint" />
                    {h.done} of {h.planned} searches · {h.found} found
                  </span>
                ) : (
                  <span>{h.planned} searches · {h.found} found</span>
                )}
                {canShow && <button className="font-medium text-mint-700 underline-offset-2 hover:underline" onClick={onShow}>Show them</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {note && <p className="mt-3 rounded-xl bg-ink-50 px-4 py-3 text-sm text-ink-600">{note}</p>}
    </div>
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
        {value === "no" ? "Only showing funding you can get without moving country." : value === "anywhere" ? "Also showing programmes that pay founders to move there, anywhere in the world." : <>Also showing programmes that pay founders to move to <strong className="font-medium text-ink">{value}</strong>.</>}{" "}
        <button className="font-medium text-mint-700 underline-offset-2 hover:underline" onClick={() => setEditing(true)}>Change</button>
      </p>
    );
  const pick = (v: string) => { onChange(v); setEditing(false); };
  return (
    <div className="card mb-6 p-5">
      <p className="font-display text-lg font-semibold">Would you move to another country to get funding?</p>
      <p className="mt-1 max-w-xl text-sm text-ink-600">Some governments give founders from abroad a grant and a visa to build their business there for a few months. If you say yes, I&apos;ll include those in your matches.</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button className="btn-ghost !py-2 text-sm" onClick={() => pick("no")}>No, I want to stay where I am</button>
        <button className="btn-primary !py-2 text-sm" onClick={() => pick("anywhere")}>Yes, anywhere</button>
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) pick(text.trim()); }}>
          <SpeakInput className="input !py-2 text-sm" wrap="!w-56" value={text} onChange={(e) => setText(e.target.value)} placeholder="Only to… e.g. Portugal" aria-label="Where you'd move" />
          <button className="btn-ghost !py-2 text-sm" disabled={!text.trim()}>Save</button>
        </form>
      </div>
    </div>
  );
}
