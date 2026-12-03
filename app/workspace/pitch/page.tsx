"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CopyButton, EmptyState, PageHeader } from "@/components/ui";
import { TAGLINE } from "@/components/Logo";
import { FREE_EXPORT_LIMIT, useWorkspace } from "@/lib/store";
import { buildGrantAnswers, buildPitchSlides, TEMPLATES, unfilled } from "@/lib/templates";
import type { Slide } from "@/lib/types";

type Tab = "vault" | "deck" | "grant";

export default function PitchPage() {
  const { ws, update, ready, isPro, consumeExport } = useWorkspace();
  const [tab, setTab] = useState<Tab>("vault");
  const [printing, setPrinting] = useState<null | "deck" | "grant">(null);

  // Build editable packs from the intake on first visit.
  useEffect(() => {
    if (!ready || !ws.briefing) return;
    if (!ws.slides || !ws.grantAnswers) {
      update((w) => ({
        ...w,
        slides: w.slides ?? buildPitchSlides(w.intake, w.briefing),
        grantAnswers: w.grantAnswers ?? buildGrantAnswers(w.intake),
      }));
    }
  }, [ready, ws.briefing, ws.slides, ws.grantAnswers, update]);

  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(null);
    window.addEventListener("afterprint", done);
    const t = setTimeout(() => window.print(), 50);
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", done);
    };
  }, [printing]);

  if (!ready) return <div className="h-96 animate-pulse rounded-2xl bg-ink-50" />;
  if (!ws.briefing)
    return (
      <EmptyState
        title="Your templates fill themselves in"
        body="Answer the 4 Ground Your Feet questions first. Every template, slide and grant answer is pre-filled with your details."
        action={<Link href="/workspace" className="btn-accent">Start the 4 questions</Link>}
      />
    );

  const slides = ws.slides ?? [];
  const grant = ws.grantAnswers ?? [];
  const company = ws.intake.companyName || "Your company";
  const exportsLeft = Math.max(0, FREE_EXPORT_LIMIT - ws.exportsUsed);

  const asText = (items: Slide[], heading: string) =>
    `${company}: ${heading}\nPrepared with FundPatnr\n\n` + items.map((s) => `${s.title}\n${s.body}`).join("\n\n");

  const editSlide = (key: "slides" | "grantAnswers", idx: number, field: keyof Slide, value: string) =>
    update((w) => ({ ...w, [key]: (w[key] ?? []).map((s, k) => (k === idx ? { ...s, [field]: value } : s)) }));

  const regenerate = (key: "slides" | "grantAnswers") => {
    if (!confirm("Rebuild from your intake answers? Your edits on this tab will be replaced.")) return;
    update((w) => ({ ...w, [key]: key === "slides" ? buildPitchSlides(w.intake, w.briefing) : buildGrantAnswers(w.intake) }));
  };

  const printPack = (which: "deck" | "grant") => {
    if (consumeExport()) setPrinting(which);
  };

  return (
    <div>
      <PageHeader eyebrow="Step 3 · Proven Template Vault & Pitch Pack" title="Battle-tested templates, already filled in with your details.">
        Edit anything. Fill the <mark className="rounded bg-amber-100 px-1 text-amber-800">[brackets]</mark> with your real numbers, then copy or export a clean PDF.
        {!isPro && (
          <span className="mt-2 block text-xs text-ink-400">
            Free plan: {exportsLeft} of {FREE_EXPORT_LIMIT} copies/exports left. Pro is unlimited.
          </span>
        )}
      </PageHeader>

      <div className="no-print mb-6 flex gap-2 overflow-x-auto border-b border-ink-100">
        {(
          [
            ["vault", "Template Vault"],
            ["deck", "10-Slide Pitch Pack"],
            ["grant", "Tailored Grant Answers"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`-mb-px shrink-0 border-b-2 px-4 py-2.5 text-sm font-semibold ${tab === id ? "border-mint text-ink" : "border-transparent text-ink-400 hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "vault" && (
        <div className="grid gap-5 lg:grid-cols-2">
          {TEMPLATES.map((tpl) => {
            const text = tpl.render(ws.intake, ws.briefing);
            const gaps = unfilled(text).length;
            return (
              <article key={tpl.id} className="card flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="chip bg-ink-50 text-ink-600">{tpl.category}</span>
                    <h3 className="mt-2 font-serif text-lg font-semibold">{tpl.title}</h3>
                    <p className="text-sm text-ink-400">{tpl.whenToUse}</p>
                  </div>
                  <CopyButton text={text} onBeforeCopy={consumeExport} />
                </div>
                <pre className="mt-4 max-h-72 flex-1 overflow-auto whitespace-pre-wrap rounded-xl bg-paper p-4 font-sans text-[13.5px] leading-relaxed text-ink-600">{text}</pre>
                <p className="mt-2 text-xs text-ink-400">{gaps ? `${gaps} placeholder${gaps > 1 ? "s" : ""} to fill before sending` : "Ready to send"}</p>
              </article>
            );
          })}
        </div>
      )}

      {tab === "deck" && (
        <PackEditor
          items={slides}
          numbered
          onEdit={(i, f, v) => editSlide("slides", i, f, v)}
          actions={
            <>
              <button className="btn-ghost" onClick={() => regenerate("slides")}>Rebuild from intake</button>
              <CopyButton text={asText(slides, "10-Slide Pitch Pack")} label="Copy all" onBeforeCopy={consumeExport} />
              <button className="btn-primary !py-1.5 text-xs" onClick={() => printPack("deck")}>Print / Save PDF</button>
            </>
          }
        />
      )}

      {tab === "grant" && (
        <PackEditor
          items={grant}
          onEdit={(i, f, v) => editSlide("grantAnswers", i, f, v)}
          intro="Most UK innovation grant forms (Innovate UK and similar) score answers like these. Keep each answer specific, measurable and under the portal's word limit."
          actions={
            <>
              <button className="btn-ghost" onClick={() => regenerate("grantAnswers")}>Rebuild from intake</button>
              <CopyButton text={asText(grant, "Grant Application Answers")} label="Copy all" onBeforeCopy={consumeExport} />
              <button className="btn-primary !py-1.5 text-xs" onClick={() => printPack("grant")}>Print / Save PDF</button>
            </>
          }
        />
      )}

      {printing && (
        <div className="print-only print-area bg-white p-0 text-ink">
          <PrintPack company={company} title={printing === "deck" ? "Pitch Pack" : "Grant Application Answers"} items={printing === "deck" ? slides : grant} perPage={printing === "deck"} />
        </div>
      )}
    </div>
  );
}

function PackEditor({
  items,
  onEdit,
  actions,
  intro,
  numbered,
}: {
  items: Slide[];
  onEdit: (idx: number, field: keyof Slide, v: string) => void;
  actions: React.ReactNode;
  intro?: string;
  numbered?: boolean;
}) {
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-ink-600">{intro ?? "Each slide is one idea. Edit the text, then export. Investors read decks in under 3 minutes, so keep it tight."}</p>
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {items.map((s, i) => (
          <div key={i} className="card p-5">
            <div className="flex items-center gap-2">
              {numbered && <span className="grid h-6 w-6 place-items-center rounded-md bg-ink text-xs font-bold text-white">{i + 1}</span>}
              <input
                className="w-full border-0 bg-transparent p-0 font-serif text-lg font-semibold focus:outline-none focus:ring-0"
                value={numbered ? s.title.replace(/^\d+\.\s*/, "") : s.title}
                onChange={(e) => onEdit(i, "title", numbered ? `${i + 1}. ${e.target.value}` : e.target.value)}
                aria-label="Section title"
              />
            </div>
            <textarea className="input mt-3 min-h-[130px] text-sm leading-relaxed" value={s.body} onChange={(e) => onEdit(i, "body", e.target.value)} aria-label={`${s.title} content`} />
            {unfilled(s.body).length > 0 && <p className="mt-1.5 text-xs text-amber-700">{unfilled(s.body).length} placeholder(s) to fill</p>}
          </div>
        ))}
      </div>
    </div>
  );
}

function PrintPack({ company, title, items, perPage }: { company: string; title: string; items: Slide[]; perPage: boolean }) {
  return (
    <div className="font-sans">
      <div className={perPage ? "print-slide flex min-h-[90vh] flex-col justify-center" : "mb-8"}>
        <p style={{ color: "#10B981" }} className="text-xs font-bold uppercase tracking-[0.2em]">FundPatnr · {title}</p>
        <h1 className="mt-3 font-serif text-4xl font-semibold">{company}</h1>
        <p className="mt-2 text-sm text-ink-400">Prepared with FundPatnr. {TAGLINE}.</p>
      </div>
      {items.map((s, i) => (
        <section key={i} className={perPage ? "print-slide flex min-h-[90vh] flex-col justify-center" : "mb-6 break-inside-avoid"}>
          <h2 className={`font-serif font-semibold ${perPage ? "text-3xl" : "text-xl"}`}>{s.title}</h2>
          <div className="mt-3 h-1 w-12" style={{ background: "#10B981" }} />
          <p className={`mt-4 whitespace-pre-wrap leading-relaxed ${perPage ? "text-xl" : "text-[13pt]"}`}>{s.body}</p>
          {perPage && <p className="mt-auto pt-8 text-xs text-ink-400">{company} · {i + 1} / {items.length}</p>}
        </section>
      ))}
    </div>
  );
}
