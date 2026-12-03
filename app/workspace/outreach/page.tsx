"use client";

import Link from "next/link";
import { useState } from "react";
import { CopyButton, EmptyState, LockIcon, ModeBadge, PageHeader } from "@/components/ui";
import { useWorkspace } from "@/lib/store";
import { unfilled } from "@/lib/templates";
import type { OutreachItem, OutreachStatus } from "@/lib/types";

const PIPELINE: OutreachStatus[] = ["Draft", "Queued", "Sent / Applied", "Reply / Meeting"];
const STATUS_TONE: Record<OutreachStatus, string> = {
  Draft: "bg-ink-50 text-ink-600",
  Queued: "bg-sky-50 text-sky-700",
  "Sent / Applied": "bg-mint-50 text-mint-700",
  "Reply / Meeting": "bg-violet-50 text-violet-700",
};

function readiness(o: OutreachItem) {
  const gaps = unfilled(`${o.subject}\n${o.body}`);
  const problems: string[] = [];
  if (!o.contact) problems.push("No contact or portal");
  if (gaps.length) problems.push(`${gaps.length} placeholder${gaps.length > 1 ? "s" : ""} to fill`);
  if (o.body.trim().length < 40) problems.push("Draft is too short");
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

  if (!ready) return <div className="h-96 animate-pulse rounded-2xl bg-ink-50" />;
  if (ws.outreach.length === 0)
    return (
      <EmptyState
        title="Your outreach queue is empty"
        body="Add your best-fit angels, funds and grants from the Scout. FundPatnr writes a personalised email or application draft for each one."
        action={<Link href="/workspace/scout" className="btn-accent">Go to Scout</Link>}
      />
    );

  const items = ws.outreach;
  const eligible = items.filter(canDispatch);
  const counts = PIPELINE.map((s) => items.filter((o) => o.status === s).length);

  const patch = (id: string, p: Partial<OutreachItem>) =>
    update((w) => ({ ...w, outreach: w.outreach.map((o) => (o.id === id ? { ...o, ...p, updatedAt: new Date().toISOString() } : o)) }));

  async function launch() {
    if (!isPro) {
      openUpgrade("Automated outreach and auto-apply dispatch are part of Pro. Your drafts are saved, so you can still copy and send them by hand.");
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
      setResult(
        data.source === "live"
          ? `Dispatched ${data.results.length} item(s) to your outreach worker${failed ? `; ${failed} need a retry` : ""}.`
          : `Demo mode: ${data.results.length} item(s) marked as sent. Set OUTREACH_WEBHOOK_URL to dispatch for real.`,
      );
    } catch (e) {
      update((w) => ({ ...w, outreach: w.outreach.map((o) => (ids.has(o.id) ? { ...o, status: "Draft", lastError: e instanceof Error ? e.message : "Failed" } : o)) }));
      setResult("Launch failed. Your drafts are unchanged; try again.");
    } finally {
      setLaunching(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Step 4 · Automated Outreach & Auto-Apply"
        title="One queue for every email and application."
        actions={
          <button className="btn-accent" onClick={launch} disabled={launching || (isPro && eligible.length === 0)}>
            {!isPro && <LockIcon />}
            {launching ? "Launching…" : `Launch Campaign${eligible.length ? ` (${eligible.length})` : ""}`}
          </button>
        }
      >
        Edit each draft, choose <strong>Review Before Send</strong> (you approve each one) or <strong>Auto-Pilot</strong> (sends once it's ready), then launch.
        <div className="mt-3">
          <ModeBadge live={config.outreachLive} liveLabel="Connected to outreach worker" demoLabel="Demo dispatch (simulated)" />
        </div>
      </PageHeader>

      {result && <div className="mb-6 rounded-xl border border-mint-100 bg-mint-50 px-4 py-3 text-sm text-mint-700">{result}</div>}

      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        {PIPELINE.map((s, i) => (
          <div key={s} className="card p-4">
            <p className="text-xs font-semibold text-ink-400">{s}</p>
            <p className="mt-1 font-serif text-3xl font-semibold">{counts[i]}</p>
          </div>
        ))}
      </div>

      <ul className="space-y-3">
        {items.map((o) => {
          const r = readiness(o);
          const open = openId === o.id;
          const isApp = o.kind === "grant" || o.channel === "Application Portal";
          return (
            <li key={o.id} className="card overflow-hidden">
              <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                <button className="flex min-w-0 flex-1 items-start gap-3 text-left" onClick={() => setOpenId(open ? null : o.id)} aria-expanded={open}>
                  <span className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg text-xs font-bold ${isApp ? "bg-amber-50 text-amber-700" : "bg-ink text-white"}`}>
                    {isApp ? "APP" : o.channel === "Warm Intro / LinkedIn" ? "in" : "@"}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{o.targetName}</span>
                    <span className="block truncate text-sm text-ink-400">
                      {isApp ? "Grant / portal application" : o.channel === "Warm Intro / LinkedIn" ? "LinkedIn message" : "Investor cold email"} · {o.targetOrg}
                    </span>
                  </span>
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`chip ${r.ready ? "bg-mint-50 text-mint-700" : "bg-amber-50 text-amber-700"}`}>{r.ready ? "Ready" : "Needs edits"}</span>
                  <span className={`chip ${STATUS_TONE[o.status]}`}>{o.status}</span>
                  <ModeToggle value={o.mode} onChange={(mode) => patch(o.id, { mode })} disabled={o.status !== "Draft"} />
                  {o.mode === "review" && o.status === "Draft" && (
                    <label className="flex items-center gap-1.5 text-xs font-medium text-ink-600">
                      <input type="checkbox" className="h-4 w-4 accent-[#10B981]" checked={o.approved} disabled={!r.ready} onChange={(e) => patch(o.id, { approved: e.target.checked })} />
                      Approved
                    </label>
                  )}
                </div>
              </div>

              {o.lastError && <p className="border-t border-ink-100 bg-rose-50 px-5 py-2 text-xs text-rose-700">Last dispatch: {o.lastError}</p>}

              {open && (
                <div className="border-t border-ink-100 bg-paper/60 p-4 sm:p-5">
                  <label className="block">
                    <span className="text-xs font-semibold text-ink-400">{isApp ? "Application title" : "Subject"}</span>
                    <input className="input mt-1" value={o.subject} onChange={(e) => patch(o.id, { subject: e.target.value, approved: false })} disabled={o.status !== "Draft"} />
                  </label>
                  <label className="mt-3 block">
                    <span className="text-xs font-semibold text-ink-400">{isApp ? "Application answers" : "Message"} · to {o.contact}</span>
                    <textarea className="input mt-1 min-h-[220px] text-sm leading-relaxed" value={o.body} onChange={(e) => patch(o.id, { body: e.target.value, approved: false })} disabled={o.status !== "Draft"} />
                  </label>
                  {r.problems.length > 0 && (
                    <p className="mt-2 text-xs text-amber-700">
                      To make this ready: {r.problems.join(" · ")}
                      {r.gaps.length > 0 && <> ({r.gaps.slice(0, 4).join(", ")}{r.gaps.length > 4 ? "…" : ""})</>}
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <CopyButton text={`${o.subject}\n\n${o.body}`} label="Copy draft" />
                    {o.status === "Sent / Applied" && (
                      <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => patch(o.id, { status: "Reply / Meeting" })}>Log reply / meeting</button>
                    )}
                    {o.status !== "Draft" && (
                      <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => patch(o.id, { status: "Draft", approved: false })}>Move back to draft</button>
                    )}
                    <button
                      className="btn-ghost !px-3 !py-1.5 text-xs text-rose-700"
                      onClick={() => update((w) => ({ ...w, outreach: w.outreach.filter((x) => x.id !== o.id) }))}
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
          On the free plan you can edit and copy every draft. <button className="font-semibold text-mint-700 underline" onClick={() => openUpgrade("Automated dispatch to email and application workers is part of Pro.")}>Go Pro</button> to dispatch automatically and track replies.
        </p>
      )}
    </div>
  );
}

function ModeToggle({ value, onChange, disabled }: { value: OutreachItem["mode"]; onChange: (v: OutreachItem["mode"]) => void; disabled?: boolean }) {
  return (
    <div className="inline-flex rounded-lg border border-ink-100 bg-white p-0.5 text-xs font-semibold" role="group" aria-label="Send mode">
      {(
        [
          ["review", "Review Before Send"],
          ["autopilot", "Auto-Pilot"],
        ] as const
      ).map(([id, label]) => (
        <button
          key={id}
          type="button"
          disabled={disabled}
          onClick={() => onChange(id)}
          aria-pressed={value === id}
          className={`rounded-md px-2.5 py-1 transition disabled:opacity-60 ${value === id ? "bg-ink text-white" : "text-ink-600 hover:bg-ink-50"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
