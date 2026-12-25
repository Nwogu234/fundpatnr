"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Thinking, usePartner } from "@/components/partner";
import { ChanceChip, StoryFields, useResearchList } from "@/components/research";
import { SpeakArea } from "@/components/SpeakField";
import { EmptyState, Loading, PageHeader } from "@/components/ui";
import { isApplication } from "@/lib/reach";
import { applicationKey, bestToResearch, EMPTY_FACTS, factsVersion, hasStory, MAX_REWORKS, RESEARCH_LIMITS, researchHref, type Finding, type FindingTopic, type FunderPlan, type Research, type ResearchStatus } from "@/lib/research";
import { useWorkspace } from "@/lib/store";
import { useWriteTo } from "@/lib/write-to";

const TOPIC: { id: FindingTopic; label: string }[] = [
  { id: "winner", label: "Who they've funded" },
  { id: "scoring", label: "How they decide" },
  { id: "values", label: "What they care about" },
  { id: "money", label: "The money" },
  { id: "avoid", label: "What gets turned down" },
  { id: "history", label: "Their history" },
  { id: "timing", label: "Timing" },
  { id: "person", label: "The people" },
  { id: "meet", label: "Ways to reach them" },
];

const RUNNING: Record<Exclude<ResearchStatus, "ready" | "failed">, { step: number; lines: string[] }> = {
  searching: { step: 1, lines: ["Finding their own pages first…", "Looking for who they've funded…", "Reading what past winners say…", "Checking how to meet them…"] },
  reading: { step: 2, lines: ["Reading every page properly…", "Checking who they usually pick…", "Copying their exact words…", "Throwing out anything I can't prove…"] },
  planning: { step: 3, lines: ["Comparing who they fund with your business…", "Finding what you have in common…", "Working out what to say first…", "Listing the questions they may ask you…"] },
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function ResearchPage() {
  const { ws, ready } = useWorkspace();
  const [key, setKey] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const read = () => setKey(new URLSearchParams(window.location.search).get("for"));
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  if (!ready || key === undefined) return <Loading />;
  if (!ws.briefing)
    return (
      <EmptyState
        title="Set up your profile first"
        body="I can only tell you how to win over a funder once I know what you're building."
        action={<Link href="/workspace" className="btn-primary">Set up your profile</Link>}
      />
    );
  const open = (k: string | null) => {
    window.history.pushState(null, "", k ? researchHref(k) : "/workspace/scout/research");
    setKey(k);
    window.scrollTo(0, 0);
  };
  return key ? <Detail key={key} id={key} onBack={() => open(null)} /> : <Shortlist onOpen={open} />;
}

/* ---------- The few worth going deep on ---------- */

function Shortlist({ onOpen }: { onOpen: (key: string) => void }) {
  const { ws, isPro, config, openUpgrade } = useWorkspace();
  const { list, left, cap, loaded } = useResearchList();
  // Free founders only see the names of their unlocked matches, so only those are listed.
  const best = bestToResearch(isPro ? ws.targets : ws.targets.slice(0, 3));
  const rows = [
    ...best.map((t) => ({ key: t.id, name: t.name, sub: `${isApplication(t) ? "Grant or programme" : "Investor"} · ${t.match ?? 0}% match` })),
    ...list.filter((r) => !best.some((t) => t.id === r.key)).map((r) => ({ key: r.key, name: r.name, sub: r.form ? "Grant or programme" : "Investor" })),
  ];
  return (
    <div>
      <Link href="/workspace/scout" className="btn-link mb-4 text-ink-600">← Funding matches</Link>
      <PageHeader eyebrow="Research" title="Research a funder before you apply">
        These are your best funding matches, with grants first. Pick one and I&apos;ll read about that funder online, then tell you who they&apos;ve funded, how they choose, how to contact them, and what to put in your application or pitch deck.
        <span className="mt-2 block text-sm text-ink-400">
          {isPro ? (loaded ? `You have ${left} of ${cap} funder researches left this month.` : "") : `Part of Pro: up to ${RESEARCH_LIMITS.pro} funders a month.`}
        </span>
      </PageHeader>
      {rows.length === 0 ? (
        <EmptyState
          title="No strong matches to research yet"
          body="I only suggest researching funders that are at least a 50% match for your business, and I haven't found one yet. Search for more matches, or start an application for a grant you already know about and research it from there."
          action={<Link href="/workspace/scout" className="btn-primary">Back to Funding matches</Link>}
        />
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => {
            const done = list.find((x) => x.key === r.key);
            const running = done && done.status !== "ready" && done.status !== "failed";
            return (
              <li key={r.key} className="card flex flex-wrap items-center gap-4 p-4 sm:p-5">
                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg font-semibold">{r.name}</p>
                  <p className="text-sm text-ink-400">{r.sub}</p>
                </div>
                {done?.chance && <ChanceChip chance={done.chance} />}
                <button
                  className={`${done ? "btn-ghost" : "btn-primary"} shrink-0 !py-2 text-[13px]`}
                  onClick={() => (isPro || !config.accounts ? onOpen(r.key) : openUpgrade(`With Pro, I can research ${r.name} for you, and up to ${RESEARCH_LIMITS.pro} funders a month.`))}
                >
                  {done?.status === "ready" ? "Open" : running ? "Carry on" : "Research this funder"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ---------- One funder ---------- */

function Detail({ id, onBack }: { id: string; onBack: () => void }) {
  const { ws, isPro, config, openUpgrade } = useWorkspace();
  const { celebrate } = usePartner();
  const [r, setR] = useState<Research | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const alive = useRef(true);
  const looping = useRef(false);
  const wsRef = useRef(ws);
  wsRef.current = ws;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const app = (ws.applications ?? []).find((a) => applicationKey(a) === id);
  const target = ws.targets.find((t) => t.id === id);
  const name = r?.name ?? target?.name ?? app?.programme ?? "this funder";

  const get = useCallback(async () => {
    const d = await fetch(`/api/research?key=${encodeURIComponent(id)}`, { cache: "no-store" }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    return (d?.research ?? null) as Research | null;
  }, [id]);

  const post = useCallback(async (body: object) => {
    try {
      const res = await fetch("/api/research", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: id, ...body }) });
      const d = (await res.json().catch(() => ({}))) as { research?: Research; error?: string; upgrade?: boolean };
      if (d.upgrade) openUpgrade(d.error);
      return { ok: res.ok, status: res.status, ...d };
    } catch {
      return { ok: false, status: 0, error: undefined, research: undefined };
    }
  }, [id, openUpgrade]);

  /** Runs the remaining steps while the founder is on the page. Each one is saved, so leaving loses nothing. */
  const run = useCallback(async (first: Research) => {
    if (looping.current) return;
    looping.current = true;
    let cur = first;
    let idle = 0;
    try {
      while (alive.current && cur.status !== "ready" && cur.status !== "failed") {
        const w = wsRef.current;
        const p = w.profile;
        const res = await post({
          action: "step", intake: w.intake, facts: w.pitchFacts, values: w.founderValues,
          profile: p ? { website: p.website, oneLiner: p.oneLiner, customer: p.customer, problem: p.problem, description: p.description, traction: p.traction, team: p.team, sector: p.sector, company: p.company } : undefined,
        });
        if (res.status >= 400 && res.status < 500) { setError(res.error ?? "That didn't work. Try again in a moment."); return; }
        const next = res.research ?? (await get());
        // Another tab may be doing this step, or the connection dropped while the server carried on.
        if (!next || next.status === cur.status) {
          if (++idle > 24) { setError("This is taking longer than it should. Everything so far is saved: come back in a few minutes and I'll carry on."); return; }
          await wait(6000);
          const again = await get();
          if (again) { cur = again; if (alive.current) setR(again); }
          continue;
        }
        idle = 0;
        cur = next;
        if (alive.current) setR(next);
      }
      if (alive.current && cur.status === "ready" && !cur.error) celebrate(<>I&apos;ve finished researching {cur.name}. Your plan is ready to read.</>);
    } finally {
      looping.current = false;
    }
  }, [post, get, celebrate]);

  useEffect(() => {
    if (!config.accounts) { setR(null); return; }
    void get().then((x) => {
      if (!alive.current) return;
      setR(x);
      if (x && x.status !== "ready" && x.status !== "failed") void run(x);
    });
  }, [config.accounts, get, run]);

  async function begin(action: "start" | "rework") {
    if (!config.accounts) { setError("Research needs an account, so I can save what I find for you."); return; }
    if (!isPro) { openUpgrade(`With Pro, I can research ${name} for you, and up to ${RESEARCH_LIMITS.pro} funders a month.`); return; }
    setError(null);
    setStarting(true);
    const res = await post(action === "start" ? { action, name: app?.programme, by: app?.funder, url: app?.url, about: app?.about } : { action });
    if (!alive.current) return;
    setStarting(false);
    if (!res.ok || !res.research) { setError(res.error ?? "That didn't start. Try again in a moment."); return; }
    setR(res.research);
    void run(res.research);
  }

  if (r === undefined) return <Loading lines={["Finding my notes…"]} />;
  const running = r && r.status !== "ready" && r.status !== "failed" ? RUNNING[r.status] : null;

  return (
    <div>
      <button className="btn-link mb-4 text-ink-600" onClick={onBack}>← All research</button>
      <PageHeader eyebrow="Research" title={name}>
        {r?.status === "ready" && r.dossier ? r.dossier.summary : "I'll read this funder's website and what others have written about them, then write you a plan for applying to them. It takes a few minutes."}
      </PageHeader>
      {(error || (r?.error && !running)) && <p className="mb-6 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{error ?? r?.error}</p>}

      {running ? (
        <div className="card">
          <Thinking key={r!.status} lines={running.lines} interval={9000} compact />
          <p className="-mt-4 pb-8 text-center text-sm text-ink-400">
            Step {running.step} of 3{r!.pagesRead > 0 && `. ${r!.pagesRead} pages read`}. A few minutes in all. You can leave: it&apos;s saved, and carries on when you come back.
          </p>
        </div>
      ) : r?.status === "ready" && r.plan && r.dossier ? (
        <Ready r={r} plan={r.plan} onRework={() => begin("rework")} busy={starting} appId={app?.id} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <div className="card p-5 sm:p-6">
            <h2 className="font-display text-xl font-semibold">1. Tell me about you and your customers</h2>
            <p className="mb-5 mt-1 text-sm text-ink-600">
              {hasStory(ws.pitchFacts) ? "These are the answers you've already given me. Add to them if you like, then press Research this funder." : "I use your answers in your messages, applications and pitch deck, so funders hear your real reasons. All three are optional, and you only answer them once."}
            </p>
            <StoryFields />
          </div>
          <div className="card h-fit p-5 sm:p-6 lg:sticky lg:top-32">
            <h2 className="font-display text-xl font-semibold">2. I&apos;ll research the funder</h2>
            <ul className="mt-3 space-y-2 text-sm text-ink-600">
              {["Who they've funded before", "How they choose, and why they turn people down", "Which parts of your story matter to them", "How to contact or meet them, step by step", "What to put in your application or pitch deck, and in what order", "Hard questions they may ask you"].map((x) => (
                <li key={x} className="flex gap-2"><span className="text-mint">→</span>{x}</li>
              ))}
            </ul>
            <button className="btn-mint mt-5 w-full" onClick={() => begin("start")} disabled={starting}>{starting ? "Starting…" : r?.status === "failed" ? "Try again" : "Research this funder"}</button>
            <p className="mt-3 text-xs text-ink-400">Every fact links to the page it came from. If I can&apos;t prove it, I leave it out.</p>
          </div>
        </div>
      )}
    </div>
  );
}

const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "source"; } };

function Refs({ ids, all }: { ids: string[]; all: Finding[] }) {
  const found = ids.map((i) => all.find((f) => f.id === i)).filter((f): f is Finding => !!f);
  const seen = found.filter((f, k) => found.findIndex((x) => x.url === f.url) === k).slice(0, 3);
  if (!seen.length) return null;
  return (
    <span className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">
      {seen.map((f) => <a key={f.id} href={f.url} target="_blank" rel="noopener noreferrer" title={`“${f.quote}”`} className="text-mint-700 underline-offset-2 hover:underline">{hostOf(f.url)} ↗</a>)}
    </span>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="mt-12">
      <h2 className="font-display text-2xl font-semibold tracking-tight">{title}</h2>
      {hint && <p className="mt-1 max-w-2xl text-sm text-ink-400">{hint}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Ready({ r, plan, onRework, busy, appId }: { r: Research; plan: FunderPlan; onRework: () => void; busy: boolean; appId?: string }) {
  const { ws, config } = useWorkspace();
  const writeTo = useWriteTo();
  const d = r.dossier!;
  const target = ws.targets.find((t) => t.id === r.key);
  const written = ws.outreach.some((o) => o.targetId === r.key);
  const newer = factsVersion(ws.pitchFacts) !== plan.factsVersion && r.reworks < MAX_REWORKS;
  const deck = <Link href={`/workspace/pitch?for=${encodeURIComponent(r.key)}`} className={r.form ? "btn-ghost" : "btn-primary"}>Arrange my pitch deck for this funder</Link>;

  return (
    <div>
      <div className="card p-5 sm:p-7">
        <ChanceChip chance={plan.chance} />
        <p className="mt-3 max-w-3xl font-display text-xl font-medium leading-snug tracking-tight sm:text-2xl">{plan.verdict}</p>
        {plan.blockers.length > 0 && (
          <div className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">Fix these before you apply</p>
            <ul className="mt-2 space-y-2">{plan.blockers.map((b) => <li key={b.text}><span className="font-medium">{b.text}</span> {b.fix}</li>)}</ul>
          </div>
        )}
        <div className="mt-6 flex flex-wrap gap-2">
          {r.form ? (
            <Link href={appId ? `/workspace/apply?id=${appId}` : `/workspace/apply?target=${encodeURIComponent(r.key)}`} className="btn-primary">Write my application using this research</Link>
          ) : written ? (
            <Link href="/workspace/outreach" className="btn-ghost">Open my message</Link>
          ) : target ? (
            <button className="btn-ghost" onClick={(e) => writeTo(target, e.currentTarget)}>Write a message using this research</button>
          ) : null}
          {(!r.form || plan.pitch.format === "deck") && deck}
        </div>
      </div>

      {newer && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-mint-50 px-4 py-3 text-sm text-mint-700">
          <span>You&apos;ve added to your story since I wrote this plan. Shall I update the plan with it?</span>
          <button className="btn-mint !py-2 text-[13px]" disabled={busy || !config.ai} onClick={onRework}>{busy ? "Starting…" : "Update the plan"}</button>
        </div>
      )}

      <Section title="What you have in common with this funder" hint="Something you told me, next to something this funder cares about, and a sentence you can use that joins the two.">
        {plan.meets.length ? (
          <ul className="space-y-4">
            {plan.meets.map((m) => (
              <li key={m.yours} className="card overflow-hidden">
                <div className="grid sm:grid-cols-2">
                  <div className="p-5">
                    <p className="text-xs font-medium text-ink-400">You said</p>
                    <p className="mt-1.5 text-[15px] leading-relaxed text-ink">&ldquo;{m.yours}&rdquo;</p>
                  </div>
                  <div className="border-t border-ink-100 p-5 sm:border-l sm:border-t-0">
                    <p className="text-xs font-medium text-ink-400">This funder cares about</p>
                    <p className="mt-1.5 text-[15px] leading-relaxed text-ink-600">{m.theirs}</p>
                    <Refs ids={m.refs} all={d.findings} />
                  </div>
                </div>
                <div className="bg-ink px-5 py-4 text-white">
                  <p className="text-xs font-medium text-mint">A sentence you can use</p>
                  <p className="mt-1.5 text-[15px] leading-relaxed">{m.line}</p>
                  <p className="mt-2 text-xs text-ink-200">Check every word is true for you, and change anything that isn&apos;t.</p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="card p-5 text-sm text-ink-600">I couldn&apos;t find anything you and this funder clearly have in common yet. Answer the questions below and I&apos;ll look again.</p>
        )}
        {(plan.storyGaps.length > 0 || !hasStory(ws.pitchFacts)) && <StoryGaps gaps={plan.storyGaps} />}
      </Section>

      {plan.steps.length > 0 && (
        <Section title="Your steps, from today to applying" hint="Do them in this order, one at a time.">
          <ol className="space-y-5">
            {plan.steps.map((s, i) => (
              <li key={s.do} className="flex gap-4">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink-50 text-sm font-semibold text-ink-600">{i + 1}</span>
                <div className="min-w-0">
                  <p className="font-medium leading-8">{s.do}</p>
                  <p className="max-w-2xl text-sm leading-relaxed text-ink-600">{s.detail}</p>
                  <Refs ids={s.refs} all={d.findings} />
                </div>
              </li>
            ))}
          </ol>
        </Section>
      )}

      {plan.meeting.length > 0 && (
        <Section title="Where you can meet or contact them">
          <ul className="grid gap-4 sm:grid-cols-2">
            {plan.meeting.map((m) => (
              <li key={m.where} className="card p-5">
                <p className="font-medium">{m.where}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-600">{m.how}</p>
                <Refs ids={m.refs} all={d.findings} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title={plan.pitch.format === "deck" ? "What to put in your pitch deck, in order" : "What to put in your application, in order"} hint={plan.pitch.lead}>
        <ol className="card divide-y divide-ink-100">
          {plan.pitch.order.map((o, i) => (
            <li key={`${o.part}-${i}`} className="grid gap-1 p-4 sm:grid-cols-[180px_1fr] sm:gap-5 sm:p-5">
              <p className="font-display font-semibold"><span className="mr-2 tabular-nums text-ink-300">{i + 1}</span>{o.part}</p>
              <div>
                <p className="text-[15px] leading-relaxed text-ink">{o.say}</p>
                <p className="mt-1 text-sm text-ink-400">{o.why}</p>
              </div>
            </li>
          ))}
        </ol>
        {plan.pitch.leaveOut.length > 0 && (
          <div className="mt-4 text-sm text-ink-600">
            <p className="font-medium text-ink">Leave out or play down</p>
            <ul className="mt-1.5 space-y-1">{plan.pitch.leaveOut.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        )}
      </Section>

      {plan.questions.length > 0 && (
        <Section title="Hard questions this funder may ask you" hint="Tap a question to see how to prepare for it.">
          <div className="space-y-3">
            {plan.questions.map((x) => (
              <details key={x.q} className="card group p-4 sm:p-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">
                  {x.q}
                  <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-ink-400 transition-transform group-open:rotate-90" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m8 5 5 5-5 5" /></svg>
                </summary>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-600">{x.prepare}</p>
              </details>
            ))}
          </div>
        </Section>
      )}

      <Section title="Everything I found about this funder" hint={`From ${d.pages.length} pages, read ${new Date(d.readAt).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}. Open 'Their words' under any line to see the exact quote. Check dates and amounts before you rely on them.`}>
        <div className="grid gap-x-10 gap-y-8 md:grid-cols-2">
          {TOPIC.map((t) => {
            const items = d.findings.filter((f) => f.topic === t.id);
            if (!items.length) return null;
            return (
              <div key={t.id}>
                <h3 className="font-display text-lg font-semibold">{t.label}</h3>
                <ul className="mt-2 space-y-3 text-sm">
                  {items.map((f) => (
                    <li key={f.id}>
                      <p className="leading-relaxed text-ink">{f.text}</p>
                      <details className="mt-0.5 text-xs text-ink-400">
                        <summary className="cursor-pointer hover:text-ink">Their words</summary>
                        <p className="mt-1 border-l-2 border-ink-100 pl-3 leading-relaxed text-ink-600">&ldquo;{f.quote}&rdquo;</p>
                        <a href={f.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-mint-700 underline-offset-2 hover:underline">{hostOf(f.url)} ↗</a>
                      </details>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
        {d.missing.length > 0 && (
          <div className="mt-8 rounded-xl bg-ink-50 p-4 text-sm text-ink-600">
            <p className="font-medium text-ink">What I couldn&apos;t find out</p>
            <ul className="mt-1.5 space-y-1">{d.missing.map((m) => <li key={m}>{m}</li>)}</ul>
            <p className="mt-2">You could ask the funder about these.</p>
          </div>
        )}
      </Section>
    </div>
  );
}

/** Questions whose true answers would strengthen this pitch. Answers join the founder's story for good. */
function StoryGaps({ gaps }: { gaps: FunderPlan["storyGaps"] }) {
  const { ws, update } = useWorkspace();
  const { say } = usePartner();
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [saved, setSaved] = useState<number[]>([]);
  const save = (i: number) => {
    const a = (answers[i] ?? "").trim();
    if (!a) return;
    update((w) => {
      const f = { ...EMPTY_FACTS, ...w.pitchFacts };
      return { ...w, pitchFacts: { ...f, notes: `${f.notes.trim()}\n\n${gaps[i].ask}\n${a}`.trim().slice(0, 6000) } };
    });
    setSaved((s) => [...s, i]);
    say("Saved to your story. Everything I write for you can use it now.");
  };
  return (
    <div className="mt-5 rounded-2xl border border-mint/40 bg-mint-50/50 p-5 sm:p-6">
      <h3 className="font-display text-lg font-semibold">{gaps.length === 1 ? "One question" : "Questions"} for you, to make this plan stronger</h3>
      <p className="mt-1 text-sm text-ink-600">I couldn&apos;t find {gaps.length === 1 ? "this" : "these"} in what you&apos;ve told me. Answer in your own words, then press Update the plan at the top and I&apos;ll update the plan.</p>
      <div className="mt-4 space-y-5">
        {gaps.map((g, i) => (
          <div key={g.ask}>
            <label className="block">
              <span className="font-medium text-ink">{g.ask}</span>
              <span className="mt-0.5 block text-sm text-ink-600">{g.why}</span>
              {g.example && <span className="mt-1 block text-sm text-ink-400">For example: &ldquo;{g.example}&rdquo;</span>}
              <SpeakArea wrap="mt-2" className="input text-sm leading-relaxed" rows={3} maxLength={1500} disabled={saved.includes(i)} value={answers[i] ?? ""} onChange={(e) => setAnswers((a) => ({ ...a, [i]: e.target.value }))} />
            </label>
            <button data-saves className="btn-ghost mt-2 !px-3 !py-1.5 text-xs" disabled={saved.includes(i) || !(answers[i] ?? "").trim()} onClick={() => save(i)}>{saved.includes(i) ? "Saved" : "Save"}</button>
          </div>
        ))}
        {!hasStory(ws.pitchFacts) && !gaps.length && <StoryFields />}
      </div>
    </div>
  );
}
