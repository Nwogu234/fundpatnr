"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { SpeakInput } from "@/components/SpeakField";
import { usePartner } from "@/components/partner";
import { CopyButton, EmptyState, Loading, LockIcon, PageHeader } from "@/components/ui";
import {
  ACCEPT,
  DOC_KINDS,
  guessKind,
  madeDocuments,
  MAX_FILE_BYTES,
  opensInBrowser,
  requestedDocuments,
  setDocumentShare,
  shareUrl,
  sizeLabel,
  type DocumentShare,
  type DocumentsResponse,
  type StoredDocument,
} from "@/lib/documents";
import { useWorkspace } from "@/lib/store";
import { buildGrantAnswers, buildPitchSlides, buildSummary } from "@/lib/templates";

const GROUPS = [...new Set(DOC_KINDS.map((k) => k.group))];

export default function DocumentsPage() {
  const { ws, update, ready, config, auth } = useWorkspace();
  const { say, celebrate } = usePartner();
  const [data, setData] = useState<DocumentsResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [linking, setLinking] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const picking = useRef<{ kind: string; done?: () => void } | null>(null);
  const signedIn = config.accounts && auth === "signed_in";

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/documents", { cache: "no-store" });
      if (!r.ok) throw new Error();
      setData((await r.json()) as DocumentsResponse);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    if (signedIn) void load();
  }, [signedIn, load, ws.id]);

  // The same starter documents Pitch pack makes, so the folder isn't empty before a first visit there.
  useEffect(() => {
    if (!ready || !ws.briefing || (ws.slides && ws.grantAnswers && ws.summary)) return;
    update((w) => ({
      ...w,
      slides: w.slides ?? buildPitchSlides(w.intake, w.briefing),
      grantAnswers: w.grantAnswers ?? buildGrantAnswers(w.intake),
      summary: w.summary ?? buildSummary(w.intake),
    }));
  }, [ready, ws.briefing, ws.slides, ws.grantAnswers, ws.summary, update]);

  if (!ready) return <Loading />;
  if (!ws.briefing)
    return (
      <EmptyState
        title="Your documents will live here"
        body="Set up your profile first. Then your summary, deck and grant answers appear here on their own, next to anything you upload."
        action={<Link href="/workspace" className="btn-primary">Set up your profile</Link>}
      />
    );

  const add = async (form: FormData, key: string) => {
    setBusy(key);
    try {
      const r = await fetch("/api/documents", { method: "POST", body: form });
      const body = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) {
        say(body.error ?? "That didn't save. Try again.");
        return false;
      }
      await load();
      return true;
    } catch {
      say("I lost the connection, so that didn't save. Try again.");
      return false;
    } finally {
      setBusy(null);
    }
  };

  const pick = (kind: string, done?: () => void) => {
    picking.current = { kind, done };
    picker.current?.click();
  };
  const picked = async (file: File | undefined) => {
    const p = picking.current;
    if (!file || !p) return;
    if (file.size > MAX_FILE_BYTES) {
      say(`That file is ${sizeLabel(file.size)} and the most I can take is ${sizeLabel(MAX_FILE_BYTES)}. Keep it in Google Drive or Dropbox and add the link instead.`);
      return;
    }
    const form = new FormData();
    form.set("kind", p.kind);
    form.set("file", file);
    if (await add(form, p.kind)) {
      p.done?.();
      celebrate("Saved. Only you can see it.", null, false);
    }
  };

  const setShare = async (doc: string, on: boolean) => {
    setBusy(doc);
    try {
      const { share: next } = await setDocumentShare(doc, on);
      setData((d) => d && { ...d, shares: [...d.shares.filter((s) => s.doc !== doc), ...(next ? [next] : [])] });
      say(on ? "The link is on. Anyone you send it to can open this one document." : "Switched off. That link no longer opens for anyone.");
    } catch (e) {
      say(e instanceof Error ? e.message : "That didn't change. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const open = async (d: StoredDocument) => {
    // Opened before the download starts, or phones block it as a pop-up.
    const tab = opensInBrowser(d.mime) ? window.open("", "_blank") : null;
    try {
      const r = await fetch(`/api/documents/${d.id}`);
      if (!r.ok) throw new Error();
      const url = URL.createObjectURL(await r.blob());
      if (tab) tab.location.href = url;
      else {
        const a = document.createElement("a");
        a.href = url;
        a.download = d.name;
        a.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      tab?.close();
      say("I couldn't open that file. Try again.");
    }
  };

  const remove = async (d: StoredDocument) => {
    if (!confirm(`Delete “${d.name}”? This can't be undone, and any link to it stops working.`)) return;
    setBusy(d.id);
    const ok = await fetch(`/api/documents/${d.id}`, { method: "DELETE" }).then((r) => r.ok, () => false);
    if (ok) await load();
    say(ok ? "Deleted." : "That didn't delete. Try again.");
    setBusy(null);
  };

  const shares = new Map((data?.shares ?? []).map((s) => [s.doc, s]));
  const made = madeDocuments(ws);
  const apps = ws.applications ?? [];
  const asked = requestedDocuments(apps);
  const share = (doc: string, name: string, gaps = 0) =>
    signedIn && data ? <ShareControl name={name} share={shares.get(doc)} gaps={gaps} busy={busy === doc} onChange={(on) => void setShare(doc, on)} /> : null;

  return (
    <div>
      <PageHeader eyebrow="Documents" title="Everything funders ask for, in one place.">
        What I write for you shows up here on its own. Add the rest as you get it, and send any one of them with a link.
      </PageHeader>
      <input ref={picker} type="file" accept={ACCEPT} className="hidden" aria-hidden tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void picked(f); }} />

      <div className="mb-8 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-ink-100 bg-white px-4 py-3 text-sm text-ink-600">
        <span className="flex items-center gap-2"><LockIcon className="h-4 w-4 shrink-0 text-ink-400" />Private to you. Nobody else can open a document unless you switch on its link.</span>
        {data && data.shares.length > 0 && <span className="font-medium text-mint-700">{data.shares.length} link{data.shares.length === 1 ? "" : "s"} on</span>}
      </div>

      <Group title="Written with FundPatnr">
        {made.map((d) => (
          <li key={d.id} className="p-4 sm:px-5">
            <Row name={d.name} sub={!d.exists ? "Not written yet" : d.gaps ? `${d.gaps} gap${d.gaps === 1 ? "" : "s"} to fill` : "Ready to send"} good={d.exists && !d.gaps} detail={d.about}>
              <Link href={d.href} className="btn-ghost !px-3 !py-1.5 text-xs">{d.gaps ? "Finish it" : "Open"}</Link>
            </Row>
            {d.exists && share(d.id, d.name, d.gaps)}
          </li>
        ))}
        <li className="p-4 sm:px-5">
          <Row name="Why invest in you" detail="Your answer to the question every investor asks.">
            <Link href="/workspace/why-you" className="btn-ghost !px-3 !py-1.5 text-xs">Open</Link>
          </Row>
        </li>
        {apps.map((a) => (
          <li key={a.id} className="p-4 sm:px-5">
            <Row name={a.programme || "Application"} sub={a.status === "submitted" ? "Sent" : "In progress"} good={a.status === "submitted"} detail="Your answers for this application.">
              <Link href="/workspace/apply" className="btn-ghost !px-3 !py-1.5 text-xs">Open in Apply</Link>
            </Row>
          </li>
        ))}
      </Group>

      {!signedIn && config.accounts === false && <p className="card p-5 text-sm text-ink-600">Uploads and share links need an account, so your files stay safe on the server and not in this browser.</p>}
      {failed && !data && (
        <p className="card p-5 text-sm text-ink-600">I couldn&apos;t load your files. <button className="btn-link" onClick={() => void load()}>Try again</button></p>
      )}

      {signedIn && data && (
        <>
          {asked.length > 0 && (
            <Group title="Your applications ask for these">
              {asked.map(({ app, task }) => {
                const kind = guessKind(task.label);
                const done = () =>
                  update((w) => ({
                    ...w,
                    applications: (w.applications ?? []).map((x) => (x.id === app.id ? { ...x, tasks: x.tasks.map((t) => (t.id === task.id ? { ...t, done: true } : t)) } : x)),
                  }));
                return (
                  <li key={`${app.id}-${task.id}`} className="p-4 sm:px-5">
                    <Row name={task.label} sub={`For ${app.programme || "your application"}`} detail={task.detail}>
                      <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={done}>I have it</button>
                      <button className="btn-primary !px-3 !py-1.5 text-xs" disabled={!!busy} onClick={() => pick(kind, done)}>Upload</button>
                    </Row>
                  </li>
                );
              })}
            </Group>
          )}

          {GROUPS.map((g) => (
            <Group key={g} title={g}>
              {DOC_KINDS.filter((k) => k.group === g).map((k) => {
                const docs = data.documents.filter((d) => d.kind === k.id);
                return (
                  <li key={k.id} className="p-4 sm:px-5">
                    <Row name={k.label} detail={k.hint}>
                      <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => setLinking(linking === k.id ? null : k.id)} aria-expanded={linking === k.id}>Add a link</button>
                      <button className="btn-ghost !px-3 !py-1.5 text-xs" disabled={!!busy} onClick={() => pick(k.id)}>{busy === k.id ? "Saving…" : "Upload"}</button>
                    </Row>
                    {linking === k.id && (
                      <LinkForm
                        busy={busy === k.id}
                        onSave={async (name, link) => {
                          const form = new FormData();
                          form.set("kind", k.id);
                          form.set("name", name);
                          form.set("link", link);
                          if (await add(form, k.id)) setLinking(null);
                        }}
                      />
                    )}
                    {docs.length > 0 && (
                      <ul className="mt-3 space-y-2">
                        {docs.map((d) => (
                          <li key={d.id} className="rounded-xl bg-paper p-3">
                            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                              <div className="min-w-0 flex-1 basis-48">
                                <p className="truncate text-sm font-medium">{d.name}</p>
                                <p className="text-xs text-ink-400">
                                  {d.linkUrl ? "Link" : sizeLabel(d.size)} · added {new Date(d.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                                </p>
                              </div>
                              <div className="flex items-center gap-4 text-sm">
                                {d.linkUrl ? <a className="btn-link" href={d.linkUrl} target="_blank" rel="noreferrer">Open</a> : <button className="btn-link" onClick={() => void open(d)}>Open</button>}
                                <button className="text-ink-400 hover:text-ink" disabled={busy === d.id} onClick={() => void remove(d)}>Delete</button>
                              </div>
                            </div>
                            {!d.linkUrl && share(`file:${d.id}`, d.name)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </Group>
          ))}
          <p className="text-xs leading-relaxed text-ink-400">
            {sizeLabel(data.used || 1)} of {sizeLabel(data.limit)} used. PDF, Word, Excel, PowerPoint, PNG or JPG, up to {sizeLabel(MAX_FILE_BYTES)} each. Keep passports and bank details out of here: give those straight to the funder when they ask.
          </p>
        </>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-9">
      <h2 className="mb-3 font-display text-lg font-semibold">{title}</h2>
      <ul className="card divide-y divide-ink-100">{children}</ul>
    </section>
  );
}

function Row({ name, sub, good, detail, children }: { name: string; sub?: string; good?: boolean; detail?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1 basis-60">
        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[15px] font-medium">
          {name}
          {sub && <span className={`chip ${good ? "bg-mint-50 text-mint-700" : "bg-ink-50 text-ink-600"}`}>{sub}</span>}
        </p>
        {detail && <p className="mt-0.5 text-sm text-ink-600">{detail}</p>}
      </div>
      <div className="flex shrink-0 gap-2">{children}</div>
    </div>
  );
}

function ShareControl({ name, share, gaps, busy, onChange }: { name: string; share?: DocumentShare; gaps: number; busy: boolean; onChange: (on: boolean) => void }) {
  const url = share ? shareUrl(share) : "";
  return (
    <div className="mt-3">
      <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm text-ink-600">
        <input type="checkbox" role="switch" className="peer sr-only" checked={!!share} disabled={busy} onChange={(e) => onChange(e.target.checked)} aria-label={`Share link for ${name}`} />
        <span aria-hidden className="relative h-5 w-9 rounded-full bg-ink-200 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-mint peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-mint peer-focus-visible:ring-offset-2" />
        {share ? "Link is on" : "Share with a link"}
      </label>
      {share && (
        <div className="anim-rise-sm mt-3 rounded-xl border border-mint-200 bg-mint-50/60 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 basis-40 truncate font-sans text-sm text-ink-600">{url}</code>
            <CopyButton text={url} label="Copy link" />
            {typeof navigator !== "undefined" && "share" in navigator && (
              <button className="btn-primary !px-3 !py-1.5 text-xs" onClick={() => void navigator.share({ title: name, url }).catch(() => {})}>Send</button>
            )}
          </div>
          <p className="mt-2 text-xs text-ink-600">
            {share.views ? `Opened ${share.views} time${share.views === 1 ? "" : "s"}, last on ${new Date(share.lastViewedAt ?? share.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}.` : "Not opened yet."}
            {gaps > 0 && ` There ${gaps === 1 ? "is 1 gap" : `are ${gaps} gaps`} they'll see as [brackets]. Fill ${gaps === 1 ? "it" : "them"} before you send this.`}
          </p>
        </div>
      )}
    </div>
  );
}

function LinkForm({ busy, onSave }: { busy: boolean; onSave: (name: string, link: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const [link, setLink] = useState("");
  return (
    <form className="anim-rise-sm mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); void onSave(name, link); }}>
      <SpeakInput wrap="sm:w-[260px] sm:shrink-0" className="input !py-2 text-sm" placeholder="Name" aria-label="Name" value={name} maxLength={160} onChange={(e) => setName(e.target.value)} />
      <input className="input !py-2 text-sm" type="url" required placeholder="https://drive.google.com/…" aria-label="Link" value={link} maxLength={1000} onChange={(e) => setLink(e.target.value)} />
      <button className="btn-primary shrink-0 !py-2" disabled={busy || !link.trim()}>{busy ? "Saving…" : "Save"}</button>
    </form>
  );
}
