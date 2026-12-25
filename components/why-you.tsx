"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { Thinking, usePartner } from "@/components/partner";
import { CopyButton, Loading, LockIcon, PageHeader } from "@/components/ui";
import { answerText, CHECKS, coverage, KIND_IDS, KINDS, MAX_FILE_BYTES, MAX_TEXT, MIN_PROOF, vouchRequest, type BackAnswer, type ProofDraft, type ProofItem, type ProofKind, type ProofScope } from "@/lib/proof";
import { useWorkspace } from "@/lib/store";
import { useProof } from "@/lib/use-proof";

/**
 * "Why you": the founder's answer to an investor's bluntest question. Proof goes in first
 * (typed, or read from a CV, letter or page), then the answer is written from that proof and
 * nothing else. The pitch pack, Apply and first messages all draw on it.
 */

const WRITING = ["Reading everything you've really done…", "Finding the one thing nobody else can say…", "Taking out anything that sounds like a CV…", "Checking every claim against your proof…"];
const READING = ["Reading it once…", "Looking for things you finished, built or were trusted with…", "Leaving out your private details…"];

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
      <PageHeader eyebrow="Why you" title="I couldn't load your proof.">
        <p>It&apos;s safe, I just can&apos;t reach it right now. Refresh the page in a minute.</p>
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
    if (first) celebrate("That's your answer. Say it out loud once before you send it anywhere.", null, true);
    else say("Rewritten from your proof.");
  };

  const note = !items.length
    ? "Forget the pitch for a minute. Tell me one hard thing you finished. I'll do the rest."
    : !enough
      ? "Good start. One more and I can write your answer."
      : !answer
        ? `${plural(items.length, "piece")} of proof. That's enough for me to write your answer.`
        : covered === checks.length
          ? "You've covered every doubt I'd expect. Now practise saying the short one out loud."
          : `Your answer stands up. "${checks.find((c) => !c.ok)!.label}" is the next thing that would make it harder to say no.`;

  return (
    <div>
      <PageHeader eyebrow="Why you" title="Why should anyone invest in you?" note={note}>
        <p>Every investor is thinking it. Few will say it to your face. Show me what you&apos;ve really done, and I&apos;ll help you answer it straight, with nothing made up.</p>
      </PageHeader>

      {writing ? (
        <div className="card mb-10"><Thinking lines={WRITING} interval={4500} /></div>
      ) : answer ? (
        <Answer key={answer.writtenAt + answer.by} answer={answer} items={items} canWrite={enough} writesLeft={config.ai ? left?.writes ?? null : null} ai={config.ai} onWrite={write} onSave={proof.saveAnswer} />
      ) : (
        enough && (
          <div className="card anim-rise mb-10 flex flex-wrap items-center justify-between gap-4 border-mint/40 p-6">
            <div className="max-w-xl">
              <h2 className="font-display text-xl font-semibold tracking-tight">Ready when you are.</h2>
              <p className="mt-1 text-[15px] text-ink-600">{config.ai ? "I'll write your answer from the proof below and show you what each claim rests on. It takes about half a minute." : "I'll put your own words in the order an investor wants to hear them."}</p>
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
            say(items.length + d.length < MIN_PROOF ? "Got it. One more like that." : answer ? "Saved. Rewrite your answer when you want it in there." : "Saved. That's enough to write your answer.");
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
          I read a CV or letter once and don&apos;t keep the file, only the lines you tick. <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">How your data is handled</Link>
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
        <h2 className="font-display text-xl font-semibold tracking-tight">Make it sound like you</h2>
        <Field label="Your answer in one line"><textarea className="input" rows={2} maxLength={300} value={draft.headline} onChange={(e) => set({ headline: e.target.value })} /></Field>
        <Field label="What's special about you"><textarea className="input" rows={4} maxLength={1500} value={draft.special} onChange={(e) => set({ special: e.target.value })} /></Field>
        <Field label="Why you can pull this off"><textarea className="input" rows={4} maxLength={1500} value={draft.capable} onChange={(e) => set({ capable: e.target.value })} /></Field>
        {draft.points.map((p, k) => (
          <Field key={k} label={`Proof ${k + 1}`}><input className="input" maxLength={400} value={p.claim} onChange={(e) => set({ points: draft.points.map((x, j) => (j === k ? { ...x, claim: e.target.value } : x)) })} /></Field>
        ))}
        {draft.weakSpot && (
          <Field label={`"${draft.weakSpot.worry}"`}><textarea className="input" rows={3} maxLength={800} value={draft.weakSpot.answer} onChange={(e) => set({ weakSpot: { ...draft.weakSpot!, answer: e.target.value } })} /></Field>
        )}
        <Field label="The short one"><textarea className="input" rows={3} maxLength={900} value={draft.short} onChange={(e) => set({ short: e.target.value })} /></Field>
        {error && <p role="alert" className="text-sm text-amber-800">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" onClick={() => void save({ ...draft, by: "founder", stale: false }, "Saved. That version goes into everything I write for you.")}>Save my version</button>
          <button className="btn-ghost" onClick={() => setDraft(null)}>Cancel</button>
        </div>
      </section>
    );
  }

  return (
    <section className="anim-rise mb-12">
      {answer.stale && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-900">
          <span>You changed some proof after this was written, so I&apos;ve stopped using this answer until you check it.</span>
          <span className="flex gap-2">
            <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => void save({ ...answer, stale: false }, "Good. I'm using it again.")}>It&apos;s still true</button>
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
          {answer.special && <Prose title="What's special about you" text={answer.special} />}
          {answer.capable && <Prose title="Why you can pull this off" text={answer.capable} />}
        </div>
        {points.length > 0 && (
          <div className="border-t border-ink-100 px-6 py-8 sm:px-10">
            <h3 className="text-sm font-semibold text-ink">What it rests on</h3>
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
            <h3 className="text-sm font-semibold text-ink">The doubt they won&apos;t say out loud. Say it first.</h3>
            <p className="mt-3 max-w-3xl font-display text-lg font-medium tracking-tight text-ink">&ldquo;{answer.weakSpot.worry.replace(/^["\u201c]|["\u201d]$/g, "")}&rdquo;</p>
            <p className="mt-2 max-w-3xl text-[15px] leading-relaxed text-ink-600">{answer.weakSpot.answer}</p>
          </div>
        )}
        {answer.short && (
          <div className="border-t border-ink-100 px-6 py-8 sm:px-10">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-ink">The short one, to say out loud</h3>
              <CopyButton text={answer.short} label="Copy" />
            </div>
            <p className="mt-3 max-w-3xl border-l-2 border-mint pl-4 text-[16px] leading-relaxed text-ink">{answer.short}</p>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t border-ink-100 px-6 py-4 sm:px-10">
          <button className="btn-ghost !py-2" onClick={() => setDraft(answer)}>Edit</button>
          <CopyButton text={answerText(answer)} label="Copy all" />
          {canWrite && <button className="btn-ghost !py-2" disabled={writesLeft === 0} onClick={() => (ai ? setNote(note === null ? "" : null) : void onWrite())}>{added ? `Rewrite with ${plural(added, "new piece")}` : "Rewrite"}</button>}
          <span className="ml-auto text-xs text-ink-400">
            {answer.by === "ai" ? "Written with Claude from your proof. Check every line is true before you use it" : answer.by === "rules" ? "Your own words, put in order" : "Your version"}
            {writesLeft !== null && ` · ${plural(writesLeft, "rewrite")} left`}
          </span>
          {note !== null && (
            <div className="anim-rise-sm mt-2 flex w-full flex-col gap-2 sm:flex-row">
              <input className="input !py-2.5 text-sm" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything to change? e.g. blunter, shorter, lead with the food stall" aria-label="What to change" />
              <button className="btn-primary shrink-0" onClick={() => void onWrite(note)}>Rewrite it</button>
            </div>
          )}
          {error && <p role="alert" className="w-full text-sm text-amber-800">{error}</p>}
        </div>
      </div>
      {answer.stronger.length > 0 && (
        <div className="mt-6">
          <h3 className="font-display text-lg font-semibold tracking-tight">Harder to say no to, with</h3>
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
        <h2 className="font-display text-xl font-semibold tracking-tight">The doubts to answer</h2>
        <p className="text-sm text-ink-400">{covered} of {CHECKS.length} covered</p>
      </div>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {checks.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => onAsk(c.ask)} className={`flex h-full w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-colors lg:flex-col lg:items-start ${c.ok ? "border-mint/40 bg-mint-50" : "border-ink-100 bg-white hover:border-ink-300"}`}>
              <span>
                <span className="block text-xs text-ink-400">&ldquo;{c.doubt}&rdquo;</span>
                <span className="mt-1 block text-[15px] font-medium leading-snug text-ink">{c.label}</span>
              </span>
              <span className={`shrink-0 text-xs font-medium ${c.ok ? "inline-flex items-center gap-1 text-mint-700" : "text-ink-400"}`}>{c.ok ? <><TickIcon className="!h-3.5 !w-3.5" /> Covered</> : "Add proof"}</span>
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
      <div className="flex border-b border-ink-100" role="tablist" aria-label="Add proof">
        {([["ask", "Answer a question"], ["read", "Upload a CV or letter"]] as const).map(([id, label]) => (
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
      <h3 key={kind} className="anim-rise-sm max-w-2xl font-display text-2xl font-semibold leading-tight tracking-tight">{k.question}</h3>
      <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-600">{k.hint}</p>
      <textarea className="input mt-4" rows={4} maxLength={MAX_TEXT} value={text} onChange={(e) => setText(e.target.value)} placeholder={`e.g. ${k.placeholder}`} aria-label={k.question} />
      {kind === "vouch" && <input className="input mt-3" maxLength={160} value={who} onChange={(e) => setWho(e.target.value)} placeholder="Who said it: name, role, organisation" aria-label="Who said it" />}
      {error && <p role="alert" className="mt-2 text-sm text-amber-800">{error}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={busy || !text.trim()} onClick={() => void save()}>{busy ? "Saving…" : "Save this"}</button>
        <span className="text-xs text-ink-400">Write it how you&apos;d say it. Your own words are what make this work.</span>
      </div>
      <div className="mt-6 border-t border-ink-100 pt-4">
        <p className="text-xs text-ink-400">Rather answer a different one?</p>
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

  if (!ai) return <p className="p-6 text-[15px] text-ink-600 sm:p-8">Reading documents needs a signed-in account with Claude switched on. For now, answer the questions instead: your own words work better than a CV anyway.</p>;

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
      if (!d.items.length) return setError("I read it, but found nothing an investor would lean on. Answer one of the questions instead.");
      setFound(d.items.map((i) => ({ ...i, keep: d.aboutFounder !== false })));
      setWarn(d.aboutFounder === false ? "This looks like it's about someone else. Only keep lines that are about you." : d.checkQuotes && d.items.some((i) => i.kind === "vouch") ? "Check any quotes against the original, word for word." : "");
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
        <h3 className="font-display text-xl font-semibold tracking-tight">Here&apos;s what I&apos;d use. Keep only what&apos;s true.</h3>
        {warn && <p className="mt-2 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900">{warn}</p>}
        <ul className="mt-4 space-y-3">
          {found.map((f, k) => (
            <li key={k} className={`flex gap-3 rounded-2xl border p-4 transition-opacity ${f.keep ? "border-ink-200" : "border-ink-100 opacity-60"}`}>
              <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-mint" checked={f.keep} onChange={(e) => set(k, { keep: e.target.checked })} aria-label={`Keep: ${f.text}`} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-mint-700">{KINDS[f.kind].label}</p>
                <textarea className="mt-1 w-full resize-none rounded-md bg-transparent text-[15px] leading-relaxed text-ink [field-sizing:content] focus:outline-none focus:ring-2 focus:ring-ink/10" rows={2} maxLength={MAX_TEXT} value={f.text} onChange={(e) => set(k, { text: e.target.value })} aria-label="Edit this line" />
                {f.kind === "vouch" && <p className="text-xs text-ink-400">{f.who ? `Said by ${f.who}. ` : ""}Only keep it if they&apos;re happy to be named.</p>}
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
          }}>Keep {plural(keep.length, "line")}</button>
          <button className="btn-ghost" onClick={() => setFound(null)}>Throw it away</button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6 sm:p-8">
      <div className="rounded-2xl border-2 border-dashed border-ink-200 px-5 py-8 text-center" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void read({ file: f }); }}>
        <p className="font-display text-lg font-semibold tracking-tight">A CV, recommendation letter, portfolio or award</p>
        <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-ink-600">PDF, Word, text or a clear photo, up to 4 MB. I read it once, suggest what to use, and don&apos;t keep the file.</p>
        <input ref={pick} type="file" className="sr-only" id="proof-file" accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp" disabled={left === 0} onChange={(e) => { const f = e.target.files?.[0]; if (f) void read({ file: f }); }} />
        <label htmlFor="proof-file" className={`btn-primary mt-4 cursor-pointer ${left === 0 ? "pointer-events-none opacity-40" : ""}`}>Choose a file</label>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <Field label="Or paste an email or message about you">
          <textarea className="input text-sm" rows={3} maxLength={20000} value={text} onChange={(e) => setText(e.target.value)} />
          <button type="button" className="btn-ghost mt-2 !py-2" disabled={!text.trim() || left === 0} onClick={() => void read({ text })}>Read this</button>
        </Field>
        <Field label="Or a link to your work">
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
    ["founder", "About you", "Goes with you to any business you add."],
    ["project", `About ${company || "this business"}`, "Used for this business only."],
  ];
  return (
    <section>
      <h2 className="font-display text-xl font-semibold tracking-tight">Your proof</h2>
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
        <textarea className="input text-sm" rows={4} maxLength={MAX_TEXT} value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} aria-label="Your proof" />
        {edit.kind === "vouch" && <input className="input text-sm" maxLength={160} value={edit.who ?? ""} onChange={(e) => setEdit({ ...edit, who: e.target.value })} placeholder="Who said it: name, role, organisation" aria-label="Who said it" />}
        <div className="grid grid-cols-2 gap-2">
          <select className="input !px-3 !py-2 text-sm" value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value as ProofKind })} aria-label="What it proves">{KIND_IDS.map((k) => <option key={k} value={k}>{KINDS[k].label}</option>)}</select>
          <select className="input !px-3 !py-2 text-sm" value={edit.scope} onChange={(e) => setEdit({ ...edit, scope: e.target.value as ProofScope })} aria-label="What it's about"><option value="founder">About me</option><option value="project">About this business</option></select>
        </div>
        {error && <p role="alert" className="text-sm text-amber-800">{error}</p>}
        <div className="flex gap-2">
          <button className="btn-primary !px-4 !py-2 text-xs" onClick={async () => { const e = await onEdit(item.id, edit); setError(e ?? ""); if (!e) setEdit(null); }}>Save</button>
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
          <button className={`py-1 hover:text-ink ${sure ? "font-medium text-ink" : ""}`} onBlur={() => setSure(false)} onClick={async () => (sure ? setError((await onRemove(item.id)) ?? "") : setSure(true))}>{sure ? "Remove for good?" : "Remove"}</button>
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
      <summary className="cursor-pointer font-display text-lg font-semibold tracking-tight">Ask someone to vouch for you</summary>
      <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-600">One person who has seen you work beats ten adjectives. Send this to an old boss, a customer, a teacher or a partner.</p>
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
          <span>I&apos;m using your {plural(items.length, "piece")} of proof{answer && !answer.stale ? " and your \"why you\" answer" : ""} in {use}.</span>
          <Link href="/workspace/why-you" className="font-medium text-ink underline underline-offset-2">See it</Link>
        </>
      ) : (
        <>
          <span>Backers will ask why they should bet on you. Give me proof and I&apos;ll use it in {use}.</span>
          <Link href="/workspace/why-you" className="font-medium text-ink underline underline-offset-2">Answer &ldquo;why you?&rdquo;</Link>
        </>
      )}
    </p>
  );
}
