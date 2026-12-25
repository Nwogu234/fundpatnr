"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { usePartner } from "@/components/partner";
import { Loading, LockIcon, PageHeader } from "@/components/ui";
import { useWorkspace } from "@/lib/store";

type Missed = {
  id: string; name: string; org: string | null; url: string | null; summary: string | null;
  closedOn: string | null; recurs: string | null; fit: number | null; why: string | null; watching: boolean; locked?: boolean;
};
type Alert = {
  id: string; name: string; url: string | null; status: string; deadline: string | null; opensAt: string | null;
  recurs: string | null; createdAt: string; lastEmailAt: string | null; lastEmail: string | null;
};

const date = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const isOpen = (a: Alert) => a.status !== "closed" && a.status !== "upcoming" && !(a.deadline && a.deadline < new Date().toISOString().slice(0, 10));

export default function MissedPage() {
  const { isPro, openUpgrade, config, ready } = useWorkspace();
  const { say } = usePartner();
  const [missed, setMissed] = useState<Missed[] | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/alerts");
      const d = (await r.json()) as { missed?: Missed[]; alerts?: Alert[] };
      setMissed(d.missed ?? []);
      setAlerts(d.alerts ?? []);
    } catch {
      setMissed([]);
    }
  }, []);
  useEffect(() => { if (ready) void load(); }, [ready, load]);

  async function toggle(id: string, name: string, on: boolean) {
    if (on && !isPro) {
      openUpgrade(`Pro emails you the day ${name} opens again, and reminds you 14 days and 3 days before it closes.`);
      return;
    }
    setBusy(id);
    setNote(null);
    try {
      const r = await fetch("/api/alerts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ targetId: `programme-${id}`, on }) });
      const d = (await r.json().catch(() => ({}))) as { error?: string; upgrade?: boolean };
      if (!r.ok) {
        if (d.upgrade) openUpgrade(`Pro emails you the day ${name} opens again.`);
        else setNote(d.error ?? "That didn't save. Try again in a moment.");
        return;
      }
      if (on) say(<>I&apos;m watching {name}. I&apos;ll email you when it opens, and before it closes.</>);
      await load();
    } finally {
      setBusy(null);
    }
  }

  if (!ready) return <Loading />;

  return (
    <div>
      <PageHeader
        eyebrow="Funding matches · Closed grants and alerts"
        title="Closed grants, and alerts for when they reopen"
        actions={<Link href="/workspace/scout" className="btn-ghost">Back to Funding matches</Link>}
      >
        Most grants and programmes run every year, some twice a year. This page lists the ones that match your business but have closed, so you can prepare for the next round. On Pro, I&apos;ll email you the day a round opens, and remind you 14 days and 3 days before the deadline.
      </PageHeader>

      {!config.accounts && (
        <div className="card mb-6 p-5 text-sm text-ink-600">Sign in with an account to see what you&apos;ve missed and set alerts. I need somewhere to email you.</div>
      )}
      {note && <div className="mb-6 rounded-xl bg-ink-50 px-4 py-3 text-sm text-ink-600">{note}</div>}

      <section className="mb-10">
        <div className="mb-3 flex items-center gap-2">
          <h2 className="font-display text-xl font-semibold">Your alerts</h2>
          <span className="chip bg-ink text-[10px] text-white">Pro</span>
        </div>
        {alerts.length === 0 ? (
          <div className="card p-5 text-sm text-ink-600">
            {isPro
              ? <>No alerts yet. Tap <strong className="font-medium text-ink">Alert me</strong> on any grant or programme, here or in Funding matches.</>
              : <>Pick the funding you&apos;re aiming for and I&apos;ll watch it for you: an email the day it opens, and reminders before the deadline. <button className="font-medium text-mint-700 underline-offset-2 hover:underline" onClick={() => openUpgrade("Pro watches the funding you're aiming for and emails you when it opens and before it closes.")}>See Pro</button></>}
          </div>
        ) : (
          <ul className="card divide-y divide-ink-100">
            {alerts.map((a) => (
              <li key={a.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <div className="min-w-0">
                  <p className="font-semibold">{a.url ? <a href={a.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{a.name}</a> : a.name}</p>
                  <p className="mt-0.5 text-xs text-ink-600">
                    {isOpen(a)
                      ? <><span className="font-medium text-mint-700">Open now</span>{a.deadline ? `, closes ${date(a.deadline)}. I'll remind you 14 and 3 days before.` : ". No deadline published."}</>
                      : <>{a.status === "upcoming" ? "Not open yet" : "Closed"}{a.recurs ? `, runs ${a.recurs}` : ""}. I check its page every few days and email you when it opens.</>}
                  </p>
                  {a.lastEmailAt && <p className="mt-0.5 text-[11px] text-ink-400">Last email {date(a.lastEmailAt)}: {a.lastEmail}</p>}
                </div>
                <button className="btn-ghost !py-1.5 shrink-0 text-xs" disabled={busy === a.id} onClick={() => toggle(a.id, a.name, false)}>Turn off</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-1 font-display text-xl font-semibold">Closed grants and programmes that match your business</h2>
        <p className="mb-4 max-w-2xl text-sm text-ink-600">You can&apos;t apply to these today, but many open again. Turn on an alert and I&apos;ll email you when one does.</p>
        {missed === null ? (
          <div className="card p-5 text-sm text-ink-400">Loading…</div>
        ) : missed.length === 0 ? (
          <div className="card p-5 text-sm text-ink-600">Nothing here yet. When a grant that matches your business closes, it moves to this list.</div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {missed.map((m) => (
              <article key={m.id} className="card relative overflow-hidden p-5">
                <div className={m.locked ? "pointer-events-none select-none blur-[5px]" : ""} aria-hidden={m.locked}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-ink-400">{m.closedOn ? `Closed ${date(m.closedOn)}` : "Closed"}</p>
                      <h3 className="mt-1 font-display text-lg font-semibold leading-snug">{m.name}</h3>
                      {m.org && <p className="text-sm text-ink-400">{m.org}</p>}
                    </div>
                    {m.fit != null && (
                      <div className="shrink-0 rounded-xl bg-ink-50 px-2.5 py-1.5 text-center">
                        <div className="font-display text-xl font-semibold leading-none">{m.fit}%</div>
                        <div className="mt-0.5 text-[10px] font-medium">match</div>
                      </div>
                    )}
                  </div>
                  {m.why && <p className="mt-3 text-sm text-ink-600">{m.why}</p>}
                  <p className="mt-3 rounded-lg bg-mint-50 px-3 py-2 text-xs text-mint-700">
                    {m.recurs ? `Runs ${m.recurs}, so the next round is coming.` : "Many programmes like this run again. I can watch its page for you."}
                  </p>
                  {!m.locked && <div className="mt-4 flex items-center justify-between gap-2">
                    {m.url ? <a href={m.url} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-mint-700 underline-offset-2 hover:underline">Source page</a> : <span />}
                    <button
                      className={m.watching ? "btn-ghost !py-2 text-xs" : "btn-primary !py-2 text-xs"}
                      disabled={busy === m.id}
                      onClick={() => toggle(m.id, m.name, !m.watching)}
                    >
                      {m.watching ? "Watching · turn off" : <>Alert me when it opens{!isPro && <span className="ml-1.5 rounded bg-white/20 px-1 text-[10px]">Pro</span>}</>}
                    </button>
                  </div>}
                </div>
                {m.locked && (
                  <button
                    onClick={() => openUpgrade("Pro shows every good fit you missed, and emails you when each one opens again.")}
                    className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/50 px-6 text-center"
                  >
                    <span className="grid h-10 w-10 place-items-center rounded-full bg-ink text-white"><LockIcon /></span>
                    <span className="text-xs font-medium text-ink-400">{m.fit != null ? `${m.fit}% match · ` : ""}{m.closedOn ? `closed ${date(m.closedOn)}` : "closed"}</span>
                    <span className="text-sm font-semibold text-mint-700">Upgrade to Pro to see the name</span>
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
