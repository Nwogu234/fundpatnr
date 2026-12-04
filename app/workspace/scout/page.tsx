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
  "Re-reading your funding plan…",
  "Searching the web for grants open where you are…",
  "Searching for angels and pre-seed funds that back your sector…",
  "Searching for accelerators and competitions taking applications…",
  "Reading the funders' own pages…",
  "Pulling out amounts, deadlines and how to apply, with the exact words…",
  "Saving what I found to the funding database…",
  "Scoring stage, sector, cheque size and timing…",
];
const STEP_MS = 5000;

type SearchSummary = { queries: string[]; pagesRead: number; offersFound: number } | null;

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
  const [summary, setSummary] = useState<SearchSummary>(null);
  const autoRan = useRef(false);

  const scout = useCallback(
    async (fresh: boolean) => {
      if (!ws.briefing) return;
      setScanning(true);
      setScanStep(0);
      setNote(null);
      const timer = setInterval(() => setScanStep((s) => Math.min(s + 1, SCAN_STEPS.length - 1)), STEP_MS);
      const minDelay = new Promise((r) => setTimeout(r, 1500));
      try {
        const [res] = await Promise.all([
          fetch("/api/scout", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ workspaceId: ws.id, intake: ws.intake, primary: ws.briefing.primary, secondary: ws.briefing.secondary, fresh }),
          }).then(async (r) => ({ status: r.status, data: (await r.json().catch(() => ({}))) as { source?: "live" | "demo"; results?: Target[]; note?: string | null; error?: string; search?: SearchSummary } })),
          minDelay,
        ]);
        if (!Array.isArray(res.data.results)) {
          // Keep the current list; explain what happened in the partner's voice.
          setNote(res.data.error ?? "Scouting failed. Try again in a moment.");
          if (res.status === 429) say("I've hit the hourly search limit. Your current list is still good to work from.");
          return;
        }
        const { results, source = "live", note: n = null, search = null } = res.data;
        setNote(n);
        setSummary(search);
        update((w) => {
          // Drafts written to the old sample profiles go: their contacts were placeholders.
          const sample = new Set(w.targets.filter((t) => t.illustrative).map((t) => t.id));
          const outreach = w.outreach.filter((o) => !(o.status === "Draft" && (sample.has(o.targetId) || /@example\.com$/i.test(o.contact))));
          return { ...w, targets: results, outreach, scoutedAt: new Date().toISOString(), scoutSource: source };
        });
      } catch {
        setNote("Scouting failed. Check your connection and try again.");
      } finally {
        clearInterval(timer);
        setScanning(false);
      }
    },
    [ws.briefing, ws.id, ws.intake, update, say],
  );

  useEffect(() => {
    if (ready && ws.briefing && !autoRan.current && stale(ws.targets, ws.scoutSource, ws.scoutedAt)) {
      autoRan.current = true;
      void scout(false);
    }
  }, [ready, ws.briefing, ws.targets, ws.scoutSource, ws.scoutedAt, scout]);

  if (!ready) return <Loading />;
  if (!ws.briefing)
    return (
      <EmptyState
        title="Let's do your plan first"
        body="I can't tell you who fits until I know what you're building, how far along you are and what the money is for. Without that, any list of investors is a guess."
        action={<Link href="/workspace" className="btn-primary">Answer 4 questions</Link>}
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
          <button className="btn-ghost" onClick={() => scout(true)} disabled={scanning}>
            {scanning ? "Searching…" : "Search again"}
          </button>
        }
      >
        Angels, pre-seed funds and grants, scored on four things: your stage, your sector, the size of your ask, and whether now is a good time for them.
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {ws.scoutSource === "live" && ranked.length > 0 && <ModeBadge live liveLabel="Real funders, with sources" />}
          {ws.scoutedAt && ws.scoutSource === "live" && <span className="text-xs text-ink-400">Updated {new Date(ws.scoutedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</span>}
        </div>
      </PageHeader>

      {!scanning && summary && (
        <div className="mb-4 rounded-xl bg-mint-50 px-4 py-3 text-sm text-mint-700">
          I just searched the web for you and read {summary.pagesRead} {summary.pagesRead === 1 ? "page" : "pages"}
          {summary.offersFound > 0 ? `, found ${summary.offersFound} funding ${summary.offersFound === 1 ? "offer" : "offers"} and saved them` : ", but none of them had funding you could apply for"}.
        </div>
      )}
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
            {visible.filter((t, k) => isPro || unlockedIds.has(t.id) || k < FREE_MATCH_LIMIT + 3).map((t, k) => {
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
            Every entry comes from the funder&apos;s own page. Amounts and deadlines change, so open the source and check before you apply.
          </p>
        </>
      )}
    </div>
  );
}

function hostOf(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return "link"; }
}

function name(t: Target) {
  return t.name;
}

function TargetCard({ t, index, locked, added, onAdd, onUnlock }: { t: Target; index: number; locked: boolean; added: boolean; onAdd: (el: Element) => void; onUnlock: () => void }) {
  const match = t.match ?? 0;
  const tone = match >= 80 ? "text-mint-700 bg-mint-50" : match >= 65 ? "text-ink bg-ink-50" : "text-ink-600 bg-ink-50";
  return (
    <article className={`card relative flex flex-col overflow-hidden ${locked ? "" : "lift"}`} style={{ ["--i" as string]: index }}>
      <div className={`flex flex-1 flex-col p-5 ${locked ? "pointer-events-none select-none blur-[5px]" : ""}`} aria-hidden={locked}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-ink-400">{KIND_LABEL[t.kind]}</p>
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
            <dt className="text-xs text-ink-400">{t.kind === "grant" ? "Grant size" : "Cheque size"}</dt>
            <dd className="font-semibold">{t.chequeMin === 0 ? "Tax relief pathway" : t.chequeMin === t.chequeMax ? formatGBP(t.chequeMax) : `${formatGBP(t.chequeMin)}–${formatGBP(t.chequeMax)}`}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">How to reach</dt>
            <dd className="font-semibold">{t.channel}</dd>
          </div>
        </dl>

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
        <button onClick={onUnlock} className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/40 text-ink">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-ink text-white"><LockIcon /></span>
          <span className="text-sm font-medium">Included in Pro</span>
        </button>
      )}
    </article>
  );
}
