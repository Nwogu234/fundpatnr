"use client";

import NextLink from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { BusinessSwitcher } from "@/components/businesses";
import { InstallCard } from "@/components/InstallApp";
import { Logo } from "@/components/Logo";
import { PartnerMark, usePartner } from "@/components/partner";
import { setDocumentShare } from "@/lib/documents";
import { useWorkspace } from "@/lib/store";
import { useSpeech } from "@/lib/use-speech";
import {
  fieldsForClaude,
  newNumbers,
  rulesReply,
  setVoiceField,
  showValue,
  VOICE_PAGES,
  voiceFields,
  voiceShares,
  voiceSnapshot,
  type VoiceField,
  type VoiceReply,
  type VoiceShare,
} from "@/lib/voice";

/** One edit the founder can still take back. */
interface Edit { key: string; label: string; kind: VoiceField["kind"]; before: string; after: string }
/** The share link for the document on screen. It only goes on when the founder agrees. */
type Link = { is: "off"; problem?: string } | { is: "working" } | { is: "on"; url: string };
type Job = { type: "save" | "undo"; edits: Edit[] };

type Screen =
  | { is: "idle" }
  | { is: "thinking"; said: string }
  | { is: "change"; said: string; say: string; edits: Edit[] }
  | { is: "saved"; edits: Edit[] }
  | { is: "reply"; said: string; reply: Extract<VoiceReply, { kind: "answer" | "share" | "open" | "unclear" }> };

