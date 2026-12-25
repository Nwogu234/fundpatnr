"use client";

import Link from "next/link";
import { useState } from "react";
import { SpeakArea } from "@/components/SpeakField";
import { formatGBP } from "@/lib/briefing";
import { checkRoute, cleanPrefs, EMPTY_PREFS, FUNDING_TYPES, hasPrefs, listTypes } from "@/lib/prefs";
import { useWorkspace } from "@/lib/store";
import type { FundingPrefs, FundingType, Intake } from "@/lib/types";

/** Two buttons for each kind of funding, and a box for anything else. Nothing here has to be answered. */
export function PrefsPicker({ value, onChange }: { value: FundingPrefs; onChange: (p: FundingPrefs) => void }) {
  const set = (id: FundingType, to: "likes" | "avoids") => {
    const was = value[to].includes(id);
    const without = { ...value, likes: value.likes.filter((x) => x !== id), avoids: value.avoids.filter((x) => x !== id) };
    onChange(was ? without : { ...without, [to]: [...without[to], id] });
  };
  return (
    <div>
      <ul className="divide-y divide-ink-100 border-y border-ink-100">
        {FUNDING_TYPES.map((t) => {
          const like = value.likes.includes(t.id);
          const avoid = value.avoids.includes(t.id);
          return (
            <li key={t.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
              <div className="min-w-0">
                <p className="font-medium text-ink">{t.label}</p>
                <p className="mt-0.5 text-sm leading-relaxed text-ink-400">{t.hint}</p>
              </div>
              <div className="flex shrink-0 gap-2" role="group" aria-label={t.label}>
                <Choice on={like} tone="like" onClick={() => set(t.id, "likes")}>I&apos;d like this</Choice>
                <Choice on={avoid} tone="avoid" onClick={() => set(t.id, "avoids")}>I&apos;d rather not</Choice>
              </div>
            </li>
          );
        })}
      </ul>
      <label className="mt-5 block">
        <span className="text-sm font-medium text-ink-600">Do you have your own idea of how you want to fund your business? <span className="text-ink-400">(optional)</span></span>
        <SpeakArea
          className="input min-h-[90px]" wrap="mt-1.5" maxLength={600}
          placeholder="For example: I want to join an accelerator because I need mentors. I don't like how investors behave."
          value={value.words} onChange={(e) => onChange({ ...value, words: e.target.value })}
        />
      </label>
      <p className="mt-2 text-xs text-ink-400">Only you see these answers. I never show them to funders.</p>
    </div>
  );
}

function Choice({ on, tone, onClick, children }: { on: boolean; tone: "like" | "avoid"; onClick: () => void; children: React.ReactNode }) {
  const active = tone === "like" ? "border-mint bg-mint-50 text-mint-700" : "border-ink bg-ink text-white";
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`press whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${on ? active : "border-ink-100 bg-white text-ink-600 hover:border-ink-300"}`}>
      {children}
    </button>
  );
}

/** What the partner says back about the choices so far. */
export function prefsTake(p: FundingPrefs, status: Intake["status"]): string {
  const company = status === "uk_ltd" || status === "global";
  const wantsShares = p.likes.filter((l) => l === "angel" || l === "fund");
  if (wantsShares.length && !company) return `To get money from ${listTypes(wantsShares, "or")}, you need a registered company, because they buy shares in it. I'll show you how to register one, and what to apply for until then.`;
  if (p.likes.includes("accelerator")) return `I'll put accelerators first. Many take a small share of your company and some take none${p.avoids.some((a) => a === "angel" || a === "fund") ? ", so check that if you'd rather not have investors" : ""}. If they're slow to reply, I'll suggest something smaller to apply for while you wait.`;
  if (p.likes.length) return `I'll build your plan around ${listTypes(p.likes)}. If that's slow to work, I'll suggest something else to apply for at the same time.`;
  if (p.avoids.length) return `I'll put ${listTypes(p.avoids)} last, and recommend where to start from everything else.`;
  if (p.words.trim()) return "I'll read this and build your plan around it.";
  return "Not sure? Leave this blank, and I'll recommend where to start.";
}

