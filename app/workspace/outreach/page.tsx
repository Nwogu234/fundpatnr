"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePartner } from "@/components/partner";
import { useResearchList } from "@/components/research";
import { CopyButton, EmptyState, HowItWorks, Loading, PageHeader } from "@/components/ui";
import { contactUrl, EMAIL_RE, reachOf, splitOutreach } from "@/lib/reach";
import { researchHref } from "@/lib/research";
import { useWorkspace } from "@/lib/store";
import { draftForTarget, TEMPLATES, unfilled } from "@/lib/templates";
import { draftMessage } from "@/lib/write-to";
import type { OutreachItem, OutreachReply, OutreachStatus, ReplyLabel, Target } from "@/lib/types";

const REPLY_LABEL: Record<ReplyLabel, string> = {
  interested: "Interested",
  meeting: "Wants to meet",
  question: "Has a question",
  not_now: "Not now",
  pass: "Passed",
  opt_out: "Asked not to be contacted",
  auto_reply: "Auto-reply",
  other: "Replied",
};

const FOLLOW_UP_DAYS = 7;
const DAY = 86_400_000;

type Mailer = "gmail" | "outlook" | "mailto";
type Group = "replied" | "todo" | "waiting" | "closed";

/** Whose move it is: that decides where a message sits on the page. */
function groupOf(o: OutreachItem): Group {
  if (o.status === "Reply / Meeting") return o.reply?.label === "pass" || o.reply?.label === "opt_out" ? "closed" : "replied";
  return o.status === "Sent / Applied" ? "waiting" : "todo";
}

/** What's left to do before a message can go. */
function checks(o: OutreachItem) {
  const gaps = unfilled(`${o.subject}\n${o.body}`);
  const problems: string[] = [];
  if (reachOf(o) === "email" && !EMAIL_RE.test(o.contact.trim())) problems.push("add their email address");
  if (gaps.length) problems.push(`fill ${gaps.length} gap${gaps.length > 1 ? "s" : ""}`);
  if (o.body.trim().length < 40) problems.push("write a bit more");
  return { ready: problems.length === 0, problems, gaps };
}

