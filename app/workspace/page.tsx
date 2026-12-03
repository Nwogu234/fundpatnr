"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/ui";
import { BUCKETS, buildBriefing, formatGBP, STATUS_LABEL, STAGE_SHORT } from "@/lib/briefing";
import { useWorkspace } from "@/lib/store";
import type { ChecklistItem, CompanyStatus, Intake, Stage } from "@/lib/types";

const STAGES: { id: Stage; label: string; hint: string }[] = [
  { id: "idea", label: "Idea", hint: "Still on paper or in conversations" },
  { id: "prototype", label: "Prototype", hint: "Something people can try, even if rough" },
  { id: "live", label: "Live with users", hint: "Real people use it regularly" },
  { id: "revenue", label: "Making money", hint: "Customers are paying" },
];

const STATUSES: { id: CompanyStatus; label: string; hint: string }[] = [
  { id: "uk_ltd", label: "UK Ltd registered", hint: "Registered at Companies House" },
  { id: "sole_trader", label: "Sole trader", hint: "Trading under your own name" },
  { id: "pre_inc", label: "Pre-incorporation", hint: "No company set up yet" },
  { id: "global", label: "Registered outside the UK", hint: "e.g. US Delaware C-Corp, EU company" },
];

const ASKS = [25000, 50000, 75000, 100000, 150000, 250000];

export default function GroundYourFeetPage() {
  const { ws, update, ready } = useWorkspace();
  const [editing, setEditing] = useState(false);
  const showIntake = ready && (editing || !ws.briefing);

  if (!ready) return <div className="h-96 animate-pulse rounded-2xl bg-ink-50" />;
  return showIntake ? (
    <IntakeWizard
      initial={ws.intake}
      onDone={(intake) => {
        update((w) => ({ ...w, intake, briefing: buildBriefing(intake), checklistOverrides: {}, slides: null, grantAnswers: null }));
        setEditing(false);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }}
      onCancel={ws.briefing ? () => setEditing(false) : undefined}
    />
  ) : (
    <BriefingView onEdit={() => setEditing(true)} />
  );
}