/** On the Funding plan: what the founder asked for, and a way to change it. */
export function PrefsCard({ onSave }: { onSave: (p: FundingPrefs) => void }) {
  const { ws } = useWorkspace();
  const saved = cleanPrefs(ws.intake.prefs);
  const [draft, setDraft] = useState<FundingPrefs | null>(null);
  const set = hasPrefs(saved);

  if (draft)
    return (
      <form className="card mb-6 p-5 sm:p-6" onSubmit={(e) => { e.preventDefault(); setDraft(null); onSave(cleanPrefs(draft)); }}>
        <h2 className="font-display text-lg font-semibold">What kinds of funding would you like for your business?</h2>
        <p className="mb-4 mt-1 text-sm text-ink-600">I&apos;ll build your funding plan around your answer and put those funders first in your matches.</p>
        <PrefsPicker value={draft} onChange={setDraft} />
        <p className="mt-4 text-sm text-ink-600" aria-live="polite">{prefsTake(draft, ws.intake.status)}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <button className="btn-primary !py-2 text-sm">Update my funding plan</button>
          <button type="button" className="btn-ghost !py-2 text-sm" onClick={() => setDraft(null)}>Cancel</button>
        </div>
      </form>
    );

  return (
    <div className="card mb-6 flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center">
      <div>
        <h2 className="font-display text-lg font-semibold">{set ? "The kinds of funding you asked for" : "Is there a kind of funding you'd prefer?"}</h2>
        <p className="mt-1 max-w-2xl text-sm text-ink-600">
          {set
            ? [saved.likes.length && `You'd like ${listTypes(saved.likes)}.`, saved.avoids.length && `You'd rather avoid ${listTypes(saved.avoids)}.`].filter(Boolean).join(" ")
            : "This plan is my recommendation. If you'd rather go for accelerators, grants, investors or something else, tell me and I'll change the plan."}
        </p>
      </div>
      <button className="btn-ghost shrink-0" onClick={() => setDraft(ws.intake.prefs ? saved : EMPTY_PREFS)}>{set ? "Change this" : "Choose what I'd like"}</button>
    </div>
  );
}

const ROUTE_TITLE = {
  few: (w: string) => `I haven't found many ${w} that match your business yet, so apply for this too`,
  refused: (w: string) => `Keep going for ${w}, and apply for this too`,
  waiting: (w: string) => `Something to apply for while you wait to hear about ${w}`,
};

/** Shown only when the kind of funding they asked for is slow, thin or saying no: something else worth applying for now. */
export function RouteCheckCard({ className = "" }: { className?: string }) {
  const { ws } = useWorkspace();
  const r = checkRoute(ws);
  if (!r) return null;
  const b = r.backup;
  const facts = b ? [b.label, b.chequeMax ? `up to ${formatGBP(b.chequeMax)}` : "", `${b.match ?? 0}% match`, b.timing].filter(Boolean).join(" · ") : "";
  return (
    <section className={`card border-mint/40 p-5 sm:p-6 ${className}`}>
      <h2 className="font-display text-lg font-semibold">{b ? ROUTE_TITLE[r.status](r.wanted) : `Go for other funding alongside ${r.wanted}`}</h2>
      <p className="mt-1 max-w-2xl text-sm text-ink-600">{r.message}</p>
      {b ? (
        <div className="mt-4 flex flex-col items-start justify-between gap-4 rounded-xl bg-mint-50 p-4 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <p className="font-medium text-ink">{b.name}</p>
            <p className="mt-0.5 text-sm text-ink-600">{facts}</p>
            {b.fitNotes?.[0] && <p className="mt-1 text-sm text-ink-600">{b.fitNotes[0]}</p>}
          </div>
          <Link href={`/workspace/apply?target=${encodeURIComponent(b.id)}`} className="btn-primary shrink-0">Apply with me</Link>
        </div>
      ) : (
        <Link href="/workspace/scout" className="btn-ghost mt-4">See my other funding matches</Link>
      )}
    </section>
  );
}
