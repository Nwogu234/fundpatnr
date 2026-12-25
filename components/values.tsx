"use client";

import { useState } from "react";
import { EMPTY_VALUES, VALUES, answeredValues } from "@/lib/values";
import type { FounderValues, SharedValue, ValuesMatch } from "@/lib/types";

/** Five short questions on what the founder stands for, one at a time. Every one can be skipped. */
export function ValuesCard({ value, onChange, busy, note }: { value?: FounderValues; onChange: (v: FounderValues) => void; busy: boolean; note: string | null }) {
  const [step, setStep] = useState<number | null>(null);
  const [draft, setDraft] = useState<FounderValues>({ ...EMPTY_VALUES, ...value });
  const n = answeredValues(value);

  if (step === null)
    return (
      <div className="card mb-6 flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center">
        <div>
          <p className="font-display text-lg font-semibold">{n ? "Matched on what you stand for" : "Find backers who see it the way you do"}</p>
          <p className="mt-1 max-w-xl text-sm text-ink-600" aria-live="polite">
            {busy
              ? "Reading what your best matches say they stand for, and comparing it with your answers. This takes up to two minutes."
              : note ?? (n
                ? `You've answered ${n} of 5. Backers who want what you want move up your list, and each card shows their own words.`
                : "Answer up to five short questions about your vision and how you work. I'll compare them with what your best matches say about themselves.")}
          </p>
        </div>
        <button className={n ? "btn-ghost shrink-0" : "btn-primary shrink-0"} disabled={busy} onClick={() => { setDraft({ ...EMPTY_VALUES, ...value }); setStep(0); }}>
          {busy ? "Comparing…" : n ? "Change my answers" : "Answer the questions"}
        </button>
      </div>
    );

  const q = VALUES[step];
  const last = step === VALUES.length - 1;
  const finish = () => { setStep(null); onChange(draft); };
  return (
    <form className="card mb-6 p-5 sm:p-6" onSubmit={(e) => { e.preventDefault(); if (last) finish(); else setStep(step + 1); }}>
      <p className="text-xs font-medium text-ink-400">{q.label} · {step + 1} of {VALUES.length}</p>
      <label htmlFor="value-answer" className="mt-1 block font-display text-lg font-semibold">{q.question}</label>
      <p className="mt-1 text-sm text-ink-600">{q.hint}</p>
      <textarea
        key={q.id} id="value-answer" className="input mt-4" rows={3} maxLength={600} autoFocus
        placeholder={`For example: ${q.example}`}
        value={draft[q.id]} onChange={(e) => setDraft((d) => ({ ...d, [q.id]: e.target.value }))}
      />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button className="btn-primary !py-2 text-sm">{last ? "Save and compare" : draft[q.id].trim() ? "Next" : "Skip"}</button>
        {step > 0 && <button type="button" className="btn-ghost !py-2 text-sm" onClick={() => setStep(step - 1)}>Back</button>}
        {!last && <button type="button" className="btn-link ml-auto" onClick={finish}>Save and finish</button>}
      </div>
    </form>
  );
}

const VERDICT: Record<SharedValue["verdict"], { word: string; cls: string }> = {
  aligned: { word: "In line", cls: "bg-mint-50 text-mint-700" },
  partly: { word: "Partly", cls: "bg-ink-50 text-ink" },
  clash: { word: "Differs", cls: "bg-amber-50 text-amber-800" },
  unknown: { word: "Not known", cls: "bg-white text-ink-400" },
};

/** On a match: how the five values compare, with the backer's own words behind each one. */
export function SharedValues({ v, match }: { v: ValuesMatch; match: number }) {
  const known = v.dims.length - v.unknown;
  const moved = match - v.fit;
  return (
    <details className="mt-4 rounded-xl border border-ink-100 p-3 text-sm">
      <summary className="cursor-pointer font-medium text-ink">
        {known === 0 ? "Values: not known yet" : `Values: ${[v.aligned && `${v.aligned} in line`, v.partly && `${v.partly} partly`, v.clash && `${v.clash} differ${v.clash === 1 ? "s" : ""}`, v.unknown && `${v.unknown} not known`].filter(Boolean).join(", ")}`}
      </summary>
      <ul className="mt-3 space-y-3">
        {VALUES.map(({ id, label }) => {
          const d = v.dims.find((x) => x.id === id);
          if (!d) return null;
          return (
            <li key={id}>
              <p className="flex items-center justify-between gap-2"><span className="font-medium text-ink">{label}</span><span className={`chip ${VERDICT[d.verdict].cls}`}>{VERDICT[d.verdict].word}</span></p>
              <p className="mt-0.5 text-xs text-ink-600">{d.note}</p>
              {d.quote && (
                <p className="mt-1 text-xs text-ink-400">
                  Their words: &ldquo;{d.quote}&rdquo;{" "}
                  {d.url && <a className="font-medium text-mint-700 underline-offset-2 hover:underline" href={d.url} target="_blank" rel="noopener noreferrer">See the page</a>}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-ink-400">
        {moved ? `Practical fit is ${v.fit}%. Values moved it ${moved > 0 ? "up" : "down"} by ${Math.abs(moved)}.` : `Values didn't change the ${v.fit}% fit.`}
      </p>
    </details>
  );
}