function IntakeWizard({ initial, onDone, onCancel }: { initial: Intake; onDone: (i: Intake) => void; onCancel?: () => void }) {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<Intake>(initial);
  const set = <K extends keyof Intake>(k: K, v: Intake[K]) => setForm((f) => ({ ...f, [k]: v }));

  const canNext = [
    form.building.trim().length >= 15,
    !!form.stage,
    form.spend.trim().length >= 5,
    !!form.status,
  ][step];

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader eyebrow="Step 1 · Ground Your Feet" title="Four plain questions. No jargon.">
        Answer like you're explaining it to a friend. FundPatnr will tell you which kind of funding fits right now, why, and what to put in place before you pitch anyone.
      </PageHeader>

      <div className="mb-6 flex gap-1.5" aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-mint" : "bg-ink-100"}`} />
        ))}
      </div>

      <div className="card p-6 sm:p-8">
        <p className="label">Question {step + 1} of 4</p>

        {step === 0 && (
          <div className="mt-3 space-y-5">
            <label className="block">
              <span className="font-serif text-xl font-semibold">What are you building, in one normal sentence, and who pays or uses it?</span>
              <textarea
                className="input mt-3 min-h-[110px]"
                placeholder="e.g. A booking app for independent physios, paid for by the clinics, that cuts no-shows with smart reminders."
                value={form.building}
                onChange={(e) => set("building", e.target.value)}
                autoFocus
              />
              <span className="mt-1.5 block text-xs text-ink-400">Tip: if your mum wouldn't understand it, simplify it.</span>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="text-sm font-medium text-ink-600">Your name <span className="text-ink-400">(for templates)</span></span>
                <input className="input mt-1.5" value={form.founderName} onChange={(e) => set("founderName", e.target.value)} placeholder="Alex Morgan" />
              </label>
              <label className="block">
                <span className="text-sm font-medium text-ink-600">Company or project name</span>
                <input className="input mt-1.5" value={form.companyName} onChange={(e) => set("companyName", e.target.value)} placeholder="Physiobook" />
              </label>
            </div>
          </div>
        )}

        {step === 1 && (
          <fieldset className="mt-3">
            <legend className="font-serif text-xl font-semibold">Where is it today?</legend>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {STAGES.map((s) => (
                <OptionCard key={s.id} active={form.stage === s.id} onClick={() => set("stage", s.id)} label={s.label} hint={s.hint} />
              ))}
            </div>
          </fieldset>
        )}

        {step === 2 && (
          <div className="mt-3 space-y-5">
            <label className="block">
              <span className="font-serif text-xl font-semibold">If someone backed you with £25k–£100k tomorrow, what would you spend it on first?</span>
              <textarea
                className="input mt-3 min-h-[100px]"
                placeholder="e.g. Hire a part-time developer for 6 months and run a paid pilot with 10 clinics."
                value={form.spend}
                onChange={(e) => set("spend", e.target.value)}
                autoFocus
              />
            </label>
            <div>
              <span className="text-sm font-medium text-ink-600">Roughly how much would you like to raise?</span>
              <div className="mt-2 flex flex-wrap gap-2">
                {ASKS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => set("ask", a)}
                    className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${form.ask === a ? "border-ink bg-ink text-white" : "border-ink-100 bg-white text-ink-600 hover:border-ink-200"}`}
                  >
                    {formatGBP(a)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="mt-3 space-y-5">
            <fieldset>
              <legend className="font-serif text-xl font-semibold">What's your company status?</legend>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {STATUSES.map((s) => (
                  <OptionCard key={s.id} active={form.status === s.id} onClick={() => set("status", s.id)} label={s.label} hint={s.hint} />
                ))}
              </div>
            </fieldset>
            <label className="block">
              <span className="text-sm font-medium text-ink-600">Where are you based?</span>
              <input className="input mt-1.5" value={form.location} onChange={(e) => set("location", e.target.value)} placeholder="Manchester, UK" />
            </label>
          </div>
        )}

        <div className="mt-8 flex items-center justify-between gap-3">
          <div className="flex gap-2">
            {step > 0 && (
              <button className="btn-ghost" onClick={() => setStep(step - 1)}>Back</button>
            )}
            {onCancel && step === 0 && (
              <button className="btn-ghost" onClick={onCancel}>Cancel</button>
            )}
          </div>
          {step < 3 ? (
            <button className="btn-primary" disabled={!canNext} onClick={() => setStep(step + 1)}>Next</button>
          ) : (
            <button className="btn-accent" disabled={!canNext} onClick={() => onDone(form)}>Get my briefing</button>
          )}
        </div>
      </div>
      <p className="mt-4 text-center text-xs text-ink-400">Free forever. Your answers stay in your workspace.</p>
    </div>
  );
}

function OptionCard({ active, onClick, label, hint }: { active: boolean; onClick: () => void; label: string; hint: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-xl border p-4 text-left transition ${active ? "border-mint bg-mint-50 ring-2 ring-mint/20" : "border-ink-100 bg-white hover:border-ink-200"}`}
    >
      <span className="block font-semibold text-ink">{label}</span>
      <span className="mt-0.5 block text-sm text-ink-400">{hint}</span>
    </button>
  );
}

