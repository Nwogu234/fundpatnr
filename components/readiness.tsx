"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { usePartner } from "@/components/partner";
import { CopyButton } from "@/components/ui";
import { GROUPS, buildReadiness, nextBestStep, type GroupId, type HelpTask, type ReadinessStep, type StepAction } from "@/lib/readiness";
import { useWorkspace } from "@/lib/store";
import type { HelpDraft } from "@/lib/types";

/**
 * The "What funders check" list. Like an SEO audit: no step guarantees money, but each one is
 * something backers check. Steps tick themselves from what FundPatnr already knows,
 * and "Help me" does the work where FundPatnr can.
 */
export function ReadinessPath() {
  const { ws, update } = useWorkspace();
  const { celebrate, say } = usePartner();
  const steps = useMemo(() => buildReadiness(ws), [ws]);
  const next = nextBestStep(steps);
  const [open, setOpen] = useState<string | null>(null);
  const openId = open ?? next?.id ?? null;

  const now = steps.filter((s) => s.when === "now");
  const later = steps.filter((s) => s.when === "later");
  const doneCount = now.filter((s) => s.done).length;

  const mark = (s: ReadinessStep, done: boolean, el?: Element | null) => {
    update((w) => ({ ...w, checklistOverrides: { ...w.checklistOverrides, [s.id]: done } }));
    if (!done) {
      say("Marked as not done. It's back on your list.");
      return;
    }
    const left = now.filter((x) => !x.done && x.id !== s.id).length;
    celebrate(left === 0 ? "You've done everything on the list for this stage. Next, open Funding matches." : `Done. ${left} left on your list for this stage.`, el, left === 0);
  };

  return (
    <section className="mt-12">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="font-display text-[28px] font-semibold tracking-tight">What funders check before they say yes</h2>
          <p className="mt-1.5 text-[15px] leading-relaxed text-ink-400">
            Work through this list to improve your chances. I&apos;ve ticked the ones your profile already covers. Nobody can promise you funding, but these are the things investors and grant assessors look at.
          </p>
        </div>
        <div className="text-right">
          <p className="font-display text-3xl font-semibold tracking-tight">
            {doneCount}
            <span className="text-ink-300"> / {now.length}</span>
          </p>
          <p className="text-sm text-ink-400">done for this stage</p>
        </div>
      </div>

      {/* The audit at a glance */}
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {(Object.keys(GROUPS) as GroupId[]).map((g) => {
          const items = now.filter((s) => s.group === g);
          if (!items.length) return null;
          const d = items.filter((s) => s.done).length;
          return (
            <div key={g} className="card p-4">
              <p className="text-sm font-medium text-ink">{GROUPS[g].name}</p>
              <p className="mt-0.5 text-xs text-ink-400">{d} of {items.length} done</p>
              <div className="mt-3 flex gap-1">
                {items.map((s) => (
                  <span key={s.id} className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${s.done ? "bg-mint" : "bg-ink-100"}`} />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {next && (
        <div className="card anim-rise mb-8 overflow-hidden border-mint/40">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-mint-50 px-5 py-3">
            <p className="text-[13px] font-medium text-mint-700">Do this next · {next.time}</p>
          </div>
          <StepBody step={next} expanded onMark={mark} />
        </div>
      )}

      <div className="space-y-8">
        {(Object.keys(GROUPS) as GroupId[]).map((g) => {
          const items = now.filter((s) => s.group === g && s.id !== next?.id);
          if (!items.length) return null;
          return (
            <div key={g}>
              <h3 className="font-semibold text-ink">{GROUPS[g].name}</h3>
              <p className="text-sm text-ink-400">{GROUPS[g].blurb}</p>
              <ul className="mt-3 space-y-2">
                {items.map((s) => (
                  <li key={s.id}>
                    <StepRow step={s} expanded={openId === s.id} onToggle={() => setOpen(openId === s.id ? "" : s.id)} onMark={mark} />
                  </li>
                ))}
              </ul>
            </div>
          );
        })}

        {later.length > 0 && (
          <div>
            <h3 className="font-semibold text-ink">Once your company is registered</h3>
            <p className="text-sm text-ink-400">You can only do these after you register a company, so leave them for now.</p>
            <ul className="mt-3 space-y-2 opacity-70">
              {later.map((s) => (
                <li key={s.id}>
                  <StepRow step={s} expanded={openId === s.id} onToggle={() => setOpen(openId === s.id ? "" : s.id)} onMark={mark} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

function StepRow({ step, expanded, onToggle, onMark }: { step: ReadinessStep; expanded: boolean; onToggle: () => void; onMark: (s: ReadinessStep, done: boolean, el?: Element | null) => void }) {
  return (
    <div className={`rounded-2xl border bg-white transition-colors ${expanded ? "border-ink-200 shadow-card" : "border-ink-100"}`}>
      <div className="flex items-center gap-3 px-4 py-3">
        <Tick done={step.done} onClick={(el) => onMark(step, !step.done, el)} />
        <button type="button" className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left" onClick={onToggle} aria-expanded={expanded}>
          <span className="min-w-0">
            <span className={`block text-[15px] font-medium ${step.done ? "text-ink-400" : "text-ink"}`}>{step.label}</span>
            {step.done && step.basis === "found" && <span className="text-xs text-mint-700">Already in your profile</span>}
            {!step.done && <span className="text-xs text-ink-400">{step.time}</span>}
          </span>
          <svg viewBox="0 0 20 20" className={`h-4 w-4 shrink-0 text-ink-300 transition-transform ${expanded ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m5 8 5 5 5-5" /></svg>
        </button>
      </div>
      {expanded && <StepBody step={step} onMark={onMark} />}
    </div>
  );
}

function StepBody({ step, expanded = false, onMark }: { step: ReadinessStep; expanded?: boolean; onMark: (s: ReadinessStep, done: boolean, el?: Element | null) => void }) {
  return (
    <div className={`anim-rise-sm px-5 pb-5 ${expanded ? "pt-5" : "border-t border-ink-100 pt-4"}`}>
      {expanded && (
        <div className="mb-4 flex items-center gap-3">
          <Tick done={step.done} onClick={(el) => onMark(step, !step.done, el)} />
          <h3 className="font-display text-xl font-semibold tracking-tight">{step.label}</h3>
        </div>
      )}
      <div className="grid gap-5 md:grid-cols-2">
        <div>
          <p className="label">Why funders check this</p>
          <p className="mt-1.5 text-[15px] leading-relaxed text-ink-600">{step.why}</p>
        </div>
        <div>
          <p className="label">How to do it</p>
          <ol className="mt-1.5 space-y-1.5 text-[15px] leading-relaxed text-ink-600">
            {step.how.map((h, k) => (
              <li key={k} className="flex gap-2">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-ink-50 text-[11px] font-semibold text-ink-600">{k + 1}</span>
                {h}
              </li>
            ))}
          </ol>
        </div>
      </div>
      <Actions step={step} onMark={onMark} />
    </div>
  );
}

function Actions({ step, onMark }: { step: ReadinessStep; onMark: (s: ReadinessStep, done: boolean, el?: Element | null) => void }) {
  const { ws, update } = useWorkspace();
  const [busy, setBusy] = useState<HelpTask | null>(null);
  const help = step.actions.find((a): a is Extract<StepAction, { kind: "help" }> => a.kind === "help");
  const draft = help ? ws.helpDrafts?.[help.task] : undefined;

  async function run(task: HelpTask) {
    setBusy(task);
    try {
      const r = await fetch("/api/ai/help", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ task, intake: ws.intake, profile: ws.profile ?? null, briefing: ws.briefing }),
      });
      const data = (await r.json()) as { draft?: HelpDraft };
      if (data.draft) update((w) => ({ ...w, helpDrafts: { ...w.helpDrafts, [task]: data.draft! } }));
    } finally {
      setBusy(null);
    }
  }

  const applyOneLiner = (line: string, el: Element) => {
    update((w) => ({
      ...w,
      intake: { ...w.intake, building: line },
      profile: w.profile ? { ...w.profile, oneLiner: line, sources: { ...w.profile.sources, oneLiner: "founder" } } : w.profile,
    }));
    onMark(step, true, el);
  };

  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-center gap-2">
        {step.actions.map((a) =>
          a.kind === "help" ? (
            <button key={a.label} className="btn-primary !py-2 text-sm" disabled={!!busy} onClick={() => void run(a.task)}>
              {busy === a.task ? "Working on it…" : draft ? "Try again" : a.label}
            </button>
          ) : a.kind === "goto" ? (
            <Link key={a.label} href={a.href} className="btn-primary !py-2 text-sm">{a.label} →</Link>
          ) : (
            <a key={a.label} href={a.href} target="_blank" rel="noreferrer" className="btn-ghost !py-2 text-sm">{a.label} ↗</a>
          ),
        )}
        {!step.done && (
          <button className="btn-link ml-auto" onClick={(e) => onMark(step, true, e.currentTarget)}>I&apos;ve done this</button>
        )}
      </div>
      {draft && (
        <div className="anim-rise-sm mt-4 rounded-2xl border border-ink-100 bg-paper p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-ink">{draft.title}</p>
            <span className="chip bg-white text-ink-400">{draft.by === "ai" ? "Written with Claude" : "Fill in the brackets"}</span>
          </div>
          {draft.options && draft.options.length > 0 && (
            <ul className="mt-3 space-y-2">
              {draft.options.map((o, k) => (
                <li key={k} className="flex items-start justify-between gap-3 rounded-xl border border-ink-100 bg-white px-3.5 py-2.5">
                  <span className="text-[15px] text-ink">{o}</span>
                  {step.id === "one_liner" || step.id === "customer" ? (
                    <button className="btn-ghost shrink-0 !px-3 !py-1.5 text-xs" onClick={(e) => applyOneLiner(o, e.currentTarget)}>Use this</button>
                  ) : (
                    <CopyButton text={o} />
                  )}
                </li>
              ))}
            </ul>
          )}
          {draft.text && <p className="mt-3 whitespace-pre-wrap text-[14.5px] leading-relaxed text-ink-600">{draft.text}</p>}
          {!draft.options?.length && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <CopyButton text={draft.text} label="Copy" />
              {!step.done && (
                <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={(e) => onMark(step, true, e.currentTarget)}>Filled in and saved. Tick it off</button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Tick({ done, onClick }: { done: boolean; onClick: (el: Element) => void }) {
  return (
    <button
      type="button"
      onClick={(e) => onClick(e.currentTarget)}
      title={done ? "Mark as not done" : "Mark as done"}
      className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition-colors ${done ? "border-mint bg-mint text-white" : "border-ink-200 text-transparent hover:border-mint hover:text-mint-200"}`}
    >
      <svg viewBox="0 0 20 20" className={`h-3.5 w-3.5 ${done ? "anim-pop" : ""}`} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>
    </button>
  );
}
