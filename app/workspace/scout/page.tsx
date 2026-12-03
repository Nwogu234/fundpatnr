"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { EmptyState, LockIcon, ModeBadge, PageHeader } from "@/components/ui";
import { formatGBP } from "@/lib/briefing";
import { FREE_MATCH_LIMIT, useWorkspace } from "@/lib/store";
import { draftForTarget } from "@/lib/templates";
import type { OutreachItem, Target, TargetKind } from "@/lib/types";

const FILTERS: { id: "all" | TargetKind; label: string }[] = [
  { id: "all", label: "All matches" },
  { id: "angel", label: "Angels" },
  { id: "micro_vc", label: "Pre-Seed / Micro-VC" },
  { id: "grant", label: "Grants & schemes" },
];

const KIND_LABEL: Record<TargetKind, string> = { angel: "Angel investor", micro_vc: "Pre-Seed / Micro-VC", grant: "Grant / scheme" };

const SCAN_STEPS = [
  "Reading your Ground Your Feet profile…",
  "Searching active angel networks and SEIS syndicates…",
  "Checking first-time angels writing £10k–£100k cheques…",
  "Scanning pre-seed and micro-VC portfolios for thesis fit…",
  "Checking open Innovate UK, regional and SBRI-style calls…",
  "Scoring stage, sector, cheque size and timing…",
  "Shortlisting your 2–5 right-fit backers…",
];