const YES = /^(yes|yeah|yep|save|save it|save that|ok|okay|correct|that's right|looks good)[.!]?$/i;
const NO = /^(no|nope|cancel|stop|don't save|leave it|that's wrong)[.!]?$/i;

export default function TalkPage() {
  const { ws, update, refresh, ready, isPro, config, openUpgrade, consumeExport, businesses } = useWorkspace();
  const { say: toast } = usePartner();
  const [screen, setScreen] = useState<Screen>({ is: "idle" });
  const [text, setText] = useState("");
  const [undo, setUndo] = useState<Edit[] | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [link, setLink] = useState<Link>({ is: "off" });
  const box = useRef<HTMLTextAreaElement>(null);
  const turn = useRef(0);
  const speech = useSpeech((said) => void handle(said));

  const busy = screen.is === "thinking" || !!job;
  const aiOn = config.ai;
  const shares = voiceShares(ws, config.accounts);
  const reply = screen.is === "reply" ? screen.reply : null;
  const doc = reply?.kind === "share" ? shares.find((s) => s.key === reply.shareKey) : undefined;

  const unclear = (said: string, say: string) => setScreen({ is: "reply", said, reply: { kind: "unclear", say } });

  function show(said: string, reply: VoiceReply) {
    if (reply.kind === "undo") {
      if (undo) return void run({ type: "undo", edits: undo });
      return unclear(said, "There's nothing to undo.");
    }
    setLink({ is: "off" });
    if (reply.kind !== "change") return setScreen({ is: "reply", said, reply });
    const now = new Map(voiceFields(ws).map((f) => [f.key, f]));
    const edits = reply.changes.flatMap((c) => {
      const f = now.get(c.key);
      return f && !f.long && f.value !== c.value ? [{ key: f.key, label: f.label, kind: f.kind, before: f.value, after: c.value }] : [];
    });
    if (!edits.length) return unclear(said, "It already says that, so there's nothing to change.");
    setScreen({ is: "change", said, say: reply.say, edits });
  }

  async function handle(raw: string) {
    const said = raw.trim().slice(0, 1500);
    if (!said || busy) return;
    window.speechSynthesis?.cancel();
    speech.clearProblem();
    setText("");
    box.current?.blur();
    if (screen.is === "change" && YES.test(said)) return void run({ type: "save", edits: screen.edits });
    if (screen.is === "change" && NO.test(said)) return setScreen({ is: "idle" });
    // Only where the card asks about a link and nothing else, so "yes" can't mean anything different.
    if (doc?.link && !doc.text && link.is === "off") {
      if (YES.test(said)) return void switchLink(doc, true);
      if (NO.test(said)) return setScreen({ is: "idle" });
    }

    const quick = rulesReply(said, ws, { isPro, aiOn, links: config.accounts });
    if (quick) return show(said, quick);
    if (!aiOn) return unclear(said, "I can't do that by voice yet. Try \u201cwhat should I do next\u201d or \u201cshare my one-line description\u201d.");

    const mine = ++turn.current;
    setScreen({ is: "thinking", said });
    try {
      const r = await fetch("/api/ai/voice", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ said, intake: ws.intake, fields: fieldsForClaude(ws), shares: shares.map(({ key, label }) => ({ key, label })), snapshot: voiceSnapshot(ws, isPro) }),
      });
      const data = (await r.json().catch(() => ({}))) as { reply?: VoiceReply; error?: string; upgrade?: boolean };
      if (mine !== turn.current) return;
      if (data.reply) return show(said, data.reply);
      if (data.upgrade) openUpgrade(data.error);
      unclear(said, data.error ?? "I couldn't work that out just now. Try again in a moment.");
    } catch {
      if (mine === turn.current) unclear(said, "I can't reach the server. Check your connection and say it again.");
    }
  }

  async function switchLink(d: VoiceShare, on: boolean) {
    if (!d.link) return;
    const mine = turn.current;
    setLink({ is: "working" });
    let next: Link;
    try {
      // The link shows what's saved, so save anything that isn't yet.
      await refresh();
      const { url } = await setDocumentShare(d.link, on);
      next = url ? { is: "on", url } : { is: "off" };
      if (!on) toast("The link is off. It no longer opens for anyone.");
    } catch (e) {
      next = { is: "off", problem: e instanceof Error ? e.message : "The link didn't change. Try again." };
    }
    if (mine === turn.current) setLink(next);
  }

  /** Fetches the newest copy first: this phone may have been asleep while the founder worked on a laptop. */
  async function run(next: Job) {
    await refresh().catch(() => {});
    setJob(next);
  }
  // Runs once the newest copy is in place, and never overwrites wording that changed in the meantime.
  useEffect(() => {
    if (!job) return;
    setJob(null);
    const now = new Map(voiceFields(ws).map((f) => [f.key, f.value]));
    const [from, to] = job.type === "save" ? (["before", "after"] as const) : (["after", "before"] as const);
    if (job.edits.some((e) => now.get(e.key) !== e[from])) {
      setUndo(null);
      setScreen({ is: "reply", said: "", reply: { kind: "unclear", say: "That text was changed on another device a moment ago, so I haven't saved your change. Say it again if you still want it." } });
      return;
    }
    update((w) => job.edits.reduce((acc, e) => setVoiceField(acc, e.key, e[to]), w));
    if (job.type === "save") {
      setUndo(job.edits);
      setScreen({ is: "saved", edits: job.edits });
    } else {
      setUndo(null);
      setScreen({ is: "idle" });
      toast("Change undone. The earlier wording is back.");
    }
  }, [job, ws, update, toast]);

  function tapMic() {
    if (speech.listening) return speech.stop();
    if (busy) return;
    window.speechSynthesis?.cancel();
    if (speech.mode === "browser") return speech.start();
    box.current?.focus();
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void handle(text);
  };

  const several = businesses.length > 1;
  const quickAsks = asks(ws.briefing !== null, shares.map((s) => s.key), aiOn);

  return (
    <div className="mx-auto flex h-dvh max-w-md flex-col">
      <header className="flex items-center justify-between px-5 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Logo href="/workspace" compact={several} />
          {several && <BusinessSwitcher />}
        </div>
        <NextLink href="/workspace" className="-mr-2 shrink-0 px-2 py-2.5 text-[13px] text-ink-400 hover:text-ink">Full workspace</NextLink>
      </header>

      <main className="flex flex-1 flex-col overflow-y-auto px-5 pb-4" aria-live="polite">
        {speech.listening ? (
          <div className="my-auto py-6 text-center">
            <p className="text-[13px] font-medium text-mint-700">Listening</p>
            <p className="mt-3 font-display text-2xl font-medium leading-snug tracking-tight">{speech.heard || "Go ahead."}</p>
          </div>
        ) : screen.is === "idle" ? (
          <div className="my-auto space-y-6 py-4">
            <h1 className="anim-rise font-display text-[30px] font-semibold leading-[1.12] tracking-tighter2">
              {ws.intake.founderName ? `${ws.intake.founderName.trim().split(/\s+/)[0]}, what` : "What"} do you want to change, find or share?
            </h1>
            <div className="anim-rise flex flex-col items-start gap-2" style={{ animationDelay: "80ms" }}>
              {quickAsks.map((q) => (
                <button key={q} type="button" disabled={!ready} onClick={() => void handle(q)} className="rounded-2xl border border-ink-200 bg-white px-4 py-3 text-left text-[15px] text-ink active:bg-ink-50">
                  {q}
                </button>
              ))}
            </div>
            <InstallCard />
          </div>
        ) : (
          <div className="my-auto space-y-4 py-4">
            {"said" in screen && screen.said && (
              <button type="button" onClick={() => { setText(screen.said); box.current?.focus(); }} className="ml-auto block max-w-[88%] rounded-2xl rounded-br-md bg-ink-50 px-4 py-2.5 text-left text-[14px] leading-relaxed text-ink-600">
                {screen.said}
                {screen.is !== "thinking" && <span className="mt-1 block text-xs text-ink-400">Misheard? Tap to fix.</span>}
              </button>
            )}
            {screen.is === "thinking" && (
              <div className="flex items-center gap-3 text-[15px] text-ink-600" role="status"><PartnerMark size={32} state="thinking" /> One moment…</div>
            )}
            {screen.is === "change" && <ChangeCard say={screen.say} edits={screen.edits} busy={!!job} onSave={() => void run({ type: "save", edits: screen.edits })} onCancel={() => setScreen({ is: "idle" })} />}
            {screen.is === "saved" && (
              <div className="card anim-rise-sm p-5">
                <div className="flex items-center gap-3"><PartnerMark size={32} state="cheer" /><p className="font-display text-xl font-semibold tracking-tight">Saved.</p></div>
                {screen.edits.map((e) => (
                  <p key={e.key} className="mt-3 text-[14px] leading-relaxed text-ink-600"><span className="font-medium text-ink">{e.label}:</span> <span className="line-clamp-3 whitespace-pre-line">{showValue(e, e.after)}</span></p>
                ))}
                <button type="button" className="btn-ghost mt-4 w-full !py-3" onClick={() => void run({ type: "undo", edits: screen.edits })}>Undo</button>
              </div>
            )}
            {screen.is === "reply" && <ReplyCard reply={screen.reply} doc={doc} link={link} onLink={switchLink} consumeExport={consumeExport} toast={toast} />}
            <button type="button" className="px-1 py-2 text-[13px] text-ink-400 underline-offset-2 hover:underline" onClick={() => { turn.current++; setScreen({ is: "idle" }); }}>
              {screen.is === "thinking" ? "Cancel" : "Start again"}
            </button>
          </div>
        )}
      </main>

      <div className="border-t border-ink-100 bg-white px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-4">
        {speech.problem && !speech.listening && <p role="alert" className="mb-3 text-center text-[13px] text-red-600">{speech.problem}</p>}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={tapMic}
            disabled={!ready || busy || !speech.mode}
            aria-label={speech.listening ? "Stop and use what I said" : speech.mode === "keyboard" ? "Speak with your keyboard's microphone" : "Tap to talk"}
            className={`relative grid h-20 w-20 place-items-center rounded-full text-white shadow-lift transition active:scale-95 disabled:opacity-40 ${speech.listening ? "bg-mint" : "bg-ink"}`}
          >
            {speech.listening && <span className="absolute inset-0 rounded-full bg-mint/40" style={{ animation: "halo 1.6s var(--ease-climb) infinite" }} />}
            {speech.listening ? (
              <svg viewBox="0 0 24 24" className="relative h-7 w-7" fill="currentColor" aria-hidden><rect x="6" y="6" width="12" height="12" rx="2.5" /></svg>
            ) : (
              <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
            )}
          </button>
        </div>
        <p className="mt-2.5 text-center text-[13px] text-ink-400">
          {speech.listening ? "Tap when you're done" : speech.mode === "keyboard" ? "Tap, then use the microphone on your keyboard" : "Tap and talk"}
        </p>
        <form onSubmit={submit} className="mt-3 flex items-end gap-2">
          <label htmlFor="talk-text" className="sr-only">Or type what you need</label>
          {/* A plain box, not SpeakArea: the big microphone above is already the way to speak here.
              16px text: anything smaller makes iPhones zoom in. */}
          <textarea
            id="talk-text"
            ref={box}
            rows={text.length > 80 ? 4 : text.length > 34 ? 2 : 1}
            className="input !rounded-2xl !py-2.5 !text-[16px] resize-none"
            placeholder="Or type it"
            enterKeyHint="send"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void handle(text);
              }
            }}
          />
          <button type="submit" className="btn-primary h-[46px] shrink-0" disabled={!text.trim() || busy || !ready}>Go</button>
        </form>
      </div>
    </div>
  );
}

