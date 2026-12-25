"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePartner } from "@/components/partner";
import { useResearchList } from "@/components/research";
import { CopyButton, EmptyState, HowItWorks, Loading, PageHeader } from "@/components/ui";
import { SpeakArea, SpeakInput } from "@/components/SpeakField";
import { contactUrl, EMAIL_RE, reachOf, splitOutreach } from "@/lib/reach";
import { researchHref } from "@/lib/research";
import { useWorkspace } from "@/lib/store";
import { draftForTarget, TEMPLATES, unfilled } from "@/lib/templates";
import { draftMessage } from "@/lib/write-to";
import type { OutreachItem, OutreachReply, OutreachStatus, ReplyLabel, Target } from "@/lib/types";

const REPLY_LABEL: Record<ReplyLabel, string> = {
  interested: "Interested in your business",
  meeting: "Wants a meeting",
  question: "Asked you a question",
  not_now: "Not now",
  pass: "Said no",
  opt_out: "Asked not to be contacted",
  auto_reply: "Automatic reply",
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
  if (gaps.length) problems.push(`fill in ${gaps.length} missing detail${gaps.length > 1 ? "s" : ""}`);
  if (o.body.trim().length < 40) problems.push("make the message longer");
  return { ready: problems.length === 0, problems, gaps };
}

