"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { usePartner } from "@/components/partner";
import { CopyButton, EmptyState, Loading, LockIcon, ModeBadge, PageHeader } from "@/components/ui";
import { useWorkspace } from "@/lib/store";
import { unfilled } from "@/lib/templates";
import type { OutreachItem, OutreachStatus } from "@/lib/types";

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

  if (!ready) return <Loading />;
  if (ws.outreach.length === 0)
    return (
      <EmptyState
        title="Nobody to write to yet"
        body="Add a few backers from Who fits and I'll draft the first message for each one: an email, a LinkedIn note or a grant application. You check it, then send."
        action={<Link href="/workspace/scout" className="btn-primary">See who fits</Link>}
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
        title="Send it. Then see who replied."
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

              {open && (
                <div className="anim-rise-sm border-t border-ink-100 bg-paper/60 p-4 sm:p-5">
                  <label className="block">
                    <span className="text-xs font-semibold text-ink-400">{isApp ? "Application title" : "Subject"}</span>
                    <input className="input mt-1" value={o.subject} onChange={(e) => patch(o.id, { subject: e.target.value, approved: false })} disabled={o.status !== "Draft"} />
                  </label>
                  <label className="mt-3 block">
                    <span className="text-xs font-semibold text-ink-400">{isApp ? "Application answers" : "Message"} · to {o.contact}</span>
                    <textarea className="input mt-1 min-h-[220px] text-sm leading-relaxed" value={o.body} onChange={(e) => patch(o.id, { body: e.target.value, approved: false })} disabled={o.status !== "Draft"} />
                  </label>
                  {r.problems.length > 0 && (
                    <p className="mt-2 text-xs text-ink-600">
                      Before it can go: {r.problems.join(" · ")}
                      {r.gaps.length > 0 && <> ({r.gaps.slice(0, 4).join(", ")}{r.gaps.length > 4 ? "…" : ""})</>}
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <CopyButton text={`${o.subject}\n\n${o.body}`} label="Copy draft" />
                    {o.status === "Sent / Applied" && (
                      <button
                        className="btn-mint !px-3 !py-1.5 text-xs"
                        onClick={(e) => {
                          patch(o.id, { status: "Reply / Meeting" });
                          celebrate(`${o.targetName} replied. That's the one that matters. Answer within a day.`, e.currentTarget, true);
                        }}
                      >
                        They replied
                      </button>
                    )}
                    {o.status !== "Draft" && (
                      <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => patch(o.id, { status: "Draft", approved: false })}>Move back to draft</button>
                    )}
                    <button
                      className="btn-ghost !px-3 !py-1.5 text-xs text-rose-700"
                      onClick={() => {
                        update((w) => ({ ...w, outreach: w.outreach.filter((x) => x.id !== o.id) }));
                        say("Removed. You can add them back from Who fits any time.");
                      }}
                    >
                      Remove
                    </button>
                  </div>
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
