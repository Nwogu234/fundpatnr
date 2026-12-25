"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePartner } from "@/components/partner";
import { CopyButton, EmptyState, Loading, LockIcon, ModeBadge, PageHeader } from "@/components/ui";
import { SpeakArea, SpeakInput } from "@/components/SpeakField";
import { useWorkspace } from "@/lib/store";
import { unfilled } from "@/lib/templates";
import type { OutreachItem, OutreachReply, OutreachStatus, ReplyLabel } from "@/lib/types";

const PIPELINE: OutreachStatus[] = ["Draft", "Queued", "Sent / Applied", "Reply / Meeting"];
const STATUS_TONE: Record<OutreachStatus, string> = {
  Draft: "bg-ink-50 text-ink-600",
  Queued: "bg-white text-ink-600 ring-1 ring-ink-200",
  "Sent / Applied": "bg-mint-50 text-mint-700",
  "Reply / Meeting": "bg-mint text-white",
};

function readiness(o: OutreachItem) {
  const gaps = unfilled(`${o.subject}\n${o.body}`);
  const problems: string[] = [];
  if (!o.contact) problems.push("add who it goes to");
  if (gaps.length) problems.push(`fill ${gaps.length} gap${gaps.length > 1 ? "s" : ""}`);
  if (o.body.trim().length < 40) problems.push("write a bit more");
  return { ready: problems.length === 0, problems, gaps };
}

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

const isEmail = (o: OutreachItem) => o.channel === "Direct Cold Email" && o.kind !== "grant";

type Mailer = "gmail" | "outlook" | "mailto";

function canDispatch(o: OutreachItem) {
  return o.status === "Draft" && readiness(o).ready && (o.mode === "autopilot" || o.approved);
}