// A sent message can't be edited, so its last change is when it went out.
const daysSince = (o: OutreachItem) => Math.max(0, Math.floor((Date.now() - new Date(o.updatedAt).getTime()) / DAY));
const ago = (n: number) => (n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`);

const GROUPS: { id: Group; title: string; hint: string }[] = [
  { id: "replied", title: "They replied", hint: "Answer these first, from your own inbox." },
  { id: "todo", title: "Your turn", hint: "Check each message, then send it." },
  { id: "waiting", title: "Waiting to hear back", hint: "Nothing to do yet, unless I say so." },
  { id: "closed", title: "Closed", hint: "They said no. That's useful too: it frees you up for the next one." },
];

export default function OutreachPage() {
  const { ws, update, ready, config } = useWorkspace();
  const { celebrate, say } = usePartner();
  const [openId, setOpenId] = useState<string | null>(null);
  const [replyAddr, setReplyAddr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!config.accounts) return;
    fetch("/api/outreach/reply", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { address?: string | null } | null) => setReplyAddr(d?.address ?? null))
      .catch(() => {});
  }, [config.accounts]);

  if (!ready) return <Loading />;

  const { people, forms } = splitOutreach(ws);
  const by = (g: Group) => people.filter((o) => groupOf(o) === g);
  const replied = by("replied").length;
  const todo = by("todo");
  const nudges = by("waiting").filter((o) => daysSince(o) >= FOLLOW_UP_DAYS).length;
  const readyToSend = todo.filter((o) => o.status === "Draft" && checks(o).ready).length;
  const note =
    replied > 0
      ? <>{replied === 1 ? "Someone has" : `${replied} people have`} replied. Answer within a day and suggest two times to talk.</>
      : readyToSend > 0
        ? <>{readyToSend === 1 ? "One message is" : `${readyToSend} messages are`} ready. Read {readyToSend === 1 ? "it" : "each one"} out loud once, then send.</>
        : todo.length > 0
          ? <>Your messages have a few [brackets] for things only you know, like a real number. Open one, fill them in, and it&apos;s ready to send.</>
          : nudges > 0
            ? <>{nudges === 1 ? "One person hasn't" : `${nudges} people haven't`} answered in a week. One polite follow-up is normal.</>
            : people.length > 0
              ? <>Nothing for you to do here right now. While you wait, write to someone else from <Link href="/workspace/scout" className="underline underline-offset-2">Who fits</Link>.</>
              : null;

  const patch = (id: string, p: Partial<OutreachItem>) =>
    update((w) => ({ ...w, outreach: w.outreach.map((o) => (o.id === id ? { ...o, ...p, updatedAt: new Date().toISOString() } : o)) }));

  /** Replaces one item with the server's copy (status, reply), keeping it in sync. */
  const fromServer = (item: OutreachItem) => update((w) => ({ ...w, outreach: w.outreach.map((o) => (o.id === item.id ? item : o)) }));

  /** Opens the founder's own email with the draft filled in and, when tracking is on, a hidden Bcc to FundPatnr. */
  async function sendFrom(o: OutreachItem, via: Mailer) {
    // Open the tab straight away, so the browser doesn't treat it as a pop-up.
    const tab = via === "mailto" ? null : window.open("about:blank", "_blank");
    setBusyId(o.id);
    try {
      const res = await fetch("/api/outreach/compose", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ item: o }) });
      const data = (await res.json()) as { error?: string; tracked?: boolean; item?: { body: string; status: OutreachStatus }; links?: Record<Mailer, string> };
      if (!res.ok || !data.links) throw new Error(data.error || `HTTP ${res.status}`);
      const url = data.links[via];
      if (tab) tab.location.href = url;
      else window.location.href = url;
      patch(o.id, { body: data.item?.body ?? o.body, status: "Queued", lastError: undefined });
      say(
        data.tracked
          ? "It's open in your email. Press Send there. I'll see the hidden copy arrive and mark it as sent."
          : "It's open in your email. Press Send there, then come back and tell me it's gone.",
      );
    } catch (e) {
      tab?.close();
      patch(o.id, { lastError: e instanceof Error ? e.message : "Couldn't prepare the email" });
    } finally {
      setBusyId(null);
    }
  }

  async function log(o: OutreachItem, action: "reply" | "sent", text = "") {
    const done = (item: OutreachItem) => {
      if (action === "sent") return celebrate(`Sent to ${item.targetName}. Give it a week before you follow up.`);
      const r = item.reply;
      if (r?.label === "opt_out") say(`${o.targetName} asked not to be contacted. I've noted it, so I won't prepare another email to them.`);
      else if (r?.label === "pass") say(`${o.targetName} passed. It happens to everyone. On to the next one.`);
      else celebrate(r?.nextStep ? `${o.targetName} replied. ${r.nextStep}` : `${o.targetName} replied. Answer within a day.`, null, true);
    };
    // A draft's latest edits may not be saved on the server yet, so keep this browser's copy.
    if (!config.accounts || (action === "sent" && o.status === "Draft")) {
      patch(o.id, { status: action === "reply" ? "Reply / Meeting" : "Sent / Applied", lastError: undefined });
      done(o);
      return;
    }
    setBusyId(o.id);
    try {
      const res = await fetch("/api/outreach/reply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ itemId: o.id, action, text }) });
      const data = (await res.json()) as { item?: OutreachItem; error?: string };
      if (!res.ok || !data.item) throw new Error(data.error || `HTTP ${res.status}`);
      fromServer(data.item);
      done(data.item);
    } catch (e) {
      patch(o.id, { lastError: e instanceof Error ? e.message : "Couldn't save that" });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Outreach"
        title="Message investors"
        note={note}
        actions={people.length > 0 && <Link href="/workspace/scout" className="btn-ghost">Add someone</Link>}
      >
        For investors: angels, funds and networks. I write the first message, you send it from your own email, and this page shows who to chase and who replied. FundPatnr never sends anything for you.
      </PageHeader>

      <HowItWorks
        open={!people.some((o) => groupOf(o) !== "todo")}
        steps={[
          { title: "I write the message", body: "Pick someone in Who fits. I draft a short note on why them, and mark the gaps only you can fill." },
          { title: "You send it", body: "It opens in your own Gmail or Outlook, already filled in. If they don't list an email, I point you to their website or LinkedIn." },
          { title: "They reply to you", body: "Answers land in your normal inbox. Tell me what they said here and I'll track it and suggest your next step." },
        ]}
        expect="The goal is a short call, not money straight away. Many people won't answer, and that's normal. A good call leads to your pitch, and a good pitch can lead to an offer."
      />

      {forms.length > 0 && (
        <p className="mb-8 rounded-xl bg-mint-50 px-4 py-3 text-sm text-mint-700">
          {forms.length === 1 ? "The grant or programme you saved is" : `The ${forms.length} grants and programmes you saved are`} now in{" "}
          <Link href="/workspace/apply" className="font-medium underline underline-offset-2">Apply</Link>, with your drafts. Those need a form, not a message.
        </p>
      )}

      {people.length === 0 ? (
        <EmptyState
          title="Nobody to write to yet"
          body="Open Who fits, choose an investor and tap Write to them. Their message will be waiting here for you to check and send."
          action={<Link href="/workspace/scout" className="btn-primary">See who fits</Link>}
        />
      ) : (
        <div className="space-y-10">
          {GROUPS.map((g) => {
            const items = by(g.id);
            if (!items.length) return null;
            return (
              <section key={g.id} aria-labelledby={`group-${g.id}`}>
                <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
                  <h2 id={`group-${g.id}`} className="font-display text-xl font-semibold">{g.title} <span className="font-normal text-ink-400">{items.length}</span></h2>
                  <p className="text-sm text-ink-400">{g.hint}</p>
                </div>
                <ul className="space-y-3">
                  {items.map((o) => (
                    <MessageCard
                      key={o.id}
                      o={o}
                      target={ws.targets.find((t) => t.id === o.targetId)}
                      open={openId === o.id}
                      busy={busyId === o.id}
                      tracked={!!replyAddr}
                      onToggle={() => setOpenId(openId === o.id ? null : o.id)}
                      onPatch={(p) => patch(o.id, p)}
                      onSend={(via) => void sendFrom(o, via)}
                      onLog={(action, text) => void log(o, action, text)}
                      onRemove={() => {
                        update((w) => ({ ...w, outreach: w.outreach.filter((x) => x.id !== o.id) }));
                        say("Removed. You can write to them again from Who fits.");
                      }}
                    />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {replyAddr && people.some((o) => groupOf(o) !== "todo") && (
        <div className="mt-10 flex flex-wrap items-center gap-2 rounded-xl border border-ink-100 bg-white px-4 py-3 text-sm text-ink-600">
          <span>
            Quicker than pasting: forward any reply to <strong className="break-all font-medium text-ink">{replyAddr}</strong> and I&apos;ll sort it for you.
          </span>
          <CopyButton text={replyAddr} label="Copy address" />
        </div>
      )}
    </div>
  );
}

/** One line on where this message stands, and the one thing to do about it. */
function statusOf(o: OutreachItem): { line: string; cta: string; urgent: boolean } {
  const group = groupOf(o);
  if (group === "replied") return { line: o.reply ? REPLY_LABEL[o.reply.label] : "Replied", cta: "See next step", urgent: true };
  if (group === "closed") return { line: o.reply ? REPLY_LABEL[o.reply.label] : "Closed", cta: "Open", urgent: false };
  if (group === "waiting") {
    const n = daysSince(o);
    return n >= FOLLOW_UP_DAYS
      ? { line: `Sent ${ago(n)}, no reply yet`, cta: "Follow up", urgent: true }
      : { line: `Sent ${ago(n)}. Follow up in ${FOLLOW_UP_DAYS - n} day${FOLLOW_UP_DAYS - n === 1 ? "" : "s"} if it's quiet`, cta: "They replied", urgent: false };
  }
  if (o.status === "Queued") return { line: "Opened in your email. Did you press Send?", cta: "Yes or no", urgent: true };
  const c = checks(o);
  return c.ready ? { line: "Ready to send", cta: "Check and send", urgent: true } : { line: `Before you send: ${c.problems.join(", ")}`, cta: "Finish it", urgent: true };
}

function MessageCard({ o, target, open, busy, tracked, onToggle, onPatch, onSend, onLog, onRemove }: {
  o: OutreachItem; target?: Target; open: boolean; busy: boolean; tracked: boolean;
  onToggle: () => void; onPatch: (p: Partial<OutreachItem>) => void; onSend: (via: Mailer) => void; onLog: (action: "reply" | "sent", text?: string) => void; onRemove: () => void;
}) {
  const s = statusOf(o);
  const group = groupOf(o);
  return (
    <li className={`card overflow-hidden transition-shadow ${open ? "shadow-lift" : ""} ${group === "replied" ? "border-mint" : ""}`}>
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0">
          <p className="truncate font-display text-lg font-semibold">{o.targetName}</p>
          {o.targetOrg && <p className="truncate text-sm text-ink-400">{o.targetOrg}</p>}
          <p className={`mt-0.5 text-sm ${s.urgent ? "text-ink-600" : "text-ink-400"}`}>{s.line}</p>
        </div>
        <button className={`${!open && s.urgent ? "btn-primary" : "btn-ghost"} shrink-0 !py-2 text-[13px]`} onClick={onToggle} aria-expanded={open}>
          {open ? "Close" : s.cta}
        </button>
      </div>

      {o.lastError && <p className="border-t border-ink-100 bg-rose-50 px-5 py-2 text-sm text-rose-700">That didn&apos;t work: {o.lastError}</p>}

      {open && (
        <div className="anim-rise-sm border-t border-ink-100 bg-paper/60 p-4 sm:p-6">
          {o.status === "Draft" && <Composer o={o} target={target} busy={busy} tracked={tracked} onPatch={onPatch} onSend={onSend} onSent={() => onLog("sent")} />}

          {o.status === "Queued" && (
            <div>
              <p className="text-[15px] text-ink-600">
                {tracked ? "If you pressed Send, this moves to Waiting by itself soon after. If it doesn't, tell me:" : "Your email opened with the message filled in. Did it go?"}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn-primary !py-2 text-[13px]" disabled={busy} onClick={() => onLog("sent")}>Yes, I sent it</button>
                <button className="btn-ghost !py-2 text-[13px]" onClick={() => onPatch({ status: "Draft" })}>No, back to the message</button>
              </div>
            </div>
          )}

          {group === "waiting" && <Waiting o={o} target={target} busy={busy} onReply={(text) => onLog("reply", text)} />}
          {(group === "replied" || group === "closed") && <Replied reply={o.reply} closed={group === "closed"} />}

          {o.status !== "Draft" && (
            <details className="mt-5 text-sm">
              <summary className="cursor-pointer font-medium text-ink-600 hover:text-ink">Your message</summary>
              <p className="mt-3 whitespace-pre-wrap rounded-xl border border-ink-100 bg-white p-4 leading-relaxed text-ink-600">{o.body}</p>
            </details>
          )}

          <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 border-t border-ink-100 pt-4 text-xs text-ink-400">
            {(target?.sourceUrl) && <a href={target.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-ink">Where I found them ↗</a>}
            {group === "waiting" && <button className="underline underline-offset-2 hover:text-ink" onClick={() => onPatch({ status: "Draft" })}>I haven&apos;t sent this</button>}
            <button className="underline underline-offset-2 hover:text-ink" onClick={() => confirm(`Remove ${o.targetName}? This message will be deleted.`) && onRemove()}>Remove</button>
          </div>
        </div>
      )}
    </li>
  );
}

function StepTitle({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <h3 className="flex items-center gap-2.5 font-display text-lg font-semibold">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink-50 text-sm text-ink-600">{n}</span>
      {children}
    </h3>
  );
}

function Composer({ o, target, busy, tracked, onPatch, onSend, onSent }: { o: OutreachItem; target?: Target; busy: boolean; tracked: boolean; onPatch: (p: Partial<OutreachItem>) => void; onSend: (via: Mailer) => void; onSent: () => void }) {
  const { ws, config, isPro } = useWorkspace();
  const { say } = usePartner();
  const { list, loaded } = useResearchList();
  const research = list.find((r) => r.key === o.targetId && r.status === "ready");
  const [drafting, setDrafting] = useState(false);
  const c = checks(o);
  const reach = reachOf(o);
  const url = contactUrl(o.contact);
  const site = reach === "website" ? url : target?.sourceUrl ?? null;
  const [email, setEmail] = useState("");
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const subjectRef = useRef<HTMLInputElement>(null);
  const linkedinNote = o.channel === "Warm Intro / LinkedIn";
  // Saved before Outreach was for people only: a one-page memo with the web address on top.
  const oldMemo = /^PORTAL:/.test(o.body);

  function showGap(gap: string) {
    const el = o.body.includes(gap) ? bodyRef.current : subjectRef.current;
    if (!el) return;
    const at = el.value.indexOf(gap);
    el.focus();
    el.setSelectionRange(at, at + gap.length);
  }

  function rewrite() {
    if (!confirm("Swap this memo for a short first message? The memo will be replaced.")) return;
    const t = target ?? ({ name: o.targetName, org: o.targetOrg, kind: o.kind, channel: o.channel, contact: o.contact } as Target);
    onPatch(draftForTarget(ws.intake, ws.briefing, t));
  }

  async function rewriteWithResearch() {
    if (!target || !confirm("Write this message again using the research? Your current one will be replaced.")) return;
    setDrafting(true);
    const d = await draftMessage(ws, target);
    setDrafting(false);
    if (d) onPatch(d);
    else say("I couldn't rewrite it just now. Your message is untouched.");
  }

  return (
    <div>
      <StepTitle n={1}>Check the message</StepTitle>
      {config.ai && loaded && target && (
        <p className="mt-3 text-sm text-ink-600">
          {research ? (
            <>
              I&apos;ve researched this investor. <Link href={researchHref(o.targetId)} className="font-medium text-mint-700 underline-offset-2 hover:underline">See what I found</Link> or{" "}
              <button className="font-medium text-mint-700 underline-offset-2 hover:underline" disabled={drafting} onClick={() => void rewriteWithResearch()}>{drafting ? "rewriting…" : "rewrite this message using it"}</button>.
            </>
          ) : (
            <>Want a more personal message? <Link href={researchHref(o.targetId)} className="font-medium text-mint-700 underline-offset-2 hover:underline">Research this investor first</Link>{!isPro && " (Pro)"}, and I&apos;ll rewrite the message around what they look for.</>
          )}
        </p>
      )}
      {oldMemo && (
        <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          This one was written as a one-page memo, which is long for a first message.{" "}
          <button className="font-medium underline underline-offset-2" onClick={rewrite}>Swap it for a short message</button>
        </p>
      )}
      <div className="mt-4 space-y-3">
        {reach === "email" && (
          <label className="block text-sm">
            <span className="font-medium">To</span>
            <input className="input mt-1.5 text-sm" type="email" value={o.contact} onChange={(e) => onPatch({ contact: e.target.value, channel: "Direct Cold Email" })} placeholder="name@fund.com" />
          </label>
        )}
        {!linkedinNote && (
          <label className="block text-sm">
            <span className="font-medium">Subject</span>
            <input ref={subjectRef} className="input mt-1.5 text-sm" value={o.subject} onChange={(e) => onPatch({ subject: e.target.value })} />
          </label>
        )}
        <label className="block text-sm">
          <span className="font-medium">Message</span>
          <textarea ref={bodyRef} className="input mt-1.5 min-h-[260px] text-sm leading-relaxed" value={o.body} onChange={(e) => onPatch({ body: e.target.value })} />
        </label>
      </div>
      {c.gaps.length > 0 && (
        <div className="mt-3 rounded-xl bg-mint-50 p-3 text-sm">
          <p className="font-medium text-mint-700">Only you know {c.gaps.length === 1 ? "this" : "these"}. Tap one to jump to it, then type over it.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {c.gaps.map((g) => (
              <button key={g} className="rounded-lg bg-white px-2.5 py-1.5 text-left text-[13px] text-ink-600 ring-1 ring-ink-100 hover:text-ink" onClick={() => showGap(g)}>{g}</button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-8"><StepTitle n={2}>Send it yourself</StepTitle></div>
      {!c.ready && <p className="mt-3 text-sm font-medium text-amber-800">First: {c.problems.join(", ")}.</p>}

      {reach === "email" ? (
        <div className="mt-3">
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary !py-2 text-[13px]" disabled={!c.ready || busy} onClick={() => onSend("gmail")}>Open in Gmail</button>
            <button className="btn-ghost !py-2 text-[13px]" disabled={!c.ready || busy} onClick={() => onSend("outlook")}>Open in Outlook</button>
            <button className="btn-ghost !py-2 text-[13px]" disabled={!c.ready || busy} onClick={() => onSend("mailto")}>Another email app</button>
          </div>
          <p className="mt-3 max-w-2xl text-sm text-ink-400">
            It opens filled in, from your own address. Nothing goes until you press Send there.{" "}
            {tracked && "You'll see a FundPatnr address in the Bcc line: leave it in and I'll know it went. The person you're writing to can't see it. "}
            I add one line at the end so they can say no thanks.
          </p>
        </div>
      ) : (
        <div className="mt-3 space-y-4 text-sm">
          <p className="max-w-2xl text-[15px] text-ink-600">
            {reach === "linkedin"
              ? "Copy the message, open their LinkedIn, and paste it into a connection request."
              : reach === "website"
                ? "I don't have an email address for them. Copy the message, open their website, and look for a contact or pitch page to paste it into."
                : "I don't have a direct contact for them. Copy the message, then look them up on LinkedIn, or ask someone you both know for an introduction."}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={linkedinNote || reach === "linkedin" ? o.body : `${o.subject}\n\n${o.body}`} label="Copy message" className={c.ready ? "btn-primary" : "btn-ghost"} />
            {reach === "linkedin" && url && <a className="btn-ghost !px-3 !py-1.5 text-xs" href={url} target="_blank" rel="noopener noreferrer">Open their LinkedIn ↗</a>}
            {reach === "website" && site && <a className="btn-ghost !px-3 !py-1.5 text-xs" href={site} target="_blank" rel="noopener noreferrer">Open their website ↗</a>}
            {reach === "none" && <a className="btn-ghost !px-3 !py-1.5 text-xs" href={`https://www.linkedin.com/search/results/all/?keywords=${encodeURIComponent(o.targetName)}`} target="_blank" rel="noopener noreferrer">Search LinkedIn ↗</a>}
            <button className="btn-ghost !px-3 !py-1.5 text-xs" disabled={!c.ready} onClick={onSent}>I&apos;ve sent it</button>
          </div>
          <form
            className="max-w-md"
            onSubmit={(e) => {
              e.preventDefault();
              if (EMAIL_RE.test(email.trim())) onPatch({ contact: email.trim(), channel: "Direct Cold Email", ...(linkedinNote ? { subject: `${ws.intake.companyName || "Introduction"}: a quick question` } : {}) });
            }}
          >
            <label className="block">
              {research?.emails[0] && (
                <span className="mb-3 block rounded-xl bg-mint-50 px-4 py-3 text-mint-700">
                  They publish <strong className="break-all font-medium">{research.emails[0].email}</strong> on <a href={research.emails[0].url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">this page</a>.{" "}
                  <button type="button" className="font-medium underline underline-offset-2" onClick={() => onPatch({ contact: research.emails[0].email, channel: "Direct Cold Email" })}>Use it</button>
                </span>
              )}
              <span className="font-medium">Found an email address?</span>
              <span className="mt-1.5 flex gap-2">
                <input className="input !py-2 text-sm" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@fund.com" />
                <button className="btn-ghost shrink-0 !py-2 text-[13px]" disabled={!EMAIL_RE.test(email.trim())}>Use it</button>
              </span>
            </label>
          </form>
        </div>
      )}
    </div>
  );
}

function Waiting({ o, target, busy, onReply }: { o: OutreachItem; target?: Target; busy: boolean; onReply: (text: string) => void }) {
  const { ws } = useWorkspace();
  const [text, setText] = useState("");
  const due = daysSince(o) >= FOLLOW_UP_DAYS;
  const t = target ?? ({ name: o.targetName, org: o.targetOrg, kind: o.kind } as Target);
  const nudge = TEMPLATES.find((x) => x.id === "followup-nudge")!.render(ws.intake, ws.briefing, t);
  return (
    <div className="space-y-6">
      {due && (
        <div>
          <h3 className="font-display text-lg font-semibold">Send one follow-up</h3>
          <p className="mt-1 text-sm text-ink-600">Reply on top of your first message, so they see both. Fill the bracket with something new. If this gets no answer either, leave it there and write to someone else.</p>
          <p className="mt-3 whitespace-pre-wrap rounded-xl border border-ink-100 bg-white p-4 text-sm leading-relaxed text-ink-600">{nudge}</p>
          <div className="mt-2"><CopyButton text={nudge} label="Copy follow-up" /></div>
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); onReply(text); }}>
        <label className="block">
          <span className="font-display text-lg font-semibold">Did they reply?</span>
          <span className="mt-1 block text-sm text-ink-600">Paste what they said and I&apos;ll tell you what to do next. You can also leave it blank and just mark it.</span>
          <textarea className="input mt-3 min-h-[110px] text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder="Thanks for reaching out…" />
        </label>
        <button className="btn-primary mt-2 !py-2 text-[13px]" disabled={busy}>{busy ? "Reading it…" : "They replied"}</button>
      </form>
    </div>
  );
}

function Replied({ reply, closed }: { reply?: OutreachReply; closed: boolean }) {
  return (
    <div className="text-[15px]">
      {reply?.summary && <p className="text-ink-600"><strong className="font-medium text-ink">What they said:</strong> {reply.summary}</p>}
      <p className="mt-2 text-ink-600">
        <strong className="font-medium text-ink">What to do next:</strong>{" "}
        {reply?.nextStep || (closed ? "Thank them, then move on to the next person." : "Answer from your own inbox within a day. Suggest two times for a 20-minute call.")}
      </p>
      {!closed && (
        <p className="mt-2 text-ink-600">
          If they want to see more, send your one-page summary or deck from your <Link href="/workspace/pitch" className="underline underline-offset-2">Pitch pack</Link>.
        </p>
      )}
    </div>
  );
}