export default function ScoutPage() {
  const { ws, update, isPro, openUpgrade, config, ready } = useWorkspace();
  const [scanning, setScanning] = useState(false);
  const [scanStep, setScanStep] = useState(0);
  const [filter, setFilter] = useState<"all" | TargetKind>("all");
  const [note, setNote] = useState<string | null>(null);
  const autoRan = useRef(false);

  const scout = useCallback(
    async (fresh: boolean) => {
      if (!ws.briefing) return;
      setScanning(true);
      setScanStep(0);
      setNote(null);
      const timer = setInterval(() => setScanStep((s) => Math.min(s + 1, SCAN_STEPS.length - 1)), 420);
      const minDelay = new Promise((r) => setTimeout(r, SCAN_STEPS.length * 420));
      try {
        const [res] = await Promise.all([
          fetch("/api/scout", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ workspaceId: ws.id, intake: ws.intake, primary: ws.briefing.primary, secondary: ws.briefing.secondary, fresh }),
          }).then((r) => r.json() as Promise<{ source: "live" | "demo"; results: Target[]; note: string | null }>),
          minDelay,
        ]);
        setNote(res.note);
        update((w) => ({ ...w, targets: res.results, scoutedAt: new Date().toISOString(), scoutSource: res.source }));
      } catch {
        setNote("Scouting failed. Check your connection and try again.");
      } finally {
        clearInterval(timer);
        setScanning(false);
      }
    },
    [ws.briefing, ws.id, ws.intake, update],
  );

  useEffect(() => {
    if (ready && ws.briefing && ws.targets.length === 0 && !autoRan.current) {
      autoRan.current = true;
      void scout(false);
    }
  }, [ready, ws.briefing, ws.targets.length, scout]);

  if (!ready) return <div className="h-96 animate-pulse rounded-2xl bg-ink-50" />;
  if (!ws.briefing)
    return (
      <EmptyState
        title="First, let's ground your feet"
        body="Answer the 4 plain-English questions so FundPatnr knows your stage, location and what the money is for. Then we'll scout the right backers."
        action={<Link href="/workspace" className="btn-accent">Start the 4 questions</Link>}
      />
    );

  const ranked = ws.targets;
  const visible = filter === "all" ? ranked : ranked.filter((t) => t.kind === filter);
  const unlockedIds = new Set(ranked.slice(0, FREE_MATCH_LIMIT).map((t) => t.id));
  const inCampaign = new Set(ws.outreach.map((o) => o.targetId));

  function addToCampaign(t: Target) {
    if (inCampaign.has(t.id)) return;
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
  }

  return (
    <div>
      <PageHeader
        eyebrow="Step 2 · Live Investor & Grant Scout"
        title="Your 2–5 right people, not 200 cold names."
        actions={
          <button className="btn-accent" onClick={() => scout(true)} disabled={scanning}>
            {scanning ? "Scouting…" : "↻ Scout Fresh Targets"}
          </button>
        }
      >
        FundPatnr scans angels (including newer angels testing £25k–£100k cheques), pre-seed funds and grant schemes, then scores each one on stage, sector, cheque size and timing.
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <ModeBadge live={ws.scoutSource === "live"} liveLabel="Live web scout" demoLabel={config.scoutLive ? "Fallback results" : "Built-in demo dataset"} />
          {ws.scoutedAt && <span className="text-xs text-ink-400">Last scouted {new Date(ws.scoutedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</span>}
        </div>
      </PageHeader>

      {note && <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{note}</div>}

      {scanning && (
        <div className="card mb-8 overflow-hidden">
          <div className="relative h-1 overflow-hidden bg-ink-100">
            <div className="scan-bar absolute inset-y-0 w-1/3 bg-mint" />
          </div>
          <ul className="space-y-2 p-6 font-mono text-[13px]">
            {SCAN_STEPS.slice(0, scanStep + 1).map((s, k) => (
              <li key={s} className={k === scanStep ? "text-ink" : "text-ink-400"}>
                <span className={k === scanStep ? "text-mint" : "text-mint-600"}>{k === scanStep ? "›" : "✓"}</span> {s}
              </li>
            ))}
          </ul>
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

          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {visible.filter((t, k) => isPro || unlockedIds.has(t.id) || k < FREE_MATCH_LIMIT + 3).map((t) => {
              const locked = !isPro && !unlockedIds.has(t.id);
              return (
                <TargetCard
                  key={t.id}
                  t={t}
                  locked={locked}
                  added={inCampaign.has(t.id)}
                  onAdd={() => addToCampaign(t)}
                  onUnlock={() => openUpgrade(`You're seeing your top ${FREE_MATCH_LIMIT} matches. Go Pro to see all ${ranked.length} scouted investors and grants.`)}
                />
              );
            })}
          </div>

          {!isPro && ranked.length > FREE_MATCH_LIMIT && (
            <div className="card mt-8 flex flex-col items-start justify-between gap-4 bg-ink p-6 text-white sm:flex-row sm:items-center">
              <div>
                <p className="font-serif text-xl font-semibold">{ranked.length - FREE_MATCH_LIMIT} more matches found for you</p>
                <p className="mt-1 text-sm text-ink-200">Your free plan shows your top {FREE_MATCH_LIMIT}. Unlock the full list of angels, funds and grants.</p>
              </div>
              <button className="btn-accent" onClick={() => openUpgrade(`Unlock all ${ranked.length} scouted matches.`)}>Unlock full list</button>
            </div>
          )}

          {ranked.some((t) => t.illustrative) && (
            <p className="mt-6 text-xs text-ink-400">
              Demo dataset: angel and fund profiles are illustrative composites with placeholder contacts. Grant entries describe real types of UK schemes, but rounds open and close, so always check the official site. Connect SCOUT_WEBHOOK_URL for live results.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function TargetCard({ t, locked, added, onAdd, onUnlock }: { t: Target; locked: boolean; added: boolean; onAdd: () => void; onUnlock: () => void }) {
  const match = t.match ?? 0;
  const tone = match >= 80 ? "text-mint-700 bg-mint-50" : match >= 65 ? "text-sky-700 bg-sky-50" : "text-ink-600 bg-ink-50";
  return (
    <article className="card relative flex flex-col overflow-hidden">
      <div className={`flex flex-1 flex-col p-5 ${locked ? "pointer-events-none select-none blur-[5px]" : ""}`} aria-hidden={locked}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="label">{KIND_LABEL[t.kind]}</p>
            <h3 className="mt-1 font-serif text-lg font-semibold leading-snug">{t.name}</h3>
            <p className="text-sm text-ink-400">{t.org}</p>
          </div>
          <div className={`shrink-0 rounded-xl px-2.5 py-1.5 text-center ${tone}`}>
            <div className="font-serif text-xl font-semibold leading-none">{match}%</div>
            <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider">match</div>
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs text-ink-400">{t.kind === "grant" ? "Grant size" : "Cheque size"}</dt>
            <dd className="font-semibold">{t.chequeMin === 0 ? "Tax relief pathway" : `${formatGBP(t.chequeMin)}–${formatGBP(t.chequeMax)}`}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-400">How to reach</dt>
            <dd className="font-semibold">{t.channel}</dd>
          </div>
        </dl>

        <div className="mt-4 space-y-2 text-sm">
          <p><span className="font-semibold">Thesis fit: </span><span className="text-ink-600">{t.thesis}</span></p>
          {t.timing && <p><span className="font-semibold">Timing: </span><span className="text-ink-600">{t.timing}</span></p>}
        </div>

        {t.fitNotes && t.fitNotes.length > 0 && (
          <ul className="mt-3 space-y-1 text-xs text-ink-600">
            {t.fitNotes.map((n) => (
              <li key={n} className="flex gap-1.5"><span className="text-mint">●</span>{n}</li>
            ))}
          </ul>
        )}

        <div className="mt-auto flex items-center justify-between gap-2 pt-5">
          {t.illustrative ? <span className="chip bg-amber-50 text-amber-700">Illustrative profile</span> : <span className="chip bg-mint-50 text-mint-700">Live result</span>}
          <button className={added ? "btn-ghost !py-2 text-xs" : "btn-primary !py-2 text-xs"} onClick={onAdd} disabled={added}>
            {added ? "In campaign ✓" : "+ Add to Campaign"}
          </button>
        </div>
      </div>
      {locked && (
        <button onClick={onUnlock} className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/40 text-ink">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-ink text-white"><LockIcon /></span>
          <span className="text-sm font-semibold">Unlock with Pro</span>
        </button>
      )}
    </article>
  );
}
