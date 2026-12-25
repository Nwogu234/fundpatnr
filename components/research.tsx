"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { SpeakArea } from "@/components/SpeakField";
import { CHANCE_LABEL, EMPTY_FACTS, researchHref, STORY_FIELDS, type FunderPlan, type ResearchSummary } from "@/lib/research";
import { useWorkspace } from "@/lib/store";
import type { PitchFacts } from "@/lib/types";

/** Everything this founder has had researched, and how many are left this month. */
export function useResearchList() {
  const { config, ready } = useWorkspace();
  const [state, setState] = useState<{ list: ResearchSummary[]; left: number; cap: number; loaded: boolean }>({ list: [], left: 0, cap: 0, loaded: false });
  const reload = useCallback(async () => {
    const d = await fetch("/api/research", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    setState((s) => ({ ...s, ...(d ?? {}), loaded: true }));
  }, []);
  useEffect(() => { if (ready && config.accounts) void reload(); }, [ready, config.accounts, reload]);
  return { ...state, reload };
}

export function ChanceChip({ chance }: { chance: FunderPlan["chance"] }) {
  return <span className={`chip ${chance === "strong" ? "bg-mint text-white" : chance === "possible" ? "bg-mint-50 text-mint-700" : "bg-amber-50 text-amber-800"}`}>{CHANCE_LABEL[chance]}</span>;
}

/** A line inside Apply or Outreach that says whether this funder has been researched, and opens it. */
export function ResearchStrip({ researchKey, form }: { researchKey: string; form: boolean }) {
  const { list, loaded } = useResearchList();
  const { config, isPro } = useWorkspace();
  if (!config.ai || !loaded) return null;
  const r = list.find((x) => x.key === researchKey);
  const done = r?.status === "ready";
  return (
    <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink-100 bg-white px-4 py-3">
      <p className="min-w-0 flex-1 text-sm text-ink-600">
        {done
          ? <><strong className="font-medium text-ink">I&apos;ve researched this funder.</strong> {form ? "When I draft your answers, I use what I found about who they fund and how they choose." : "When I write your message, I use what I found."}</>
          : <><strong className="font-medium text-ink">Research this funder before you write.</strong> I&apos;ll find out who they&apos;ve funded, how they choose and how to contact them, then use it in {form ? "your answers" : "your message"}.</>}
      </p>
      <Link href={researchHref(researchKey)} className="btn-ghost shrink-0 !px-3 !py-1.5 text-xs">{done ? "Open research" : r && r.status !== "failed" ? "Carry on" : isPro ? "Research this funder" : "Research this funder · Pro"}</Link>
    </div>
  );
}

/** The three questions only the founder can answer. Saved as they type, and shared by everything Claude writes. */
export function StoryFields() {
  const { ws, update } = useWorkspace();
  const facts = { ...EMPTY_FACTS, ...ws.pitchFacts };
  const set = (k: keyof PitchFacts, v: string) => update((w) => ({ ...w, pitchFacts: { ...EMPTY_FACTS, ...w.pitchFacts, [k]: v } }));
  return (
    <div className="grid gap-5">
      {STORY_FIELDS.map((f) => (
        <label key={f.key} className="block">
          <span className="font-display text-[15px] font-semibold text-ink">{f.label} <span className="font-sans text-xs font-normal text-ink-400">(optional)</span></span>
          <span className="mt-0.5 block text-sm text-ink-600">{f.hint}</span>
          <span className="mt-1 block text-sm text-ink-400">For example: &ldquo;{f.example}&rdquo;</span>
          <SpeakArea wrap="mt-2" className="input text-sm leading-relaxed" rows={3} maxLength={1500} value={facts[f.key]} onChange={(e) => set(f.key, e.target.value)} />
        </label>
      ))}
      <p className="text-xs text-ink-400">Rough notes are fine. Only write what you&apos;re happy for a funder to read. I never put these answers into web searches.</p>
    </div>
  );
}