function BriefingView({ onEdit }: { onEdit: () => void }) {
  const { ws, update } = useWorkspace();
  const b = ws.briefing!;
  const i = ws.intake;
  const primary = BUCKETS[b.primary];
  const secondary = BUCKETS[b.secondary];

  const checklist: ChecklistItem[] = useMemo(
    () => b.checklist.map((c) => ({ ...c, have: ws.checklistOverrides[c.id] ?? c.have })),
    [b.checklist, ws.checklistOverrides],
  );
  const have = checklist.filter((c) => c.have);
  const missing = checklist.filter((c) => !c.have);
  const readiness = Math.round((have.length / checklist.length) * 100);
  const toggle = (id: string, val: boolean) => update((w) => ({ ...w, checklistOverrides: { ...w.checklistOverrides, [id]: val } }));

  return (
    <div>
      <PageHeader
        eyebrow="Your Ground Your Feet briefing"
        title={i.companyName ? `${i.companyName}: here's where you stand.` : "Here's where you stand."}
        actions={
          <>
            <button className="btn-ghost" onClick={onEdit}>Edit answers</button>
            <Link href="/workspace/scout" className="btn-accent">Scout my 2–5 backers →</Link>
          </>
        }
      >
        <span className="text-ink-400">
          {STAGE_SHORT[i.stage] ?? ""} · {STATUS_LABEL[i.status] ?? ""} · {i.location || "Location not set"} · Looking for {formatGBP(i.ask)}
        </span>
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card overflow-hidden lg:col-span-2">
          <div className="bg-ink px-6 py-6 text-white sm:px-8">
            <p className="label text-mint">Best fit right now</p>
            <h2 className="mt-2 font-serif text-2xl font-semibold sm:text-3xl">{primary.name}</h2>
            <p className="mt-1 text-ink-200">{primary.plainName}</p>
          </div>
          <div className="space-y-5 px-6 py-6 sm:px-8">
            <p className="text-[15px] leading-relaxed text-ink-600">{primary.summary}</p>
            <div>
              <h3 className="label">Why this fits you</h3>
              <ul className="mt-3 space-y-3">
                {b.why.map((w, k) => (
                  <li key={k} className="flex gap-3 text-[15px] leading-relaxed">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-mint" />
                    {w}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              <strong>Not yet:</strong> {b.notYet}
            </div>
          </div>
        </section>

        <aside className="space-y-6">
          <div className="card p-6">
            <p className="label">Strong second option</p>
            <h3 className="mt-2 font-serif text-lg font-semibold">{secondary.name}</h3>
            <p className="mt-1 text-sm text-ink-600">{secondary.summary}</p>
          </div>
          <div className="card p-6">
            <p className="label">Pitch readiness</p>
            <div className="mt-3 flex items-end gap-2">
              <span className="font-serif text-4xl font-semibold">{readiness}%</span>
              <span className="pb-1.5 text-sm text-ink-400">{have.length} of {checklist.length} in place</span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink-100">
              <div className="h-full rounded-full bg-mint transition-all" style={{ width: `${readiness}%` }} />
            </div>
          </div>
          <div className="card p-6">
            <p className="label">Your next steps</p>
            <ol className="mt-3 space-y-2.5 text-sm">
              {b.nextSteps.map((s, k) => (
                <li key={k} className="flex gap-3">
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-ink text-[11px] font-bold text-white">{k + 1}</span>
                  <span className="text-ink-600">{s}</span>
                </li>
              ))}
            </ol>
          </div>
        </aside>
      </div>

      <section className="mt-10">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-serif text-2xl font-semibold">What you have vs. what you're missing</h2>
            <p className="mt-1 text-sm text-ink-400">Put these in place before you pitch. Tap an item to move it once it's done (or if we guessed wrong).</p>
          </div>
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          <ChecklistColumn title="What you have" tone="have" items={have} onToggle={(id) => toggle(id, false)} />
          <ChecklistColumn title="What you're missing" tone="missing" items={missing} onToggle={(id) => toggle(id, true)} />
        </div>
      </section>
    </div>
  );
}

function ChecklistColumn({ title, tone, items, onToggle }: { title: string; tone: "have" | "missing"; items: ChecklistItem[]; onToggle: (id: string) => void }) {
  const isHave = tone === "have";
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <h3 className={`font-semibold ${isHave ? "text-mint-700" : "text-ink"}`}>{title}</h3>
        <span className={`chip ${isHave ? "bg-mint-50 text-mint-700" : "bg-rose-50 text-rose-700"}`}>{items.length}</span>
      </div>
      <ul className="mt-4 space-y-2">
        {items.length === 0 && <li className="rounded-lg border border-dashed border-ink-100 px-4 py-6 text-center text-sm text-ink-400">{isHave ? "Nothing yet. That's normal at the start." : "Nothing missing. You're ready to pitch."}</li>}
        {items.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => onToggle(c.id)}
              className="group flex w-full gap-3 rounded-xl border border-ink-100 px-4 py-3 text-left transition hover:border-ink-200 hover:bg-ink-50/50"
              title={isHave ? "Move to missing" : "Mark as done"}
            >
              <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border text-xs font-bold ${isHave ? "border-mint bg-mint text-white" : "border-ink-200 text-transparent group-hover:text-ink-200"}`}>✓</span>
              <span>
                <span className="block text-[15px] font-medium text-ink">{c.label}</span>
                <span className="block text-sm text-ink-400">{c.why}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