export default function OutreachPage() {
  const { ws, update, ready, isPro, openUpgrade, config } = useWorkspace();
  const [openId, setOpenId] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const { celebrate, say } = usePartner();
  const sendBtn = useRef<HTMLButtonElement>(null);
  const [replyAddr, setReplyAddr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [replyOpen, setReplyOpen] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");

  useEffect(() => {
    if (!config.accounts) return;
    fetch("/api/outreach/reply", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { address?: string | null } | null) => setReplyAddr(d?.address ?? null))
      .catch(() => {});
  }, [config.accounts]);

  if (!ready) return <Loading />;
  if (ws.outreach.length === 0)
    return (
      <EmptyState
        title="You haven't chosen any funders to contact yet"
        body="Choose a few in Funding matches and I'll draft the first message for each one: an email, a LinkedIn note or a grant application. You check it, then send."
        action={<Link href="/workspace/scout" className="btn-primary">See my funding matches</Link>}
      />
    );

  const items = ws.outreach;
  const eligible = items.filter(canDispatch);
  const counts = PIPELINE.map((s) => items.filter((o) => o.status === s).length);
  const withGaps = items.filter((o) => o.status === "Draft" && !readiness(o).ready).length;
  const waitingApproval = items.filter((o) => o.status === "Draft" && o.mode === "review" && readiness(o).ready && !o.approved).length;
  const note =
    counts[3] > 0
      ? <>You&apos;ve got {counts[3] === 1 ? "a reply" : `${counts[3]} replies`}. Answer within a day and suggest two times. Momentum matters more than polish now.</>
      : eligible.length > 0
        ? <>{eligible.length} ready to go. Send in the morning, Tuesday to Thursday, if you can: that&apos;s when inboxes are kindest.</>
        : waitingApproval > 0
          ? <>{waitingApproval} draft{waitingApproval > 1 ? "s are" : " is"} filled in and waiting for your tick. Read it once out loud, then tick Approved.</>
          : withGaps > 0
            ? <>Each draft has a few [brackets] for things only you know, like a real number or a name. Open one, fill them in, and it&apos;s ready.</>
            : counts[2] > 0
              ? <>All sent. If you hear nothing in 7 days, use the follow-up in your Pitch pack. One polite nudge is normal.</>
              : null;

  const patch = (id: string, p: Partial<OutreachItem>) =>
    update((w) => ({ ...w, outreach: w.outreach.map((o) => (o.id === id ? { ...o, ...p, updatedAt: new Date().toISOString() } : o)) }));

  /** Replaces one item with the server's copy (status, reply), keeping it in sync. */
  const fromServer = (item: OutreachItem) => update((w) => ({ ...w, outreach: w.outreach.map((o) => (o.id === item.id ? item : o)) }));

  /** Opens the founder's own email with the draft filled in and a hidden Bcc to FundPatnr. */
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
      patch(o.id, { body: data.item?.body ?? o.body, status: data.item?.status ?? o.status, lastError: undefined });
      say(
        data.tracked
          ? "It's open in your email. Press Send there and I'll move it to Sent as soon as the hidden copy reaches me. Leave the Bcc line as it is."
          : "It's open in your email. Press Send there, then tap \"I sent it\" so I can track it.",
      );
    } catch (e) {
      tab?.close();
      patch(o.id, { lastError: e instanceof Error ? e.message : "Couldn't prepare the email" });
    } finally {
      setBusyId(null);
    }
  }

  async function logReply(o: OutreachItem, action: "reply" | "sent", text = "") {
    if (!config.accounts) {
      if (action === "reply") patch(o.id, { status: "Reply / Meeting" });
      else patch(o.id, { status: "Sent / Applied" });
      return;
    }
    setBusyId(o.id);
    try {
      const res = await fetch("/api/outreach/reply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ itemId: o.id, action, text }) });
      const data = (await res.json()) as { item?: OutreachItem; error?: string };
      if (!res.ok || !data.item) throw new Error(data.error || `HTTP ${res.status}`);
      fromServer(data.item);
      if (action === "reply") {
        setReplyOpen(null);
        setReplyText("");
        const r = data.item.reply;
        if (r?.label === "opt_out") say(`${o.targetName} asked not to be contacted. I've noted it, so they won't be drafted again.`);
        else celebrate(r?.nextStep ? `${o.targetName} replied. ${r.nextStep}` : `${o.targetName} replied. That's the one that matters. Answer within a day.`, null, true);
      }
    } catch (e) {
      patch(o.id, { lastError: e instanceof Error ? e.message : "Couldn't save that" });
    } finally {
      setBusyId(null);
    }
  }

  async function launch() {
    if (!isPro) {
      openUpgrade("Sending from FundPatnr is part of Pro. Your drafts are saved, so you can still copy them and send by hand.");
      return;
    }
    if (eligible.length === 0) return;
    setLaunching(true);
    setResult(null);
    const ids = new Set(eligible.map((o) => o.id));
    update((w) => ({ ...w, outreach: w.outreach.map((o) => (ids.has(o.id) ? { ...o, status: "Queued", lastError: undefined } : o)) }));
    try {
      const res = await fetch("/api/outreach", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId: ws.id,
          plan: ws.plan,
          founder: { name: ws.intake.founderName, company: ws.intake.companyName },
          items: eligible,
        }),
      });
      const data = (await res.json()) as { source?: string; results?: { id: string; status: OutreachStatus; error?: string }[]; error?: string };
      if (!res.ok || !data.results) throw new Error(data.error || `HTTP ${res.status}`);
      const map = new Map(data.results.map((r) => [r.id, r]));
      const now = new Date().toISOString();
      update((w) => ({
        ...w,
        outreach: w.outreach.map((o) => {
          const r = map.get(o.id);
          return r ? { ...o, status: r.status, lastError: r.error, updatedAt: now } : o;
        }),
      }));
      const failed = data.results.filter((r) => r.error).length;
      const firstError = data.results.find((r) => r.error)?.error;
      setResult(
        data.source === "live" && failed === data.results.length
          ? `Nothing went out (${firstError}). Your drafts are back and ready to try again.`
          : data.source === "live"
          ? `Sent ${data.results.length - failed} to your sending service${failed ? `. ${failed} came back as drafts to try again` : ""}.`
          : `Demo: ${data.results.length} marked as sent, but nothing left FundPatnr. Connect a sending service (OUTREACH_WEBHOOK_URL) to send for real.`,
      );
      const ok = data.results.length - failed;
      if (ok > 0)
        celebrate(
          data.source === "live"
            ? `${ok} on their way. That's the hard part done. I'll remind you to follow up in a week.`
            : `${ok} marked as sent (demo). In the real thing, that's the hard part done.`,
          sendBtn.current,
          true,
        );
    } catch (e) {
      update((w) => ({ ...w, outreach: w.outreach.map((o) => (ids.has(o.id) ? { ...o, status: "Draft", lastError: e instanceof Error ? e.message : "Failed" } : o)) }));
      setResult("Nothing was sent. Your drafts are safe. Try again.");
    } finally {
      setLaunching(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Outreach"
        title="Send your messages and track replies"
        note={note}
        actions={
          <button ref={sendBtn} className="btn-primary" onClick={launch} disabled={launching || (isPro && eligible.length === 0)}>
            {!isPro && <LockIcon />}
            {launching ? "Sending…" : `Send ${eligible.length ? `${eligible.length} ready` : "ready drafts"}`}
          </button>
        }
      >
        Open a draft to edit it. Leave it on <strong className="font-medium text-ink">Review</strong> and tick Approved when you're happy, or switch to <strong className="font-medium text-ink">Auto-Pilot</strong> and it goes as soon as it has no gaps.
        <div className="mt-3">
          <ModeBadge live={config.outreachLive} liveLabel="Sending service connected" demoLabel="Demo: nothing is really sent" />
        </div>
        {replyAddr && (
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-paper px-4 py-3 text-sm text-ink-600">
            <span>
              Got a reply? Forward it to <strong className="font-medium text-ink">{replyAddr}</strong> and I&apos;ll sort it and move it along.
            </span>
            <CopyButton text={replyAddr} label="Copy address" />
          </div>
        )}
      </PageHeader>

      {result && <div className="anim-rise-sm mb-6 rounded-xl bg-mint-50 px-4 py-3 text-sm text-mint-700">{result}</div>}

      <div className="stagger mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        {PIPELINE.map((s, i) => (
          <div key={s} className={`card relative overflow-hidden p-5 ${i === 3 && counts[3] > 0 ? "border-mint" : ""}`} style={{ ["--i" as string]: i }}>
            <p className="text-[13px] text-ink-400">{s}</p>
            <p key={counts[i]} className="anim-bump mt-1 font-display text-4xl font-semibold tracking-tight">{counts[i]}</p>
            <div className="absolute inset-x-0 bottom-0 h-[3px] bg-ink-50" aria-hidden>
              <div className="h-full origin-left bg-mint transition-transform duration-700" style={{ transform: `scaleX(${items.length ? counts[i] / items.length : 0})`, transitionTimingFunction: "var(--ease-climb)" }} />
            </div>
          </div>
        ))}
      </div>

      <ul className="stagger space-y-3">
        {items.map((o, idx) => {
          const r = readiness(o);
          const open = openId === o.id;
          const isApp = o.kind === "grant" || o.channel === "Application Portal";
          return (
            <li key={o.id} className={`card overflow-hidden transition-shadow ${open ? "shadow-lift" : ""}`} style={{ ["--i" as string]: Math.min(idx, 8) }}>
              <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                <button className="group flex min-w-0 flex-1 items-start gap-3 text-left" onClick={() => setOpenId(open ? null : o.id)} aria-expanded={open}>
                  <span className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-semibold ${isApp ? "bg-mint-50 text-mint-700" : "bg-ink-50 text-ink"}`}>
                    {isApp ? "App" : o.channel === "Warm Intro / LinkedIn" ? "in" : "@"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 truncate font-medium">
                      {o.targetName}
                      <svg viewBox="0 0 20 20" className={`h-3.5 w-3.5 shrink-0 text-ink-300 transition-transform duration-300 group-hover:text-ink ${open ? "rotate-90" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m8 5 5 5-5 5" /></svg>
                    </span>
                    <span className="block truncate text-sm text-ink-400">
                      {isApp ? "Application" : o.channel === "Warm Intro / LinkedIn" ? "LinkedIn note" : "Email"} · {o.targetOrg}
                    </span>
                  </span>
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <span key={String(r.ready)} className={`chip anim-pop ${r.ready ? "bg-mint-50 text-mint-700" : "bg-ink-50 text-ink-600"}`}>{r.ready ? "Ready" : "Has gaps"}</span>
                  <span key={o.status} className={`chip anim-pop ${STATUS_TONE[o.status]}`}>{o.status}</span>
                  <ModeToggle
                    value={o.mode}
                    onChange={(mode) => {
                      if (mode === o.mode) return;
                      patch(o.id, { mode });
                      say(mode === "autopilot" ? "Auto-Pilot on. No tick needed: it goes with the next Send once its gaps are filled." : "Back to Review. I'll wait for your tick on this one.");
                    }}
                    disabled={o.status !== "Draft"}
                  />
                  {o.mode === "review" && o.status === "Draft" && (
                    <label className="flex items-center gap-1.5 text-xs font-medium text-ink-600">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[#10B981]"
                        checked={o.approved}
                        disabled={!r.ready}
                        onChange={(e) => {
                          patch(o.id, { approved: e.target.checked });
                          if (e.target.checked) celebrate(`Approved. It goes when you press Send.`, e.currentTarget);
                        }}
                      />
                      Approved
                    </label>
                  )}
                </div>
              </div>

              {o.lastError && <p className="border-t border-ink-100 bg-rose-50 px-5 py-2 text-xs text-rose-700">Last try failed: {o.lastError}</p>}
              {o.reply && <ReplyNote reply={o.reply} />}
              {o.status === "Queued" && isEmail(o) && !o.lastError && (
                <p className="border-t border-ink-100 bg-paper px-5 py-2 text-xs text-ink-600">
                  Opened in your email. It moves to Sent once it goes out.{" "}
                  <button className="font-medium text-ink underline underline-offset-4" disabled={busyId === o.id} onClick={() => logReply(o, "sent")}>
                    I sent it
                  </button>
                </p>
              )}

              {open && (
                <div className="anim-rise-sm border-t border-ink-100 bg-paper/60 p-4 sm:p-5">
                  <label className="block">
                    <span className="text-xs font-semibold text-ink-400">{isApp ? "Application title" : "Subject"}</span>
                    <SpeakInput className="input" wrap="mt-1" value={o.subject} onChange={(e) => patch(o.id, { subject: e.target.value, approved: false })} disabled={o.status !== "Draft"} />
                  </label>
                  <label className="mt-3 block">
                    <span className="text-xs font-semibold text-ink-400">{isApp ? "Application answers" : "Message"} · to {o.contact}</span>
                    <SpeakArea className="input min-h-[220px] text-sm leading-relaxed" wrap="mt-1" value={o.body} onChange={(e) => patch(o.id, { body: e.target.value, approved: false })} disabled={o.status !== "Draft"} />
                  </label>
                  {r.problems.length > 0 && (
                    <p className="mt-2 text-xs text-ink-600">
                      Before it can go: {r.problems.join(" · ")}
                      {r.gaps.length > 0 && <> ({r.gaps.slice(0, 4).join(", ")}{r.gaps.length > 4 ? "…" : ""})</>}
                    </p>
                  )}
                  {isEmail(o) && (o.status === "Draft" || o.status === "Queued") && (
                    <div className="mt-4 rounded-xl border border-ink-100 bg-white p-3">
                      <p className="text-xs font-semibold text-ink-400">Send it from your own email</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {(
                          [
                            ["gmail", "Gmail"],
                            ["outlook", "Outlook"],
                            ["mailto", "Other email app"],
                          ] as const
                        ).map(([via, label], i) => (
                          <button
                            key={via}
                            className={`${i === 0 ? "btn-primary" : "btn-ghost"} !px-3 !py-1.5 text-xs`}
                            disabled={!r.ready || busyId === o.id}
                            onClick={() => sendFrom(o, via)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <p className="mt-2 text-xs text-ink-400">
                        {r.ready
                          ? "It opens with everything filled in, from your own address. A hidden copy (Bcc) comes to FundPatnr so this moves to Sent by itself. A short opt-out line is added at the end."
                          : "Fill the gaps above first."}
                      </p>
                    </div>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <CopyButton text={`${o.subject}\n\n${o.body}`} label="Copy draft" />
                    {(o.status === "Sent / Applied" || o.status === "Queued") && (
                      <button className="btn-mint !px-3 !py-1.5 text-xs" onClick={() => setReplyOpen(replyOpen === o.id ? null : o.id)}>
                        Got a reply
                      </button>
                    )}
                    {o.status !== "Draft" && (
                      <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => patch(o.id, { status: "Draft", approved: false })}>Move back to draft</button>
                    )}
                    <button
                      className="btn-ghost !px-3 !py-1.5 text-xs text-rose-700"
                      onClick={() => {
                        update((w) => ({ ...w, outreach: w.outreach.filter((x) => x.id !== o.id) }));
                        say("Removed. You can add them back from Funding matches any time.");
                      }}
                    >
                      Remove
                    </button>
                  </div>
                  {replyOpen === o.id && (
                    <div className="anim-rise-sm mt-3 rounded-xl border border-ink-100 bg-white p-3">
                      <label className="block">
                        <span className="text-xs font-semibold text-ink-400">Paste their reply (optional) and I&apos;ll sort it</span>
                        <SpeakArea className="input min-h-[120px] text-sm" wrap="mt-1" value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Thanks for reaching out…" />
                      </label>
                      <div className="mt-2 flex gap-2">
                        <button className="btn-primary !px-3 !py-1.5 text-xs" disabled={busyId === o.id} onClick={() => logReply(o, "reply", replyText)}>
                          {busyId === o.id ? "Saving…" : "Save reply"}
                        </button>
                        <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => setReplyOpen(null)}>Cancel</button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {!isPro && (
        <p className="mt-6 text-sm text-ink-400">
          Free lets you edit and copy every draft. <button className="font-medium text-ink underline underline-offset-4" onClick={() => openUpgrade("Sending from FundPatnr is part of Pro.")}>Upgrade</button> to send from here and track replies.
        </p>
      )}
    </div>
  );
}

function ReplyNote({ reply }: { reply: OutreachReply }) {
  const tone = reply.label === "opt_out" || reply.label === "pass" ? "bg-ink-50 text-ink-600" : "bg-mint-50 text-mint-700";
  return (
    <div className="border-t border-ink-100 px-5 py-3 text-sm">
      <span className={`chip ${tone}`}>{REPLY_LABEL[reply.label]}</span>
      {reply.summary && <span className="ml-2 text-ink-600">{reply.summary}</span>}
      {reply.nextStep && <p className="mt-1 text-xs text-ink-400">Next: {reply.nextStep}</p>}
    </div>
  );
}

function ModeToggle({ value, onChange, disabled }: { value: OutreachItem["mode"]; onChange: (v: OutreachItem["mode"]) => void; disabled?: boolean }) {
  return (
    <div className="inline-flex rounded-full border border-ink-100 bg-white p-0.5 text-xs font-medium" role="group" aria-label="Send mode">
      {(
        [
          ["review", "Review"],
          ["autopilot", "Auto-Pilot"],
        ] as const
      ).map(([id, label]) => (
        <button
          key={id}
          type="button"
          disabled={disabled}
          onClick={() => onChange(id)}
          aria-pressed={value === id}
          className={`rounded-full px-3 py-1 transition-all duration-200 disabled:opacity-60 ${value === id ? "bg-ink text-white shadow-card" : "text-ink-600 hover:bg-ink-50"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
