"use client";

import { useState } from "react";
import { day, LoadFailed, pounds, Tile, useAdminData } from "@/components/admin";
import { usePartner } from "@/components/partner";
import { Loading, PageHeader } from "@/components/ui";
import type { Costs } from "@/lib/admin";
import type { ClaudeWork, Spending } from "@/lib/claude-usage";

const WORK: Record<ClaudeWork, string> = {
  reading: "Reading funding pages", matching: "Matching founders to funding", research: "Researching one funder in depth", writing: "Writing plans, decks and answers", talk: "Answering spoken requests", tidy: "Correcting founders' grammar and wording", replies: "Sorting replies", tests: "Our own test runs",
};
const SEARCH: Record<string, string> = { exa: "Exa", tavily: "Tavily", serper: "Serper", serpapi: "SerpApi" };

const MODES: { id: Spending; title: string; what: string }[] = [
  { id: "on", title: "Everything on", what: "I search for new funding every day and help founders as normal." },
  { id: "background_off", title: "Pause my own searching", what: "I stop hunting for new funding. Founders can still search and write, and Muse's finds still get checked." },
  { id: "all_off", title: "Stop everything that costs money", what: "No Claude and no searches for anyone. Founders still see what's already saved, but nothing new is written." },
];

export default function CostsPage() {
  const { say } = usePartner();
  const { data: c, failed, load } = useAdminData<Costs>("/api/admin/spending");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (failed && !c) return <LoadFailed retry={() => void load()} />;
  if (!c) return <Loading lines={["Adding it up…"]} />;
  const p = (usd: number) => pounds(usd, c.gbpPerUsd);

  async function choose(mode: Spending) {
    setBusy(true);
    setError(false);
    const r = await fetch("/api/admin/spending", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode }) }).catch(() => null);
    if (r?.ok) { await load(); say(mode === "on" ? "Back to work." : mode === "all_off" ? "Stopped. Nothing is being spent." : "Paused. I've stopped searching."); }
    else setError(true);
    setBusy(false);
  }

  return (
    <div>
      <PageHeader eyebrow="Costs" title="What FundPatnr costs you to run">
        Worked out from what Claude reports for each job, so your real bill may differ by a little.
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-3">
        <Tile label="Today" value={p(c.today)} />
        <Tile label="Last 7 days" value={p(c.week)} />
        <Tile label="This month" value={p(c.month)} note={c.since ? `Counting since ${day(c.since)}` : "Counting starts with my next job"} />
      </div>

      <section className="card mt-4 p-5 sm:p-6">
        <h2 className="font-display text-lg font-semibold">Claude, day by day</h2>
        {c.since ? <Days c={c} p={p} /> : <p className="mt-2 text-sm text-ink-600">No costs recorded yet. Earlier use wasn&apos;t measured, so I can&apos;t show it.</p>}
      </section>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <section className="card p-5 sm:p-6">
          <h2 className="font-display text-lg font-semibold">Where it went this month</h2>
          {c.work.length === 0 ? <p className="mt-2 text-sm text-ink-600">Nothing yet.</p> : (
            <ul className="mt-3 divide-y divide-ink-100 text-sm">
              {c.work.map((w) => (
                <li key={w.work} className="flex items-baseline justify-between gap-4 py-2.5">
                  <span>{WORK[w.work] ?? w.work} <span className="text-ink-400">{w.calls.toLocaleString("en-GB")} time{w.calls === 1 ? "" : "s"}</span></span>
                  <span className="font-medium tabular-nums">{p(w.usd)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card p-5 sm:p-6">
          <h2 className="font-display text-lg font-semibold">Web searches today</h2>
          <p className="mt-1 text-sm text-ink-600">On free plans. I stop at these limits, so they don&apos;t cost you anything.</p>
          <ul className="mt-2 divide-y divide-ink-100 text-sm">
            {c.searches.map((s) => (
              <li key={s.name} className="flex items-baseline justify-between gap-4 py-2.5">
                <span>{SEARCH[s.name] ?? s.name}</span>
                <span className="tabular-nums">{s.used} of {s.cap}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <fieldset className="mt-10" disabled={busy}>
        <legend className="font-display text-xl font-semibold">Stop button</legend>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {MODES.map((m) => {
            const on = c.mode === m.id;
            return (
              <label key={m.id} className={`card cursor-pointer p-5 transition-colors focus-within:ring-2 focus-within:ring-mint ${on ? "!border-ink" : "hover:border-ink-300"}`}>
                <span className="flex items-center gap-2.5">
                  <input type="radio" name="mode" className="h-4 w-4 accent-ink" checked={on} onChange={() => void choose(m.id)} />
                  <span className="font-semibold">{m.title}</span>
                </span>
                <span className="mt-2 block text-sm leading-relaxed text-ink-600">{m.what}</span>
              </label>
            );
          })}
        </div>
        {error && <p className="mt-3 text-sm text-red-700" role="alert">That didn&apos;t save, so nothing has changed. Try again.</p>}
      </fieldset>
    </div>
  );
}

/** Daily cost bars. One series, so no legend; each bar says its day and cost on hover or focus. */
function Days({ c, p }: { c: Costs; p: (usd: number) => string }) {
  const [at, setAt] = useState<number | null>(null);
  const max = Math.max(...c.days.map((d) => d.usd));
  const shown = at === null ? null : c.days[at];
  return (
    <div>
      <p className="mt-1 h-5 text-sm text-ink-600" aria-live="polite">{shown ? `${day(shown.day)}: ${p(shown.usd)}` : max ? `Highest day: ${p(max)}` : "Nothing spent in the last 14 days."}</p>
      <ul className="mt-4 flex h-36 items-stretch gap-0.5 border-b border-ink-200" onMouseLeave={() => setAt(null)}>
        {c.days.map((d, i) => (
          <li key={d.day} className="flex-1">
            <button type="button" aria-label={`${day(d.day)}: ${p(d.usd)}`} onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} className="flex h-full w-full items-end justify-center rounded-t focus:outline-none focus-visible:bg-ink-50">
              <span className={`w-full max-w-[24px] rounded-t ${at === null || at === i ? "bg-mint-600" : "bg-mint-600/40"}`} style={{ height: max ? `${Math.max(d.usd ? 2 : 0, (d.usd / max) * 100)}%` : 0 }} />
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-1.5 flex justify-between text-xs text-ink-400"><span>{day(c.days[0].day)}</span><span>Today</span></div>
    </div>
  );
}
