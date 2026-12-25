"use client";

import { useState, type FormEvent } from "react";
import { day } from "@/components/admin";
import { usePartner, Thinking } from "@/components/partner";
import { PageHeader } from "@/components/ui";
import type { LinkResult, SavedOffer } from "@/lib/funding/admin-links";

export default function AddPage() {
  const { say } = usePartner();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState<"read" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LinkResult | null>(null);

  async function send(body: object, what: "read" | "remove") {
    setBusy(what);
    setError(null);
    try {
      const r = await fetch("/api/admin/link", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((d as { error?: string }).error ?? "That didn't work. Try again in a moment.");
      return d;
    } catch (e) {
      setError(e instanceof TypeError ? "I couldn't reach the server. Try again in a moment." : (e as Error).message);
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    setResult(null);
    const d = (await send({ url }, "read")) as LinkResult | null;
    if (d) { setResult(d); setUrl(""); }
  }

  async function remove() {
    if (!result) return;
    if (await send({ url: result.url, action: "remove" }, "remove")) {
      setResult(null);
      say("Taken out. Founders won't see it, and I won't add it again.");
    }
  }

  const open = result?.offers.filter((o) => o.type === "programme" && (o.status === "open" || o.status === "upcoming")).length ?? 0;

  return (
    <div className="max-w-3xl">
      <PageHeader eyebrow="Add a grant" title="Seen a good one? Paste it here.">
        I&apos;ll read the funder&apos;s page, save what it says and show it to the founders it takes.
      </PageHeader>
      <form onSubmit={add} className="flex flex-col gap-3 sm:flex-row">
        <label htmlFor="link" className="sr-only">Link to the grant</label>
        <input id="link" className="input flex-1" inputMode="url" autoComplete="off" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button className="btn-primary" disabled={!!busy || !url.trim()}>Read it</button>
      </form>
      {error && <p className="mt-3 text-sm text-red-700" role="alert">{error}</p>}
      {busy === "read" && <Thinking compact interval={6000} lines={["Opening the page…", "Reading who can apply and how much…", "Finding founders it suits…"]} />}

      {result && (
        <section className="anim-rise mt-8" aria-live="polite">
          {result.offers.length === 0 ? (
            <div className="card p-5 text-sm text-ink-600">I read the page but found no funding on it. If the grant has its own page, paste that one.</div>
          ) : (
            <>
              <p className="mb-3 text-[15px] text-ink-600">
                {open === 0 ? "Saved, but nothing on this page is open right now, so founders won't see it yet."
                  : result.founders === 0 ? "Saved. No founder is in the right place for it yet. I'll show it when one joins."
                  : `Saved, and passed to ${result.founders} founder${result.founders === 1 ? "" : "s"} in the right place. I'll check how well it fits each one when they next look.`}
              </p>
              <ul className="space-y-3">{result.offers.map((o) => <Offer key={o.id} o={o} />)}</ul>
              {open > 0 && <button className="btn-ghost mt-4" disabled={!!busy} onClick={() => void remove()}>Something&apos;s wrong, take it out</button>}
            </>
          )}
        </section>
      )}
    </div>
  );
}

function Offer({ o }: { o: SavedOffer }) {
  const facts = [
    ["Amount", o.amount],
    ["Closes", o.deadline ? day(o.deadline) : null],
    ["Who can apply", o.whoCanApply],
    ["Takes a share of the company", o.equity === null ? null : o.equity ? "Yes" : "No"],
  ].filter((f): f is [string, string] => !!f[1]);
  return (
    <li className="card p-5">
      <p className="font-display text-lg font-semibold leading-snug">{o.name}</p>
      {o.summary && <p className="mt-1 text-sm leading-relaxed text-ink-600">{o.summary}</p>}
      {facts.length > 0 && (
        <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto,1fr]">
          {facts.map(([k, v]) => <div key={k} className="contents"><dt className="text-ink-400">{k}</dt><dd className="-mt-2 sm:mt-0">{v}</dd></div>)}
        </dl>
      )}
      {o.quote && <p className="mt-3 text-[13px] leading-relaxed text-ink-400">From the page: &ldquo;{o.quote}&rdquo;</p>}
    </li>
  );
}
