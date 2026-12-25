"use client";

import { useState } from "react";
import { SpeakArea } from "@/components/SpeakField";
import { EMPTY_VALUES, VALUES, answeredValues, questionFor } from "@/lib/values";
import type { FounderValues, SharedValue, ValuesMatch } from "@/lib/types";

/** Five questions about the founder's goals and how they work, one at a time. Every one can be skipped. */
export function ValuesCard({ value, business, onChange, busy, note }: { value?: FounderValues; business?: string; onChange: (v: FounderValues) => void; busy: boolean; note: string | null }) {
  const [step, setStep] = useState<number | null>(null);
  const [draft, setDraft] = useState<FounderValues>({ ...EMPTY_VALUES, ...value });
  const n = answeredValues(value);

  if (step === null)
    return (
      <div className="card mb-6 flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center">
        <div>
          <p className="font-display text-lg font-semibold">{n ? "Your goals are used in your matches" : "Find funders who want the same things as you"}</p>
          <p className="mt-1 max-w-xl text-sm text-ink-600" aria-live="polite">
            {busy
              ? "I'm reading your best matches' websites and comparing them with your answers. This can take a few minutes."
              : note ?? (n
                ? `You've answered ${n} of 5 questions. Funders whose websites agree with your answers move up the list below. Open "Your goals and theirs" on a match to see why.`
                : "Answer five questions about your goals and how you like to work. I'll compare your answers with what funders say on their websites, and move the ones that agree with you up the list. You can skip any question.")}
          </p>
        </div>
        <button className={n ? "btn-ghost shrink-0" : "btn-primary shrink-0"} disabled={busy} onClick={() => { setDraft({ ...EMPTY_VALUES, ...value }); setStep(0); }}>
          {busy ? "Comparing…" : n ? "Change my answers" : "Answer 5 questions"}
        </button>
      </div>
    );

  const q = VALUES[step];
  const last = step === VALUES.length - 1;
  const finish = () => { setStep(null); onChange(draft); };
  return (
    <form className="card mb-6 p-5 sm:p-6" onSubmit={(e) => { e.preventDefault(); if (last) finish(); else setStep(step + 1); }}>
      <p className="text-xs font-medium text-ink-400">Question {step + 1} of {VALUES.length}</p>
      <label htmlFor="value-answer" className="mt-1 block font-display text-lg font-semibold">{questionFor(q.question, business)}</label>
      <p className="mt-2 max-w-2xl text-sm text-ink-600"><span className="font-medium text-ink">Why I ask: </span>{q.why}</p>
      <p className="mt-2 max-w-2xl text-sm text-ink-600"><span className="font-medium text-ink">For example: </span>a bakery might say, &ldquo;{q.example}&rdquo;</p>
      <SpeakArea
        key={q.id} id="value-answer" className="input" wrap="mt-4" rows={3} maxLength={600} autoFocus
        placeholder="Type your answer here"
        value={draft[q.id]} onChange={(e) => setDraft((d) => ({ ...d, [q.id]: e.target.value }))}
      />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button className="btn-primary !py-2 text-sm">{last ? "Save my answers" : draft[q.id].trim() ? "Next question" : "Skip this question"}</button>
        {step > 0 && <button type="button" className="btn-ghost !py-2 text-sm" onClick={() => setStep(step - 1)}>Back</button>}
        {!last && <button type="button" className="btn-link ml-auto" onClick={finish}>Save and stop here</button>}
      </div>
    </form>
  );
}

const VERDICT: Record<SharedValue["verdict"], { word: string; cls: string }> = {
  aligned: { word: "You agree", cls: "bg-mint-50 text-mint-700" },
  partly: { word: "You partly agree", cls: "bg-ink-50 text-ink" },
  clash: { word: "You disagree", cls: "bg-amber-50 text-amber-800" },
  unknown: { word: "Not known", cls: "bg-white text-ink-400" },
};

/** On a match: where the founder and funder agree, with the funder's own words behind each one. */
export function SharedValues({ v, match }: { v: ValuesMatch; match: number }) {
  const known = v.dims.length - v.unknown;
  const moved = match - v.fit;
  return (
    <details className="mt-4 rounded-xl border border-ink-100 p-3 text-sm">
      <summary className="cursor-pointer font-medium text-ink">
        Your goals and theirs: {known === 0 ? "not known yet" : [v.aligned && `agree on ${v.aligned}`, v.partly && `partly agree on ${v.partly}`, v.clash && `disagree on ${v.clash}`, v.unknown && `${v.unknown} not known`].filter(Boolean).join(", ")}
      </summary>
      <ul className="mt-3 space-y-3">
        {VALUES.map(({ id, label }) => {
          const d = v.dims.find((x) => x.id === id);
          if (!d) return null;
          return (
            <li key={id}>
              <p className="flex items-start justify-between gap-2"><span className="font-medium text-ink">{label}</span><span className={`chip shrink-0 ${VERDICT[d.verdict].cls}`}>{VERDICT[d.verdict].word}</span></p>
              <p className="mt-0.5 text-xs text-ink-600">{d.note}</p>
              {d.quote && (
                <p className="mt-1 text-xs text-ink-400">
                  From their website: &ldquo;{d.quote}&rdquo;{" "}
                  {d.url && <a className="font-medium text-mint-700 underline-offset-2 hover:underline" href={d.url} target="_blank" rel="noopener noreferrer">See the page</a>}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-ink-400">
        {moved ? `This match scored ${v.fit}% on your business, stage and location. Comparing your goals moved it ${moved > 0 ? "up" : "down"} to ${match}%.` : `This match scored ${v.fit}% on your business, stage and location. Comparing your goals didn't change it.`}
      </p>
    </details>
  );
}
