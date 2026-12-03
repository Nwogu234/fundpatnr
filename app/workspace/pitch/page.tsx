"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePartner } from "@/components/partner";
import { CopyButton, EmptyState, Loading, PageHeader } from "@/components/ui";
import { TAGLINE } from "@/components/Logo";
import { FREE_EXPORT_LIMIT, useWorkspace } from "@/lib/store";
import { buildGrantAnswers, buildPitchSlides, TEMPLATES, unfilled } from "@/lib/templates";
import type { Slide } from "@/lib/types";

type Tab = "vault" | "deck" | "grant";

export default function PitchPage() {
  const { ws, update, ready, isPro, consumeExport } = useWorkspace();
  const { say } = usePartner();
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

  if (!ready) return <Loading />;
  if (!ws.briefing)
    return (
      <EmptyState
        title="I'll write these with you"
        body="Answer the four plan questions first. Then every email, slide and grant answer arrives with your details already in it, and only the gaps left for you."
        action={<Link href="/workspace" className="btn-primary">Answer 4 questions</Link>}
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
    if (!confirm("Rebuild from your answers? Your edits on this tab will be replaced.")) return;
    update((w) => ({ ...w, [key]: key === "slides" ? buildPitchSlides(w.intake, w.briefing) : buildGrantAnswers(w.intake) }));
  };

  const printPack = (which: "deck" | "grant") => {
    if (consumeExport()) {
      say("Opening the print dialog. Choose \u201cSave as PDF\u201d to keep a copy.");
      setPrinting(which);
    }
  };

  const copied = (gaps: number) => () => {
    const ok = consumeExport();
    if (ok) say(gaps ? `Copied. Fill the ${gaps} bracket${gaps > 1 ? "s" : ""} before it goes out.` : "Copied. That one's ready to send.");
    return ok;
  };

  const vaultGaps = TEMPLATES.reduce((n, tpl) => n + unfilled(tpl.render(ws.intake, ws.briefing)).length, 0);
  const note =
    vaultGaps === 0
      ? "No gaps left in your emails or memo. Send the memo before any call: many angels read it instead of a deck."
      : `There are ${vaultGaps} brackets across your emails and memo. Fill the numbers first. They do more persuading than any adjective.`;

  return (
    <div>
      <PageHeader eyebrow="Pitch pack" title="Write it once. Use it everywhere." note={note}>
        Everything below already has your details in it. Replace each <mark className="rounded bg-mint-50 px-1 text-mint-700">[bracket]</mark> with a real number or name, then copy it or save a PDF.
        {!isPro && (
          <span className="mt-2 block text-xs text-ink-400">
            {exportsLeft} of {FREE_EXPORT_LIMIT} free copies or exports left. Pro is unlimited.
          </span>
        )}
      </PageHeader>

      <div className="no-print mb-6 flex gap-2 overflow-x-auto border-b border-ink-100">
        {(
          [
            ["vault", "Emails and memo"],
            ["deck", "10-slide deck"],
            ["grant", "Grant answers"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`-mb-px shrink-0 border-b-2 px-4 py-3 text-sm transition-colors ${tab === id ? "border-ink font-medium text-ink" : "border-transparent text-ink-400 hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "vault" && (
        <div className="stagger grid gap-5 lg:grid-cols-2">
          {TEMPLATES.map((tpl, k) => {
            const text = tpl.render(ws.intake, ws.briefing);
            const gaps = unfilled(text).length;
            return (
              <article key={tpl.id} className="card lift flex flex-col p-5" style={{ ["--i" as string]: k }}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="chip bg-ink-50 text-ink-600">{tpl.category}</span>
                    <h3 className="mt-2 font-display text-lg font-semibold">{tpl.title}</h3>
                    <p className="text-sm text-ink-400">{tpl.whenToUse}</p>
                  </div>
                  <CopyButton text={text} onBeforeCopy={copied(gaps)} />
                </div>
                <pre className="mt-4 max-h-72 flex-1 overflow-auto whitespace-pre-wrap rounded-xl bg-paper p-4 font-sans text-[13.5px] leading-relaxed text-ink-600">{text}</pre>
                <p className={`mt-2 text-xs ${gaps ? "text-ink-400" : "font-medium text-mint-700"}`}>{gaps ? `${gaps} gap${gaps > 1 ? "s" : ""} to fill before you send` : "✓ Ready to send"}</p>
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
              <button className="btn-ghost" onClick={() => regenerate("slides")}>Rebuild</button>
              <CopyButton text={asText(slides, "10-slide deck")} label="Copy all" onBeforeCopy={copied(slides.reduce((n, x) => n + unfilled(x.body).length, 0))} />
              <button className="btn-primary !py-1.5 text-xs" onClick={() => printPack("deck")}>Save PDF</button>
            </>
          }
        />
      )}

      {tab === "grant" && (
        <PackEditor
          items={grant}
          onEdit={(i, f, v) => editSlide("grantAnswers", i, f, v)}
          intro="UK innovation grant forms, Innovate UK included, score answers under headings like these. Be specific, use numbers, and stay under the word limit."
          actions={
            <>
              <button className="btn-ghost" onClick={() => regenerate("grantAnswers")}>Rebuild</button>
              <CopyButton text={asText(grant, "Grant Application Answers")} label="Copy all" onBeforeCopy={copied(grant.reduce((n, x) => n + unfilled(x.body).length, 0))} />
              <button className="btn-primary !py-1.5 text-xs" onClick={() => printPack("grant")}>Save PDF</button>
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
    <div className="anim-rise-sm">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-ink-600">{intro ?? "One idea per slide. Most investors spend about three minutes on a deck, so cut anything that doesn't earn its place."}</p>
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      </div>
      <div className="stagger grid gap-4 md:grid-cols-2">
        {items.map((s, i) => (
          <div key={i} className="card p-5 transition-shadow focus-within:shadow-lift" style={{ ["--i" as string]: Math.min(i, 8) }}>
            <div className="flex items-center gap-2">
              {numbered && <span className="grid h-6 w-6 place-items-center rounded-full bg-ink text-xs font-medium text-white">{i + 1}</span>}
              <input
                className="w-full border-0 bg-transparent p-0 font-display text-lg font-semibold focus:outline-none focus:ring-0"
                value={numbered ? s.title.replace(/^\d+\.\s*/, "") : s.title}
                onChange={(e) => onEdit(i, "title", numbered ? `${i + 1}. ${e.target.value}` : e.target.value)}
                aria-label="Section title"
              />
            </div>
            <textarea className="input mt-3 min-h-[130px] text-sm leading-relaxed" value={s.body} onChange={(e) => onEdit(i, "body", e.target.value)} aria-label={`${s.title} content`} />
            {unfilled(s.body).length > 0 ? (
              <p className="mt-1.5 text-xs text-ink-400">{unfilled(s.body).length} gap{unfilled(s.body).length > 1 ? "s" : ""} to fill</p>
            ) : (
              <p className="anim-rise-sm mt-1.5 text-xs font-medium text-mint-700">✓ Done</p>
            )}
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
        <h1 className="mt-3 font-display text-4xl font-semibold">{company}</h1>
        <p className="mt-2 text-sm text-ink-400">Prepared with FundPatnr. {TAGLINE}.</p>
      </div>
      {items.map((s, i) => (
        <section key={i} className={perPage ? "print-slide flex min-h-[90vh] flex-col justify-center" : "mb-6 break-inside-avoid"}>
          <h2 className={`font-display font-semibold ${perPage ? "text-3xl" : "text-xl"}`}>{s.title}</h2>
          <div className="mt-3 h-1 w-12" style={{ background: "#10B981" }} />
          <p className={`mt-4 whitespace-pre-wrap leading-relaxed ${perPage ? "text-xl" : "text-[13pt]"}`}>{s.body}</p>
          {perPage && <p className="mt-auto pt-8 text-xs text-ink-400">{company} · {i + 1} / {items.length}</p>}
        </section>
      ))}
    </div>
  );
}