// A sent message can't be edited, so its last change is when it went out.
const daysSince = (o: OutreachItem) => Math.max(0, Math.floor((Date.now() - new Date(o.updatedAt).getTime()) / DAY));
const ago = (n: number) => (n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`);

const GROUPS: { id: Group; title: string; hint: string }[] = [
  { id: "replied", title: "Investors who replied", hint: "Answer these first, from your own email." },
  { id: "todo", title: "Messages to send", hint: "Check each message, then send it from your own email." },
  { id: "waiting", title: "Sent, no reply yet", hint: "I'll tell you when it's time to follow up." },
  { id: "closed", title: "Investors who said no", hint: "Nothing more to do with these." },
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
      ? <>{replied === 1 ? "One investor has" : `${replied} investors have`} replied to your message. Answer within a day and suggest two times for a call.</>
      : readyToSend > 0
        ? <>{readyToSend === 1 ? "One message is" : `${readyToSend} messages are`} ready to send. Read {readyToSend === 1 ? "it" : "each one"} first, then send {readyToSend === 1 ? "it" : "them"} from your own email.</>
        : todo.length > 0
          ? <>Your messages have missing details, shown in [square brackets], that only you know, like how many customers you have. Open a message and fill them in. Then you can send it.</>
          : nudges > 0
            ? <>{nudges === 1 ? "One investor hasn't" : `${nudges} investors haven't`} answered your message in a week. Send {nudges === 1 ? "them" : "each of them"} one short follow-up.</>
            : people.length > 0
              ? <>You have no messages to send or answer today. To write to another investor, choose one in <Link href="/workspace/scout" className="underline underline-offset-2">Funding matches</Link>.</>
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
          ? "Your message is open in your email. Press Send there. I'll get a hidden copy and mark the message as sent."
          : "Your message is open in your email. Press Send there, then come back here and press Yes, I sent it.",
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
      if (action === "sent") return celebrate(`Message to ${item.targetName} marked as sent. If they don't reply in a week, send one follow-up.`);
      const r = item.reply;
      if (r?.label === "opt_out") say(`${o.targetName} asked not to be contacted. I've noted it, so I won't prepare another email to them.`);
      else if (r?.label === "pass") say(`${o.targetName} said no. Next, write to another investor from Funding matches.`);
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
        actions={people.length > 0 && <Link href="/workspace/scout" className="btn-ghost">Choose another investor</Link>}
      >
        Investors are people and funds who give your business money in return for shares. I write a first message to each investor you choose. You send it from your own email. This page then shows who replied and who to follow up. FundPatnr never sends a message for you.
      </PageHeader>

      <HowItWorks
        open={!people.some((o) => groupOf(o) !== "todo")}
        steps={[
          { title: "I write the message", body: "Choose an investor in Funding matches. I write a short message saying why you're contacting them, and mark any details only you can fill in." },
          { title: "You send the message", body: "The message opens in your own Gmail or Outlook, already filled in, and you press Send. If the investor doesn't list an email address, I show you their website or LinkedIn instead." },
          { title: "The investor replies to you", body: "Replies arrive in your normal email inbox. Paste a reply here and I'll tell you what to do next." },
        ]}
        expect="You are asking each investor for a short call, not for money yet. Many investors won't answer. If a call goes well, they'll ask to see your pitch, and after that they may offer to invest."
      />

      {forms.length > 0 && (
        <p className="mb-8 rounded-xl bg-mint-50 px-4 py-3 text-sm text-mint-700">
          {forms.length === 1 ? "The grant or programme you saved is" : `The ${forms.length} grants and programmes you saved are`} now in{" "}
          <Link href="/workspace/apply" className="font-medium underline underline-offset-2">Apply</Link>, with your drafts. You get that money by filling in a form, not by sending a message.
        </p>
      )}

      {people.length === 0 ? (
        <EmptyState
          title="You haven't chosen any investors yet"
          body="Open Funding matches, choose an investor and tap Write to them. I'll write the message, and it will be on this page for you to check and send."
          action={<Link href="/workspace/scout" className="btn-primary">See my funding matches</Link>}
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
                        say("Message deleted. You can write to this investor again from Funding matches.");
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
            You can also forward an investor's reply to <strong className="break-all font-medium text-ink">{replyAddr}</strong> from your email. I&apos;ll add it to this page and tell you what to do next.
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
  if (group === "replied") return { line: o.reply ? REPLY_LABEL[o.reply.label] : "Replied", cta: "See what to do next", urgent: true };
  if (group === "closed") return { line: o.reply ? REPLY_LABEL[o.reply.label] : "Said no", cta: "Open message", urgent: false };
  if (group === "waiting") {
    const n = daysSince(o);
    return n >= FOLLOW_UP_DAYS
      ? { line: `Sent ${ago(n)}, no reply yet`, cta: "Send a follow-up", urgent: true }
      : { line: `Sent ${ago(n)}. Follow up in ${FOLLOW_UP_DAYS - n} day${FOLLOW_UP_DAYS - n === 1 ? "" : "s"} if they don't reply`, cta: "Add their reply", urgent: false };
  }
  if (o.status === "Queued") return { line: "The message opened in your email. Did you send it?", cta: "Say if you sent it", urgent: true };
  const c = checks(o);
  return c.ready ? { line: "Ready to send", cta: "Check and send", urgent: true } : { line: `Before you send: ${c.problems.join(", ")}`, cta: "Finish this message", urgent: true };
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
          {open ? "Close message" : s.cta}
        </button>
      </div>

      {o.lastError && <p className="border-t border-ink-100 bg-rose-50 px-5 py-2 text-sm text-rose-700">That didn&apos;t work: {o.lastError}</p>}

      {open && (
        <div className="anim-rise-sm border-t border-ink-100 bg-paper/60 p-4 sm:p-6">
          {o.status === "Draft" && <Composer o={o} target={target} busy={busy} tracked={tracked} onPatch={onPatch} onSend={onSend} onSent={() => onLog("sent")} />}

          {o.status === "Queued" && (
            <div>
              <p className="text-[15px] text-ink-600">
                {tracked ? "If you pressed Send, this message moves to \"Sent, no reply yet\" within a few minutes. If it doesn't move, tell me here:" : "Your email opened with the message filled in. Did you send it?"}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn-primary !py-2 text-[13px]" disabled={busy} onClick={() => onLog("sent")}>Yes, I sent it</button>
                <button className="btn-ghost !py-2 text-[13px]" onClick={() => onPatch({ status: "Draft" })}>No, go back to the message</button>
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
            {(target?.sourceUrl) && <a href={target.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-ink">See where I found this investor ↗</a>}
            {group === "waiting" && <button className="underline underline-offset-2 hover:text-ink" onClick={() => onPatch({ status: "Draft" })}>I haven&apos;t sent this message</button>}
            <button className="underline underline-offset-2 hover:text-ink" onClick={() => confirm(`Delete your message to ${o.targetName}?`) && onRemove()}>Delete this message</button>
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
    if (!confirm("Replace this long message with a short one? The long message will be deleted.")) return;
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
          This message is a full page long, which is too long for a first message.{" "}
          <button className="font-medium underline underline-offset-2" onClick={rewrite}>Replace it with a short message</button>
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
            <SpeakInput tidy ref={subjectRef} className="input text-sm" wrap="mt-1.5" value={o.subject} onChange={(e) => onPatch({ subject: e.target.value })} />
          </label>
        )}
        <label className="block text-sm">
          <span className="font-medium">Message</span>
          <SpeakArea ref={bodyRef} className="input min-h-[260px] text-sm leading-relaxed" wrap="mt-1.5" value={o.body} onChange={(e) => onPatch({ body: e.target.value })} />
        </label>
      </div>
      {c.gaps.length > 0 && (
        <div className="mt-3 rounded-xl bg-mint-50 p-3 text-sm">
          <p className="font-medium text-mint-700">{c.gaps.length === 1 ? "One detail is" : `${c.gaps.length} details are`} missing from your message. Tap {c.gaps.length === 1 ? "it" : "one"} below to find it in the message, then type the real detail over it.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {c.gaps.map((g) => (
              <button key={g} className="rounded-lg bg-white px-2.5 py-1.5 text-left text-[13px] text-ink-600 ring-1 ring-ink-100 hover:text-ink" onClick={() => showGap(g)}>{g}</button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-8"><StepTitle n={2}>Send the message from your own email or account</StepTitle></div>
      {!c.ready && <p className="mt-3 text-sm font-medium text-amber-800">Before you can send: {c.problems.join(", ")}.</p>}

      {reach === "email" ? (
        <div className="mt-3">
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary !py-2 text-[13px]" disabled={!c.ready || busy} onClick={() => onSend("gmail")}>Open in Gmail</button>
            <button className="btn-ghost !py-2 text-[13px]" disabled={!c.ready || busy} onClick={() => onSend("outlook")}>Open in Outlook</button>
            <button className="btn-ghost !py-2 text-[13px]" disabled={!c.ready || busy} onClick={() => onSend("mailto")}>Open in another email app</button>
          </div>
          <p className="mt-3 max-w-2xl text-sm text-ink-400">
            The message opens in your email, already filled in. It isn&apos;t sent until you press Send there.{" "}
            {tracked && "You'll see a FundPatnr address in the Bcc line: leave it there so I can mark the message as sent. The investor can't see it. "}
            I add one line at the end telling the investor how to ask for no more emails.
          </p>
        </div>
      ) : (
        <div className="mt-3 space-y-4 text-sm">
          <p className="max-w-2xl text-[15px] text-ink-600">
            {reach === "linkedin"
              ? "Copy the message, open this investor's LinkedIn page, and paste the message into a connection request."
              : reach === "website"
                ? "I don't have an email address for this investor. Copy the message, open their website, and paste it into their contact form."
                : "I don't have an email address or website for this investor. Copy the message, then find them on LinkedIn and paste it there."}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={linkedinNote || reach === "linkedin" ? o.body : `${o.subject}\n\n${o.body}`} label="Copy message" className={c.ready ? "btn-primary" : "btn-ghost"} />
            {reach === "linkedin" && url && <a className="btn-ghost !px-3 !py-1.5 text-xs" href={url} target="_blank" rel="noopener noreferrer">Open their LinkedIn ↗</a>}
            {reach === "website" && site && <a className="btn-ghost !px-3 !py-1.5 text-xs" href={site} target="_blank" rel="noopener noreferrer">Open their website ↗</a>}
            {reach === "none" && <a className="btn-ghost !px-3 !py-1.5 text-xs" href={`https://www.linkedin.com/search/results/all/?keywords=${encodeURIComponent(o.targetName)}`} target="_blank" rel="noopener noreferrer">Search LinkedIn ↗</a>}
            <button className="btn-ghost !px-3 !py-1.5 text-xs" disabled={!c.ready} onClick={onSent}>I&apos;ve sent this message</button>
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
              <span className="font-medium">Do you have this investor&apos;s email address? Add it to send by email instead.</span>
              <span className="mt-1.5 flex gap-2">
                <input className="input !py-2 text-sm" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@fund.com" />
                <button className="btn-ghost shrink-0 !py-2 text-[13px]" disabled={!EMAIL_RE.test(email.trim())}>Use this address</button>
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
          <p className="mt-1 text-sm text-ink-600">{o.targetName} hasn&apos;t answered in a week. In your email, open the message you sent, press Reply and paste this in. Replace the part in [square brackets] with news about your business. If they don&apos;t answer this one, don&apos;t write again.</p>
          <p className="mt-3 whitespace-pre-wrap rounded-xl border border-ink-100 bg-white p-4 text-sm leading-relaxed text-ink-600">{nudge}</p>
          <div className="mt-2"><CopyButton text={nudge} label="Copy follow-up" /></div>
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); onReply(text); }}>
        <label className="block">
          <span className="font-display text-lg font-semibold">Has {o.targetName} replied?</span>
          <span className="mt-1 block text-sm text-ink-600">Paste their reply here and I&apos;ll tell you what to do next. You can leave the box empty if you only want to mark that they replied.</span>
          <SpeakArea tidy={false} className="input min-h-[110px] text-sm" wrap="mt-3" value={text} onChange={(e) => setText(e.target.value)} placeholder="For example: Thanks for writing. Could you send your pitch deck?" />
        </label>
        <button className="btn-primary mt-2 !py-2 text-[13px]" disabled={busy}>{busy ? "Reading the reply…" : "Save their reply"}</button>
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
        {reply?.nextStep || (closed ? "Thank them, then write to another investor from Funding matches." : "Answer from your own email within a day. Suggest two times for a 20-minute call.")}
      </p>
      {!closed && (
        <p className="mt-2 text-ink-600">
          If they ask for more about your business, send your one-page summary or deck from your <Link href="/workspace/pitch" className="underline underline-offset-2">Pitch pack</Link>.
        </p>
      )}
    </div>
  );
}
