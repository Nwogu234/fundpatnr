"use client";

import { useCallback, useEffect, useState } from "react";
import { CopyButton, Loading, PageHeader } from "@/components/ui";
import type { Lead } from "@/lib/funding/radar";
import { museBrief } from "@/lib/radar";
import { useWorkspace } from "@/lib/store";

const LABEL: Record<Lead["status"], { text: string; tone: string }> = {
  waiting: { text: "Checking", tone: "bg-ink-50 text-ink-600" },
  added: { text: "New, added", tone: "bg-mint-50 text-mint-700" },
  known: { text: "Already had it", tone: "bg-ink-50 text-ink-600" },
  check: { text: "Needs you", tone: "bg-ink text-white" },
  nothing: { text: "Left out", tone: "bg-ink-50 text-ink-400" },
  binned: { text: "Binned", tone: "bg-ink-50 text-ink-400" },
};

export default function RadarPage() {
  const { ready, admin } = useWorkspace();
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [focus, setFocus] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/radar", { cache: "no-store" }).catch(() => null);
    if (!r?.ok) { setLeads((l) => l ?? []); return; }
    setLeads(((await r.json()) as { leads: Lead[] }).leads);
  }, []);
  useEffect(() => { if (admin) void load(); }, [admin, load]);

  const waiting = leads?.filter((l) => l.status === "waiting").length ?? 0;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [waiting, load]);

  async function post(body: object) {
    setBusy(true);
    setNote(null);
    try {
      const r = await fetch("/api/radar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const d = (await r.json().catch(() => ({}))) as { error?: string; added?: number; repeats?: number };
      if (!r.ok) { setNote(d.error ?? "That didn't save. Try again in a moment."); return false; }
      if (d.added !== undefined) {
        setNote(`${d.added ? `Got ${d.added}. I'm checking each one on the funder's own site now.` : "Nothing new in that one."}${d.repeats ? ` ${d.repeats} you'd already sent me.` : ""}`);
      }
      await load();
      return true;
    } catch {
      setNote("I couldn't reach the server. Try again in a moment.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return <Loading />;
  if (!admin) return <div className="card p-5 text-sm text-ink-600">This page is only for the FundPatnr team.</div>;

  return (
    <div>
      <PageHeader eyebrow="Radar · Only you can see this" title="Let Muse look where I can't.">
        Muse can look through Facebook, Instagram and Threads with your login. It sends me what it finds, and I check each one on the funder&apos;s own site before any founder sees it.
      </PageHeader>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="card flex flex-col p-5">
          <h2 className="font-display text-lg font-semibold">Ask Muse for something specific</h2>
          <label htmlFor="focus" className="mt-3 text-sm text-ink-600">Anything to focus on? You can leave this empty.</label>
          <input id="focus" className="input mt-2" maxLength={200} placeholder="For example: grants for women founders in Nigeria" value={focus} onChange={(e) => setFocus(e.target.value)} />
          <pre tabIndex={0} aria-label="The brief for Muse" className="mt-3 h-48 overflow-y-auto whitespace-pre-wrap rounded-xl bg-ink-50 p-4 font-sans text-xs leading-relaxed text-ink-600">{museBrief(focus)}</pre>
          <div className="mt-4 flex flex-wrap gap-2">
            <CopyButton text={museBrief(focus)} label="Copy the brief" className="btn-primary" />
            <a href="https://muse.ai" target="_blank" rel="noopener noreferrer" className="btn-ghost !px-3 !py-1.5 text-xs">Open Muse</a>
          </div>
        </section>

        <section className="card flex flex-col p-5">
          <h2 className="font-display text-lg font-semibold">Paste an answer from Muse</h2>
          <label htmlFor="answer" className="mt-3 text-sm text-ink-600">Copy Muse&apos;s whole answer. Don&apos;t tidy it up.</label>
          <textarea id="answer" className="input mt-2 min-h-[220px] flex-1 text-sm" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="mt-4">
            <button className="btn-primary !px-3 !py-1.5 text-xs" disabled={busy || !text.trim()} onClick={async () => { if (await post({ text })) setText(""); }}>Check these</button>
          </div>
        </section>
      </div>

      {note && <div role="status" className="mt-4 rounded-xl bg-ink-50 px-4 py-3 text-sm text-ink-600">{note}</div>}

      <section className="mt-10">
        <h2 className="mb-3 font-display text-xl font-semibold">What came in</h2>
        {leads === null ? (
          <div className="card p-5 text-sm text-ink-400">Loading…</div>
        ) : leads.length === 0 ? (
          <div className="card p-5 text-sm text-ink-600">Nothing yet. Muse&apos;s finds show up here as they arrive, or you can paste an answer above.</div>
        ) : (
          <ul className="card divide-y divide-ink-100">
            {leads.map((l) => (
              <li key={l.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-semibold">{l.name}</p>
                  {l.funder && <p className="text-sm text-ink-400">{l.funder}</p>}
                  {l.cares_about && <p className="mt-1 text-sm text-ink-600">Muse says they care about: {l.cares_about}</p>}
                  {l.reason && <p className="mt-1 text-sm text-ink-600">{l.reason}</p>}
                  {l.found.length > 0 && <p className="mt-1 text-sm text-ink-600">On the funder&apos;s page: {l.found.join(", ")}</p>}
                  <p className="mt-1 flex flex-wrap gap-x-4 text-xs font-medium text-mint-700">
                    {l.official_url && <a href={l.official_url} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">Funder&apos;s page</a>}
                    {l.post_url && <a href={l.post_url} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">The post</a>}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <span className={`chip ${LABEL[l.status].tone}`}>{LABEL[l.status].text}</span>
                  {l.status === "check" && (
                    <>
                      <button className="btn-ghost !px-3 !py-1.5 text-xs" disabled={busy} onClick={() => void post({ id: l.id, action: "add" })}>Looks real</button>
                      <button className="btn-ghost !px-3 !py-1.5 text-xs" disabled={busy} onClick={() => void post({ id: l.id, action: "bin" })}>Bin it</button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
