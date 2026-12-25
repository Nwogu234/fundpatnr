"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { Thinking, usePartner } from "@/components/partner";
import { SpeakArea, SpeakInput } from "@/components/SpeakField";
import { CopyButton, Loading, LockIcon, PageHeader } from "@/components/ui";
import { answerText, CHECKS, coverage, KIND_IDS, KINDS, MAX_FILE_BYTES, MAX_TEXT, MIN_PROOF, named, vouchRequest, type BackAnswer, type ProofDraft, type ProofItem, type ProofKind, type ProofScope } from "@/lib/proof";
import { useWorkspace } from "@/lib/store";
import { useProof } from "@/lib/use-proof";

/**
 * "Why you": the founder's answer to an investor's bluntest question. Proof goes in first
 * (typed, or read from a CV, letter or page), then the answer is written from that proof and
 * nothing else. The pitch pack, Apply and first messages all draw on it.
 */

const WRITING = ["Reading what you've told me about yourself…", "Choosing your strongest facts…", "Writing your answer…", "Checking the numbers match what you told me…"];
const READING = ["Reading your document…", "Looking for things investors would want to know…", "Leaving out private details like your address…"];

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function WhyYou() {
  const { ws, ready, config, update } = useWorkspace();
  const proof = useProof();
  const { items, answer, left } = proof;
  const { celebrate, say } = usePartner();
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState("");
  const addRef = useRef<HTMLDivElement>(null);
  const [question, setQuestion] = useState<ProofKind | null>(null);

  if (!ready || proof.loading) return <Loading />;
  if (proof.failed)
    return (
      <PageHeader eyebrow="Why invest in you" title="This page didn't load.">
        <p>What you saved is safe. Wait a minute, then refresh the page.</p>
      </PageHeader>
    );

  const checks = coverage(items);
  const covered = checks.filter((c) => c.ok).length;
  const enough = items.length >= MIN_PROOF;
  const nextAsk = question ?? checks.find((c) => !c.ok)?.ask ?? "win";

  const goAsk = (k: ProofKind) => {
    setQuestion(k);
    addRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const write = async (note = "") => {
    const first = !answer;
    setWriting(true);
    setError("");
    const e = await proof.write(note);
    setWriting(false);
    if (e) return setError(e);
    update((w) => ({ ...w, checklistOverrides: { ...w.checklistOverrides, team: true } }));
    if (first) celebrate("Your answer is ready. Read it and check every line is true.", null, true);
    else say("I've rewritten your answer.");
  };

  const note = !items.length
    ? "Start with the first question below. When you've answered two questions, I can write your answer for investors."
    : !enough
      ? "Saved. Answer one more question and I can write your answer for investors."
      : !answer
        ? `You've given me ${plural(items.length, "fact")} about yourself. That's enough for me to write your answer for investors.`
        : covered === checks.length
          ? "You've answered all five things investors want to know. Practise saying the short version out loud before you meet one."
          : `Your answer is written. To make it stronger, answer this next: "${checks.find((c) => !c.ok)!.label}"`;

  return (
    <div>
      <PageHeader eyebrow="Why invest in you" title="Why should someone invest in you?" note={note}>
        <p>Investors want to know why they should give their money to you and not someone else. Tell me what you&apos;ve done, and I&apos;ll write an answer you can use in your pitch, your grant applications and your emails. I only use facts you give me.</p>
      </PageHeader>

      {writing ? (
        <div className="card mb-10"><Thinking lines={WRITING} interval={4500} /></div>
      ) : answer ? (
        <Answer key={answer.writtenAt + answer.by} answer={answer} items={items} canWrite={enough} writesLeft={config.ai ? left?.writes ?? null : null} ai={config.ai} onWrite={write} onSave={proof.saveAnswer} />
      ) : (
        enough && (
          <div className="card anim-rise mb-10 flex flex-wrap items-center justify-between gap-4 border-mint/40 p-6">
            <div className="max-w-xl">
              <h2 className="font-display text-xl font-semibold tracking-tight">I can write your answer now</h2>
              <p className="mt-1 text-[15px] text-ink-600">{config.ai ? "I'll use the facts you saved below to explain why someone should invest in you. It takes about half a minute." : "I'll put the facts you saved below in a good order for investors, in your own words."}</p>
            </div>
            <button className="btn-primary" onClick={() => void write()}>Write my answer</button>
          </div>
        )
      )}
      {error && <p role="alert" className="anim-rise-sm mb-8 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{error}</p>}

      <Doubts checks={checks} covered={covered} onAsk={goAsk} />

      <div ref={addRef} className="scroll-mt-36">
        <AddProof key={nextAsk} first={nextAsk} ai={config.ai} readsLeft={left?.reads ?? null} onAdd={async (d) => {
          const e = await proof.add(d);
          if (!e) {
            setQuestion(null);
            say(items.length + d.length < MIN_PROOF ? "Saved. Answer one more question." : answer ? "Saved. Press Rewrite on your answer to include it." : "Saved. You can write your answer now.");
          }
          return e;
        }} />
      </div>

      <ProofList items={items} company={ws.intake.companyName} onEdit={proof.edit} onRemove={proof.remove} />

      <VouchHelp open={!items.some((i) => i.kind === "vouch")} />

      <p className="mt-10 flex items-start gap-2 text-sm leading-relaxed text-ink-400">
        <LockIcon className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          {config.accounts ? "Only you can see this page. " : "This stays in your browser. "}
          I read a CV or letter once and don&apos;t keep the file, only the facts you choose to save. <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">How your data is handled</Link>
        </span>
      </p>
    </div>
  );
}

/* ---------- The answer ---------- */

function proofLabel(id: string, items: ProofItem[]) {
  const i = items.find((x) => x.id === id);
  if (!i) return id.startsWith("known-") ? "From your profile" : null;
  return `${KINDS[i.kind].label}${i.sourceName ? ` · ${i.sourceName}` : i.source === "you" ? " · in your words" : ""}`;
}

function Answer({ answer, items, canWrite, writesLeft, ai, onWrite, onSave }: { answer: BackAnswer; items: ProofItem[]; canWrite: boolean; writesLeft: number | null; ai: boolean; onWrite: (note?: string) => Promise<void>; onSave: (a: BackAnswer) => Promise<string | null> }) {
  const [draft, setDraft] = useState<BackAnswer | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState("");
  const { say } = usePartner();
  const added = items.filter((i) => i.createdAt > answer.writtenAt).length;
  const points = answer.points.map((p) => ({ ...p, from: proofLabel(p.proofId, items) })).filter((p) => p.from);

  const save = async (a: BackAnswer, done: string) => {
    const e = await onSave(a);
    setError(e ?? "");
    if (!e) {
      setDraft(null);
      say(done);
    }
  };

  if (draft) {
    const set = (p: Partial<BackAnswer>) => setDraft({ ...draft, ...p });
    return (
      <section className="card anim-rise-sm mb-10 space-y-5 p-6 sm:p-8">
        <h2 className="font-display text-xl font-semibold tracking-tight">Edit your answer</h2>
        <Field label="Your answer in one sentence"><SpeakArea className="input" rows={2} maxLength={300} value={draft.headline} onChange={(e) => set({ headline: e.target.value })} /></Field>
        <Field label="What makes you different"><SpeakArea className="input" rows={4} maxLength={1500} value={draft.special} onChange={(e) => set({ special: e.target.value })} /></Field>
        <Field label="Why you can do this"><SpeakArea className="input" rows={4} maxLength={1500} value={draft.capable} onChange={(e) => set({ capable: e.target.value })} /></Field>
        {draft.points.map((p, k) => (
          <Field key={k} label={`Fact ${k + 1}`}><SpeakInput tidy className="input" maxLength={400} value={p.claim} onChange={(e) => set({ points: draft.points.map((x, j) => (j === k ? { ...x, claim: e.target.value } : x)) })} /></Field>
        ))}
        {draft.weakSpot && (
          <Field label={`Your reply if an investor says: "${draft.weakSpot.worry.replace(/^["\u201c]|["\u201d]$/g, "")}"`}><SpeakArea className="input" rows={3} maxLength={800} value={draft.weakSpot.answer} onChange={(e) => set({ weakSpot: { ...draft.weakSpot!, answer: e.target.value } })} /></Field>
        )}
        <Field label="Short version"><SpeakArea className="input" rows={3} maxLength={900} value={draft.short} onChange={(e) => set({ short: e.target.value })} /></Field>
        {error && <p role="alert" className="text-sm text-amber-800">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button data-saves className="btn-primary" onClick={() => void save({ ...draft, by: "founder", stale: false }, "Saved. I'll use this version when I write for you.")}>Save</button>
          <button className="btn-ghost" onClick={() => setDraft(null)}>Cancel</button>
        </div>
      </section>
    );
  }

  return (
    <section className="anim-rise mb-12">
      {answer.stale && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-900">
          <span>You changed or removed a fact after this was written. I won&apos;t use this answer in anything until you check it&apos;s still true.</span>
          <span className="flex gap-2">
            <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => void save({ ...answer, stale: false }, "Thanks. I'll use this answer again.")}>It&apos;s all still true</button>
            {canWrite && <button className="btn-primary !px-3 !py-1.5 text-xs" onClick={() => void onWrite()}>Rewrite it</button>}
          </span>
        </div>
      )}
      <div className="card overflow-hidden">
        <div className="bg-ink px-6 py-9 text-white sm:px-10 sm:py-12">
          <p className="text-[14px] text-ink-300">&ldquo;Why should I invest in you?&rdquo;</p>
          <h2 className="mt-3 max-w-3xl font-display text-[27px] font-semibold leading-[1.15] tracking-tighter2 sm:text-[38px]">{answer.headline}</h2>
        </div>
        <div className="grid gap-8 px-6 py-8 sm:px-10 md:grid-cols-2 md:gap-12">
          {answer.special && <Prose title="What makes you different" text={answer.special} />}
          {answer.capable && <Prose title="Why you can do this" text={answer.capable} />}
        </div>
        {points.length > 0 && (
          <div className="border-t border-ink-100 px-6 py-8 sm:px-10">
            <h3 className="text-sm font-semibold text-ink">The facts behind this answer</h3>
            <ul className="mt-4 grid gap-x-12 gap-y-4 md:grid-cols-2">
              {points.map((p, k) => (
                <li key={k} className="flex gap-3">
                  <TickIcon className="mt-1 text-mint" />
                  <span>
                    <span className="block text-[15px] font-medium leading-snug text-ink">{p.claim}</span>
                    <span className="mt-0.5 block break-all text-xs text-ink-400">{p.from}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {answer.weakSpot && (
          <div className="border-t border-ink-100 bg-paper px-6 py-8 sm:px-10">
            <h3 className="text-sm font-semibold text-ink">A worry investors may have, and how to answer it</h3>
            <p className="mt-3 max-w-3xl font-display text-lg font-medium tracking-tight text-ink">&ldquo;{answer.weakSpot.worry.replace(/^["\u201c]|["\u201d]$/g, "")}&rdquo;</p>
            <p className="mt-2 max-w-3xl text-[15px] leading-relaxed text-ink-600">{answer.weakSpot.answer}</p>
          </div>
        )}
        {answer.short && (
          <div className="border-t border-ink-100 px-6 py-8 sm:px-10">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-ink">Short version, to say in a meeting or put in an email</h3>
              <CopyButton text={answer.short} label="Copy" />
            </div>
            <p className="mt-3 max-w-3xl border-l-2 border-mint pl-4 text-[16px] leading-relaxed text-ink">{answer.short}</p>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t border-ink-100 px-6 py-4 sm:px-10">
          <button className="btn-ghost !py-2" onClick={() => setDraft(answer)}>Edit my answer</button>
          <CopyButton text={answerText(answer)} label="Copy the whole answer" />
          {canWrite && <button className="btn-ghost !py-2" disabled={writesLeft === 0} onClick={() => (ai ? setNote(note === null ? "" : null) : void onWrite())}>{added ? `Rewrite with ${plural(added, "new fact")}` : "Rewrite"}</button>}
          <span className="ml-auto text-xs text-ink-400">
            {answer.by === "ai" ? "Written with Claude from your facts. Check every line is true before you use it" : answer.by === "rules" ? "Your own words" : "Edited by you"}
            {writesLeft !== null && ` · ${plural(writesLeft, "rewrite")} left`}
          </span>
          {note !== null && (
            <div className="anim-rise-sm mt-2 flex w-full flex-col gap-2 sm:flex-row">
              <SpeakInput className="input !py-2.5 text-sm" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What should I change? For example: make it shorter, or start with my food stall" aria-label="What to change" />
              <button className="btn-primary shrink-0" onClick={() => void onWrite(note)}>Rewrite it</button>
            </div>
          )}
          {error && <p role="alert" className="w-full text-sm text-amber-800">{error}</p>}
        </div>
      </div>
      {answer.stronger.length > 0 && (
        <div className="mt-6">
          <h3 className="font-display text-lg font-semibold tracking-tight">What would make your answer stronger</h3>
          <ul className="mt-3 grid gap-3 md:grid-cols-3">
            {answer.stronger.map((s, k) => (
              <li key={k} className="card p-4">
                <p className="text-[15px] font-medium text-ink">{s.what}</p>
                <p className="mt-1 text-sm leading-relaxed text-ink-600">{s.how}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

const Prose = ({ title, text }: { title: string; text: string }) => (
  <div>
    <h3 className="text-sm font-semibold text-mint-700">{title}</h3>
    <p className="mt-2 whitespace-pre-line text-[16px] leading-relaxed text-ink">{text}</p>
  </div>
);

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block">
    <span className="mb-1.5 block text-sm font-medium text-ink">{label}</span>
    {children}
  </label>
);

const TickIcon = ({ className = "" }: { className?: string }) => (
  <svg viewBox="0 0 20 20" className={`h-4 w-4 shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>
);

/* ---------- The five doubts ---------- */

function Doubts({ checks, covered, onAsk }: { checks: ReturnType<typeof coverage>; covered: number; onAsk: (k: ProofKind) => void }) {
  return (
    <section className="mb-10">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 className="font-display text-xl font-semibold tracking-tight">Five things investors want to know about you</h2>
        <p className="text-sm text-ink-400">{covered} of {CHECKS.length} answered</p>
      </div>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {checks.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => onAsk(c.ask)} className={`flex h-full w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-colors lg:flex-col lg:items-start ${c.ok ? "border-mint/40 bg-mint-50" : "border-ink-100 bg-white hover:border-ink-300"}`}>
              <span>
                <span className="block text-[15px] font-medium leading-snug text-ink">{c.label}</span>
              </span>
              <span className={`shrink-0 text-xs font-medium ${c.ok ? "inline-flex items-center gap-1 text-mint-700" : "text-ink-400"}`}>{c.ok ? <><TickIcon className="!h-3.5 !w-3.5" /> Answered</> : "Answer this"}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- Adding proof ---------- */

type Suggestion = ProofDraft & { keep: boolean };

function AddProof({ first, ai, readsLeft, onAdd }: { first: ProofKind; ai: boolean; readsLeft: number | null; onAdd: (d: ProofDraft[]) => Promise<string | null> }) {
  const [tab, setTab] = useState<"ask" | "read">("ask");
  return (
    <section className="card mb-12 overflow-hidden">
      <div className="flex border-b border-ink-100" role="tablist" aria-label="Tell me about yourself">
        {([["ask", "Answer questions"], ["read", "Upload a CV or recommendation letter"]] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`-mb-px flex-1 border-b-2 px-4 py-3.5 text-sm transition-colors sm:flex-none sm:px-6 ${tab === id ? "border-ink font-medium text-ink" : "border-transparent text-ink-400 hover:text-ink"}`}>{label}</button>
        ))}
      </div>
      {tab === "ask" ? <AskForm first={first} onAdd={onAdd} /> : <ReadForm ai={ai} left={readsLeft} onAdd={onAdd} />}
    </section>
  );
}

function AskForm({ first, onAdd }: { first: ProofKind; onAdd: (d: ProofDraft[]) => Promise<string | null> }) {
  const [kind, setKind] = useState<ProofKind>(first);
  const [text, setText] = useState("");
  const [who, setWho] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const k = KINDS[kind];
  const company = useWorkspace().ws.intake.companyName;
  const question = named(k.question, company);

  const save = async () => {
    setBusy(true);
    const e = await onAdd([{ kind, scope: k.scope, text, source: "you", ...(kind === "vouch" ? { who } : {}) }]);
    setBusy(false);
    setError(e ?? "");
    if (!e) {
      setText("");
      setWho("");
    }
  };

  return (
    <div className="p-6 sm:p-8">
      <h3 key={kind} className="anim-rise-sm max-w-2xl font-display text-2xl font-semibold leading-tight tracking-tight">{question}</h3>
      <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-ink-600"><strong className="font-semibold text-ink">Why investors ask:</strong> {named(k.why, company)}</p>
      <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-600">{k.tip}</p>
      <p className="mt-3 max-w-2xl rounded-xl bg-paper px-4 py-3 text-[15px] leading-relaxed text-ink-600"><strong className="font-semibold text-ink">For example:</strong> {k.example}</p>
      <SpeakArea key={kind} tidy={kind !== "vouch"} className="input" wrap="mt-4" rows={4} maxLength={MAX_TEXT} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write your answer here" aria-label={question} />
      {kind === "vouch" && <SpeakInput className="input" wrap="mt-3" maxLength={160} value={who} onChange={(e) => setWho(e.target.value)} placeholder="Who said it: name, role, organisation" aria-label="Who said it" />}
      {error && <p role="alert" className="mt-2 text-sm text-amber-800">{error}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button data-saves className="btn-primary" disabled={busy || !text.trim()} onClick={() => void save()}>{busy ? "Saving…" : "Save my answer"}</button>
        <span className="text-xs text-ink-400">A few plain sentences are enough. You can skip any question: two answers are enough for me to start writing.</span>
      </div>
      <div className="mt-6 border-t border-ink-100 pt-4">
        <p className="text-xs text-ink-400">Skip to a different question:</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {KIND_IDS.filter((x) => x !== kind).map((x) => (
            <button key={x} type="button" className="chip border border-ink-200 bg-white !py-1.5 text-ink-600 hover:border-ink-300 hover:text-ink" onClick={() => { setKind(x); setError(""); }}>{KINDS[x].label}</button>
          ))}
        </div>
      </div>
    </div>
  );
}

function ReadForm({ ai, left, onAdd }: { ai: boolean; left: number | null; onAdd: (d: ProofDraft[]) => Promise<string | null> }) {
  const { ws } = useWorkspace();
  const [text, setText] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [found, setFound] = useState<Suggestion[] | null>(null);
  const [warn, setWarn] = useState("");
  const pick = useRef<HTMLInputElement>(null);

  if (!ai) return <p className="p-6 text-[15px] text-ink-600 sm:p-8">Reading documents needs a signed-in account with Claude switched on. For now, answer the questions instead.</p>;

  const read = async (what: { file?: File; text?: string; link?: string }) => {
    setError("");
    if (what.file && what.file.size > MAX_FILE_BYTES) return setError("That file is over 4 MB. Save a smaller version and try again.");
    const form = new FormData();
    form.set("intake", JSON.stringify(ws.intake));
    if (what.file) form.set("file", what.file);
    if (what.text) form.set("text", what.text);
    if (what.link) form.set("link", what.link);
    setBusy(true);
    try {
      const r = await fetch("/api/proof/read", { method: "POST", body: form });
      const d = (await r.json()) as { items?: ProofDraft[]; aboutFounder?: boolean; checkQuotes?: boolean; error?: string };
      if (!r.ok || !d.items) return setError(d.error ?? "I couldn't read that one. Try again in a minute.");
      if (!d.items.length) return setError("I read it, but didn't find anything that would help investors decide. Try answering the questions instead.");
      setFound(d.items.map((i) => ({ ...i, keep: d.aboutFounder !== false })));
      setWarn(d.aboutFounder === false ? "This document looks like it's about someone else. Tick only the facts that are about you." : d.checkQuotes && d.items.some((i) => i.kind === "vouch") ? "Check that each quote below matches the document word for word." : "");
    } catch {
      setError("I couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
      if (pick.current) pick.current.value = "";
    }
  };

  if (busy) return <Thinking lines={READING} interval={3500} compact />;

  if (found) {
    const keep = found.filter((f) => f.keep);
    const set = (k: number, p: Partial<Suggestion>) => setFound(found.map((f, j) => (j === k ? { ...f, ...p } : f)));
    return (
      <div className="p-6 sm:p-8">
        <h3 className="font-display text-xl font-semibold tracking-tight">I found these in your document. Untick anything that isn&apos;t true or that you don&apos;t want investors to see.</h3>
        {warn && <p className="mt-2 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900">{warn}</p>}
        <ul className="mt-4 space-y-3">
          {found.map((f, k) => (
            <li key={k} className={`flex gap-3 rounded-2xl border p-4 transition-opacity ${f.keep ? "border-ink-200" : "border-ink-100 opacity-60"}`}>
              <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-mint" checked={f.keep} onChange={(e) => set(k, { keep: e.target.checked })} aria-label={`Keep: ${f.text}`} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-mint-700">{KINDS[f.kind].label}</p>
                <textarea className="mt-1 w-full resize-none rounded-md bg-transparent text-[15px] leading-relaxed text-ink [field-sizing:content] focus:outline-none focus:ring-2 focus:ring-ink/10" rows={2} maxLength={MAX_TEXT} value={f.text} onChange={(e) => set(k, { text: e.target.value })} aria-label="Edit this line" />
                {f.kind === "vouch" && <p className="text-xs text-ink-400">{f.who ? `Said by ${f.who}. ` : ""}Check they&apos;re happy for you to share this.</p>}
              </div>
            </li>
          ))}
        </ul>
        {error && <p role="alert" className="mt-3 text-sm text-amber-800">{error}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn-primary" disabled={!keep.length} onClick={async () => {
            const e = await onAdd(keep.map(({ keep: _keep, ...d }) => d)); // eslint-disable-line @typescript-eslint/no-unused-vars
            setError(e ?? "");
            if (!e) setFound(null);
          }}>Save {plural(keep.length, "fact")}</button>
          <button className="btn-ghost" onClick={() => setFound(null)}>Don&apos;t save any</button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6 sm:p-8">
      <div className="rounded-2xl border-2 border-dashed border-ink-200 px-5 py-8 text-center" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void read({ file: f }); }}>
        <p className="font-display text-lg font-semibold tracking-tight">A CV, recommendation letter, portfolio or award</p>
        <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-ink-600">PDF, Word, text or a clear photo, up to 4 MB. I read it once and show you the useful facts. You choose which to save. I don&apos;t keep the file.</p>
        <input ref={pick} type="file" className="sr-only" id="proof-file" accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp" disabled={left === 0} onChange={(e) => { const f = e.target.files?.[0]; if (f) void read({ file: f }); }} />
        <label htmlFor="proof-file" className={`btn-primary mt-4 cursor-pointer ${left === 0 ? "pointer-events-none opacity-40" : ""}`}>Choose a file</label>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <Field label="Or paste an email or message someone wrote about your work">
          <textarea className="input text-sm" rows={3} maxLength={20000} value={text} onChange={(e) => setText(e.target.value)} />
          <button type="button" className="btn-ghost mt-2 !py-2" disabled={!text.trim() || left === 0} onClick={() => void read({ text })}>Read this message</button>
        </Field>
        <Field label="Or add a link to a web page that shows your work">
          <input className="input text-sm" type="url" maxLength={500} value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" />
          <button type="button" className="btn-ghost mt-2 !py-2" disabled={!link.trim() || left === 0} onClick={() => void read({ link })}>Read this page</button>
        </Field>
      </div>
      {error && <p role="alert" className="text-sm text-amber-800">{error}</p>}
      {left !== null && <p className="text-xs text-ink-400">{left ? `${plural(left, "document")} left to read in this 30 days.` : "That's all the documents your plan reads in 30 days. You can still answer the questions."}</p>}
    </div>
  );
}

/* ---------- What's saved ---------- */

function ProofList({ items, company, onEdit, onRemove }: { items: ProofItem[]; company: string; onEdit: (id: string, d: ProofDraft) => Promise<string | null>; onRemove: (id: string) => Promise<string | null> }) {
  if (!items.length) return null;
  const groups: [ProofScope, string, string][] = [
    ["founder", "About you", "Used for every business you add to FundPatnr."],
    ["project", `About ${company || "this business"}`, "Used for this business only."],
  ];
  return (
    <section>
      <h2 className="font-display text-xl font-semibold tracking-tight">Facts you&apos;ve saved</h2>
      <div className="mt-4 grid items-start gap-8 md:grid-cols-2">
        {groups.map(([scope, title, blurb]) => {
          const list = items.filter((i) => i.scope === scope);
          return (
            <div key={scope} className="min-w-0">
              <h3 className="font-semibold text-ink">{title}</h3>
              <p className="text-sm text-ink-400">{blurb}</p>
              {list.length ? (
                <ul className="mt-3 space-y-2">{list.map((i) => <ProofCard key={i.id} item={i} onEdit={onEdit} onRemove={onRemove} />)}</ul>
              ) : (
                <p className="mt-3 rounded-2xl border border-dashed border-ink-200 px-4 py-5 text-sm text-ink-400">Nothing yet.</p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function ProofCard({ item, onEdit, onRemove }: { item: ProofItem; onEdit: (id: string, d: ProofDraft) => Promise<string | null>; onRemove: (id: string) => Promise<string | null> }) {
  const [edit, setEdit] = useState<ProofItem | null>(null);
  const [sure, setSure] = useState(false);
  const [error, setError] = useState("");

  if (edit)
    return (
      <li className="card space-y-3 p-4">
        <SpeakArea tidy={edit.kind !== "vouch"} className="input text-sm" rows={4} maxLength={MAX_TEXT} value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} aria-label="Edit this fact" />
        {edit.kind === "vouch" && <SpeakInput className="input text-sm" maxLength={160} value={edit.who ?? ""} onChange={(e) => setEdit({ ...edit, who: e.target.value })} placeholder="Who said it: name, role, organisation" aria-label="Who said it" />}
        <div className="grid grid-cols-2 gap-2">
          <select className="input !px-3 !py-2 text-sm" value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value as ProofKind })} aria-label="Type of fact">{KIND_IDS.map((k) => <option key={k} value={k}>{KINDS[k].label}</option>)}</select>
          <select className="input !px-3 !py-2 text-sm" value={edit.scope} onChange={(e) => setEdit({ ...edit, scope: e.target.value as ProofScope })} aria-label="What it's about"><option value="founder">About me</option><option value="project">About this business</option></select>
        </div>
        {error && <p role="alert" className="text-sm text-amber-800">{error}</p>}
        <div className="flex gap-2">
          <button data-saves className="btn-primary !px-4 !py-2 text-xs" onClick={async () => { const e = await onEdit(item.id, edit); setError(e ?? ""); if (!e) setEdit(null); }}>Save</button>
          <button className="btn-ghost !px-4 !py-2 text-xs" onClick={() => setEdit(null)}>Cancel</button>
        </div>
      </li>
    );

  return (
    <li className="card p-4">
      <p className="text-xs font-medium text-mint-700">{KINDS[item.kind].label}</p>
      <p className="mt-1 whitespace-pre-line text-[15px] leading-relaxed text-ink">{item.kind === "vouch" ? <>&ldquo;{item.text}&rdquo;</> : item.text}</p>
      {item.who && <p className="mt-1 text-sm text-ink-600">{item.who}</p>}
      {error && <p role="alert" className="mt-2 text-sm text-amber-800">{error}</p>}
      <div className="mt-2 flex items-center gap-4 text-xs text-ink-400">
        {item.sourceName && <span className="min-w-0 truncate">From {item.sourceName}</span>}
        <span className="ml-auto flex shrink-0 gap-4">
          <button className="py-1 hover:text-ink" onClick={() => setEdit(item)}>Edit</button>
          <button className={`py-1 hover:text-ink ${sure ? "font-medium text-ink" : ""}`} onBlur={() => setSure(false)} onClick={async () => (sure ? setError((await onRemove(item.id)) ?? "") : setSure(true))}>{sure ? "Yes, remove it" : "Remove"}</button>
        </span>
      </div>
    </li>
  );
}

function VouchHelp({ open }: { open: boolean }) {
  const { ws } = useWorkspace();
  const text = vouchRequest(ws.intake);
  return (
    <details className="card mt-10 p-5 sm:p-6" open={open}>
      <summary className="cursor-pointer font-display text-lg font-semibold tracking-tight">Ask someone for a recommendation</summary>
      <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-600">Investors trust you more when someone else says you do good work. Copy this message and send it to an old boss, a customer or a teacher.</p>
      <pre className="mt-4 whitespace-pre-wrap rounded-xl bg-paper p-4 font-sans text-sm leading-relaxed text-ink">{text}</pre>
      <div className="mt-3"><CopyButton text={text} label="Copy message" /></div>
    </details>
  );
}

/* ---------- Shown on the pages that use it ---------- */

/** One line on Pitch pack and Apply: what they'll say about the founder, or how to give them something to say. */
export function WhyYouStrip({ use }: { use: string }) {
  const { config } = useWorkspace();
  const { items, answer, loading, failed } = useProof();
  if (loading || failed || !config.ai) return null;
  return (
    <p className="no-print mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-ink-100 bg-white px-4 py-3 text-sm text-ink-600">
      {items.length ? (
        <>
          <TickIcon className="text-mint" />
          <span>I use the {plural(items.length, "fact")} you saved about yourself in {use}.</span>
          <Link href="/workspace/why-you" className="font-medium text-ink underline underline-offset-2">See your facts</Link>
        </>
      ) : (
        <>
          <span>Investors and grant assessors ask why they should choose you. Tell me what you&apos;ve done and I&apos;ll use it in {use}.</span>
          <Link href="/workspace/why-you" className="font-medium text-ink underline underline-offset-2">Tell me about yourself</Link>
        </>
      )}
    </p>
  );
}