/** Things to tap that show what can be said, picked from what this founder has. */
function asks(planned: boolean, shares: string[], ai: boolean): string[] {
  if (!planned) return ["What should I do next?", "Change the amount I'm raising to 80 thousand"];
  return [
    "What should I do next?",
    "When are my deadlines?",
    shares.includes("summary") ? "Share my summary" : shares.includes("oneliner") ? "Share my one-line description" : "Show my funding matches",
    ai ? "What are my results so far?" : "Change the amount I'm raising to 80 thousand",
  ];
}

function ChangeCard({ say, edits, busy, onSave, onCancel }: { say: string; edits: Edit[]; busy: boolean; onSave: () => void; onCancel: () => void }) {
  const numbers = [...new Set(edits.flatMap((e) => newNumbers(showValue(e, e.before), showValue(e, e.after))))];
  return (
    <div className="card anim-rise-sm p-5">
      <p className="text-[15px] leading-relaxed text-ink">{say || "Check the change below before you save it."}</p>
      {edits.map((e) => (
        <div key={e.key} className="mt-4 border-t border-ink-100 pt-4">
          <p className="text-[13px] font-medium text-ink">{e.label}</p>
          <p className="mt-2 text-xs text-ink-400">Now</p>
          <p className="line-clamp-4 whitespace-pre-line text-[14px] leading-relaxed text-ink-400">{showValue(e, e.before) || "Empty"}</p>
          <p className="mt-2 text-xs text-mint-700">New</p>
          <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink">{showValue(e, e.after)}</p>
        </div>
      ))}
      {/* Stays in view however long the change is, so Save is never hidden below it. */}
      <div className="sticky -bottom-4 -mx-5 -mb-5 mt-4 rounded-b-2xl border-t border-ink-100 bg-white p-5 pt-4">
      {numbers.length > 0 && (
        <p className="mb-4 rounded-xl bg-mint-50 px-4 py-3 text-[14px] text-ink">
          Check the new {numbers.length > 1 ? "numbers" : "number"}: <strong className="font-semibold">{numbers.join(", ")}</strong>
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn-ghost !py-3" onClick={onCancel} disabled={busy}>Don&apos;t save</button>
        <button type="button" className="btn-primary !py-3" onClick={onSave} disabled={busy}>Save</button>
      </div>
      </div>
    </div>
  );
}

function ReplyCard({ reply, doc, link, onLink, consumeExport, toast }: { reply: Extract<Screen, { is: "reply" }>["reply"]; doc?: VoiceShare; link: Link; onLink: (d: VoiceShare, on: boolean) => void; consumeExport: () => boolean; toast: (t: string) => void }) {
  const page = reply.kind === "open" ? VOICE_PAGES.find((p) => p.href === reply.href) : undefined;
  const lines = reply.kind === "answer" ? reply.lines ?? [] : [];
  const gaps = doc?.gaps ?? 0;
  const aloud = [reply.say, ...(doc?.text ? [doc.text] : lines)].join(". ");

  async function share(copy: boolean) {
    if (!doc || (doc.counts && !consumeExport())) return;
    if (!copy && navigator.share) {
      // Closing the share sheet without choosing anything throws; that's not a problem to report.
      return void navigator.share({ title: doc.label, text: doc.text }).catch(() => {});
    }
    await copyText(doc.text);
  }
  const copyText = (text: string) => navigator.clipboard.writeText(text).then(() => toast("Copied. Paste it into an email or message."), () => toast("I couldn't copy that. Press and hold the text instead."));
  async function sendLink(url: string) {
    if (!doc || !navigator.share) return copyText(url);
    return navigator.share({ title: doc.label, url }).catch(() => {});
  }

  return (
    <div className="card anim-rise-sm p-5">
      <p className="whitespace-pre-line text-[16px] leading-relaxed text-ink">{reply.say}</p>
      {lines.length > 0 && (
        <ul className="mt-3 space-y-2 text-[15px] leading-relaxed text-ink-600">
          {lines.map((l) => <li key={l} className="border-t border-ink-100 pt-2">{l}</li>)}
        </ul>
      )}
      {doc && (
        <>
          {doc.text && <p className="mt-4 max-h-[38dvh] overflow-y-auto whitespace-pre-line rounded-xl bg-ink-50 p-4 text-[14px] leading-relaxed text-ink-600">{doc.text}</p>}
          {gaps > 0 && <p className="mt-3 text-[13px] text-red-600">{gaps === 1 ? "There's 1 gap in [brackets]" : `There are ${gaps} gaps in [brackets]`} to fill before you share your {doc.label.toLowerCase()}.</p>}
          {doc.text && <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" className="btn-ghost !py-3" onClick={() => void share(true)}>Copy</button>
            <button type="button" className="btn-primary !py-3" onClick={() => void share(false)}>Share</button>
          </div>}
          {doc.link && <LinkPart doc={doc} link={link} onLink={onLink} onSend={sendLink} onCopy={copyText} />}
        </>
      )}
      {page && <NextLink href={page.href} className="btn-primary mt-4 w-full !py-3">Open {page.label}</NextLink>}
      {reply.kind !== "unclear" && reply.kind !== "open" && <ReadAloud text={aloud} />}
    </div>
  );
}

/** A web link to one document. Switching it on makes that document public to whoever has the link, so it always asks. */
function LinkPart({ doc, link, onLink, onSend, onCopy }: { doc: VoiceShare; link: Link; onLink: (d: VoiceShare, on: boolean) => void; onSend: (url: string) => Promise<void>; onCopy: (url: string) => Promise<void> }) {
  const name = doc.label.toLowerCase();
  if (link.is === "on")
    return (
      <div className="mt-4 rounded-xl bg-mint-50 p-4">
        <p className="text-[14px] font-medium text-ink">The link to your {name} is on.</p>
        <p className="mt-1 break-all text-[13px] text-ink-600">{link.url}</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" className="btn-ghost !py-3" onClick={() => void onCopy(link.url)}>Copy link</button>
          <button type="button" className="btn-primary !py-3" onClick={() => void onSend(link.url)}>Send link</button>
        </div>
        <button type="button" className="btn-link mt-3 py-1 text-[13px]" onClick={() => onLink(doc, false)}>Switch the link off</button>
      </div>
    );
  return (
    <div className="mt-4 border-t border-ink-100 pt-4">
      <p className="text-[14px] leading-relaxed text-ink-600">Anyone who has the link can open your {name}, until you switch the link off here or in Documents.</p>
      {link.is === "off" && link.problem && <p role="alert" className="mt-2 text-[13px] text-red-600">{link.problem}</p>}
      <button type="button" className={`${doc.text ? "btn-ghost" : "btn-primary"} mt-3 w-full !py-3`} disabled={link.is === "working"} onClick={() => onLink(doc, true)}>{link.is === "working" ? "One moment…" : `Switch on a link to your ${name}`}</button>
    </div>
  );
}

/** Uses the phone's own voice, so it's free and works offline. */
function ReadAloud({ text }: { text: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);
  if (typeof window === "undefined" || !window.speechSynthesis) return null;
  const tap = () => {
    window.speechSynthesis.cancel();
    if (on) return setOn(false);
    const u = new SpeechSynthesisUtterance(text.replace(/[[\]]/g, ""));
    u.lang = "en-GB";
    u.onend = u.onerror = () => setOn(false);
    setOn(true);
    window.speechSynthesis.speak(u);
  };
  return <button type="button" onClick={tap} className="btn-link mt-4 py-1 text-[14px]">{on ? "Stop reading" : "Read it to me"}</button>;
}
