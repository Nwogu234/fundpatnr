"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PartnerNote, Thinking, usePartner } from "@/components/partner";
import { CopyButton, EmptyState, Loading, PageHeader } from "@/components/ui";
import { TAGLINE } from "@/components/Logo";
import { FREE_EXPORT_LIMIT, useWorkspace } from "@/lib/store";
import { buildGrantAnswers, buildPitchSlides, TEMPLATES, unfilled } from "@/lib/templates";
import type { GrantBrief, PitchFacts, Slide } from "@/lib/types";

type Tab = "story" | "deck" | "grant" | "vault";
type PackKey = "slides" | "grantAnswers";

const EMPTY_FACTS: PitchFacts = { problem: "", solution: "", traction: "", team: "", market: "", model: "", competition: "", whyNow: "", milestone: "", notes: "" };
const EMPTY_BRIEF: GrantBrief = { programme: "", about: "", questions: "" };

/** The questions Claude needs answered to write a specific pitch, in the order an investor reads one. */
const FACT_FIELDS: { key: keyof PitchFacts; label: string; hint: string; rows?: number }[] = [
  { key: "problem", label: "The problem", hint: "Who has it, how often, and what it costs them today. A real example helps." },
  { key: "solution", label: "How it works", hint: "What someone does with your product, and the moment they get it." },
  { key: "traction", label: "Proof so far", hint: "Numbers, pilots, waitlist, revenue, a customer quote. Small and real beats big and vague." },
  { key: "team", label: "Team", hint: "Who you are, and why you're the person to fix this. Co-founders and advisers too." },
  { key: "market", label: "Market", hint: "Who pays, roughly how many of them there are, and what they spend now." },
  { key: "model", label: "How it makes money", hint: "Price, who pays, how often." },
  { key: "competition", label: "Alternatives", hint: "What people use today (including spreadsheets or nothing), and your honest edge." },
  { key: "whyNow", label: "Why now", hint: "What changed that makes this possible or urgent now." },
  { key: "milestone", label: "12-month milestone", hint: "What will be true a year after the money lands." },
  { key: "notes", label: "Anything else", hint: "Paste notes, an old deck's text or a past application. I'll pull out what's useful.", rows: 5 },
];

const DECK_LINES = ["Reading your story…", "Finding the strongest proof you've got…", "Writing one idea per slide…", "Checking every number came from you…"];
const GRANT_LINES = ["Reading the application form…", "Matching your story to each question…", "Writing to the word limits…", "Checking every number came from you…"];
const QUICK_REWRITES = ["Shorter", "More specific", "Plainer words", "Stronger opening line"];

const words = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);
const filledFacts = (f?: PitchFacts) => (f ? Object.values(f).filter((v) => v.trim()).length : 0);

export default function PitchPage() {
  const { ws, update, ready, isPro, consumeExport, config } = useWorkspace();
  const { say, celebrate } = usePartner();
  const [tab, setTab] = useState<Tab | null>(null);
  const [printing, setPrinting] = useState<null | "deck" | "grant">(null);
  const [writing, setWriting] = useState<null | "deck" | "grant">(null);
  const [rewriting, setRewriting] = useState<string | null>(null);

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

  const ai = config.ai;
  const facts = ws.pitchFacts ?? EMPTY_FACTS;
  const brief = ws.grantBrief ?? EMPTY_BRIEF;
  // Until Claude has written a deck, a founder starts on their story.
  const activeTab: Tab = tab ?? (ai && !ws.slides?.some((x) => x.by === "ai") ? "story" : "deck");
  const slides = ws.slides ?? [];
  const grant = ws.grantAnswers ?? [];
  const company = ws.intake.companyName || "Your company";
  const exportsLeft = Math.max(0, FREE_EXPORT_LIMIT - ws.exportsUsed);

  const asText = (items: Slide[], heading: string) =>
    `${company}: ${heading}\nPrepared with FundPatnr\n\n` + items.map((s) => `${s.title}${s.question ? `\n${s.question}` : ""}\n${s.body}`).join("\n\n");

  const editSlide = (key: "slides" | "grantAnswers", idx: number, field: keyof Slide, value: string) =>
    update((w) => ({ ...w, [key]: (w[key] ?? []).map((s, k) => (k === idx ? { ...s, [field]: value } : s)) }));

  const post = async (payload: object) => {
    try {
      const r = await fetch("/api/ai/pitch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ intake: ws.intake, briefing: ws.briefing, facts, ...payload }),
      });
      const data = (await r.json().catch(() => ({}))) as Record<string, unknown>;
      if (!r.ok) {
        say(typeof data.error === "string" ? data.error : "I couldn't write that just now. Your current version is untouched.");
        return null;
      }
      return data;
    } catch {
      say("I lost the connection while writing. Your current version is untouched.");
      return null;
    }
  };

  const writeDeck = async () => {
    if (slides.some((x) => x.by === "ai") && !confirm("Write a fresh deck? Your edits on the current one will be replaced.")) return;
    setTab("deck");
    setWriting("deck");
    const data = await post({ kind: "deck" });
    setWriting(null);
    if (!data || !Array.isArray(data.slides)) return;
    const gaps = Array.isArray(data.gaps) ? (data.gaps as string[]) : [];
    update((w) => ({ ...w, slides: data.slides as Slide[], packGaps: { ...w.packGaps, deck: gaps } }));
    celebrate("Your deck is written. Read it out loud once: anything you wouldn't say to an investor, change.", null, false);
  };

  const writeGrant = async () => {
    if (grant.some((x) => x.by === "ai") && !confirm("Write fresh answers? Your edits on the current ones will be replaced.")) return;
    setWriting("grant");
    const data = await post({ kind: "grant", brief });
    setWriting(null);
    if (!data || !Array.isArray(data.answers)) return;
    const gaps = Array.isArray(data.gaps) ? (data.gaps as string[]) : [];
    update((w) => ({ ...w, grantAnswers: data.answers as Slide[], packGaps: { ...w.packGaps, grant: gaps } }));
    celebrate("Your answers are written. Check each one answers the question asked, then fill any brackets.", null, false);
  };

  const rewrite = async (key: PackKey, idx: number, instruction: string) => {
    const section = (ws[key] ?? [])[idx];
    if (!section) return;
    setRewriting(`${key}-${idx}`);
    const data = await post({ kind: "rewrite", target: key === "slides" ? "deck" : "grant", section, instruction, brief });
    setRewriting(null);
    if (!data || typeof data.body !== "string") return;
    update((w) => ({ ...w, [key]: (w[key] ?? []).map((x, k) => (k === idx ? { ...x, body: data.body as string, by: "ai" } : x)) }));
  };

  const setFact = (k: keyof PitchFacts, v: string) => update((w) => ({ ...w, pitchFacts: { ...EMPTY_FACTS, ...w.pitchFacts, [k]: v } }));
  const setBrief = (patch: Partial<GrantBrief>) => update((w) => ({ ...w, grantBrief: { ...EMPTY_BRIEF, ...w.grantBrief, ...patch } }));
  const grantTargets = ws.targets.filter((t) => t.kind === "grant");

  const regenerate = (key: PackKey) => {
    if (!confirm("Rebuild from your answers? Your edits on this tab will be replaced.")) return;
    update((w) => ({ ...w, [key]: key === "slides" ? buildPitchSlides(w.intake, w.briefing) : buildGrantAnswers(w.intake), packGaps: { ...w.packGaps, [key === "slides" ? "deck" : "grant"]: [] } }));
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
        {ai ? (
          <>Tell me your story once and I&apos;ll write your deck and grant answers from it. Anything I don&apos;t know stays in a <mark className="rounded bg-mint-50 px-1 text-mint-700">[bracket]</mark> for you to fill, so nothing is made up.</>
        ) : (
          <>Everything below already has your details in it. Replace each <mark className="rounded bg-mint-50 px-1 text-mint-700">[bracket]</mark> with a real number or name, then copy it or save a PDF.</>
        )}
        {!isPro && (
          <span className="mt-2 block text-xs text-ink-400">
            {exportsLeft} of {FREE_EXPORT_LIMIT} free copies or exports left. Pro is unlimited.
          </span>
        )}
      </PageHeader>

      <div className="no-print mb-6 flex gap-2 overflow-x-auto border-b border-ink-100">
        {(
          [
            ["story", "Your story"],
            ["deck", "10-slide deck"],
            ["grant", "Grant answers"],
            ["vault", "Emails and memo"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`-mb-px shrink-0 border-b-2 px-4 py-3 text-sm transition-colors ${activeTab === id ? "border-ink font-medium text-ink" : "border-transparent text-ink-400 hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === "story" && (
        <div className="anim-rise-sm max-w-3xl">
          <p className="mb-5 text-sm text-ink-600">
            {ai
              ? "The more real detail you give me, the fewer brackets you'll have to fill. Skip anything you don't know yet. It saves as you type."
              : "Write your story here so it's in one place. When you're signed in, Claude uses it to write your deck and grant answers."}
          </p>
          <div className="grid gap-4">
            {FACT_FIELDS.map((f) => (
              <label key={f.key} className="block">
                <span className="font-display text-[15px] font-semibold text-ink">{f.label}</span>
                <span className="mt-0.5 block text-xs text-ink-400">{f.hint}</span>
                <textarea className="input mt-2 text-sm leading-relaxed" rows={f.rows ?? 2} value={facts[f.key]} maxLength={f.key === "notes" ? 6000 : 1500} onChange={(e) => setFact(f.key, e.target.value)} />
              </label>
            ))}
          </div>
          {ai && (
            <div className="mt-6 flex flex-wrap gap-2">
              <button className="btn-primary" onClick={writeDeck} disabled={!!writing}>Write my deck</button>
              <button className="btn-ghost" onClick={() => setTab("grant")}>Write grant answers</button>
            </div>
          )}
        </div>
      )}

      {activeTab === "vault" && (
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

      {activeTab === "deck" && writing === "deck" && (
        <div className="card">
          <Thinking lines={DECK_LINES} interval={4000} compact />
          <p className="-mt-4 pb-8 text-center text-xs text-ink-400">This takes about a minute.</p>
        </div>
      )}

      {activeTab === "deck" && writing !== "deck" && (
        <PackEditor
          items={slides}
          numbered
          gaps={ws.packGaps?.deck}
          onGapsClick={() => setTab("story")}
          onEdit={(i, f, v) => editSlide("slides", i, f, v)}
          onRewrite={ai ? (i, ins) => rewrite("slides", i, ins) : undefined}
          rewritingIdx={rewriting?.startsWith("slides-") ? Number(rewriting.split("-")[1]) : null}
          intro={
            ai && !slides.some((x) => x.by === "ai")
              ? "This is the starter outline. Fill in Your story, then let me write the real thing."
              : undefined
          }
          actions={
            <>
              {ai ? (
                <button className="btn-mint !py-1.5 text-xs" onClick={writeDeck} disabled={!!writing}>
                  {slides.some((x) => x.by === "ai") ? "Write it again" : "Write it with Claude"}
                </button>
              ) : (
                <button className="btn-ghost" onClick={() => regenerate("slides")}>Rebuild</button>
              )}
              <CopyButton text={asText(slides, "10-slide deck")} label="Copy all" onBeforeCopy={copied(slides.reduce((n, x) => n + unfilled(x.body).length, 0))} />
              <button className="btn-primary !py-1.5 text-xs" onClick={() => printPack("deck")}>Save PDF</button>
            </>
          }
        />
      )}

      {activeTab === "grant" && ai && (
        <div className="card anim-rise-sm mb-6 p-5">
          <h3 className="font-display text-lg font-semibold">Which grant are you applying for?</h3>
          <p className="mt-1 text-sm text-ink-600">Paste the questions from the real application form and I&apos;ll answer each one, inside its word limit. Leave it empty for answers to the usual grant questions.</p>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <label className="block">
              <span className="label">Programme</span>
              {grantTargets.length > 0 && (
                <select
                  className="input mt-1.5 text-sm"
                  value={grantTargets.find((t) => brief.programme === `${t.name} (${t.org})`)?.id ?? ""}
                  onChange={(e) => {
                    const t = grantTargets.find((x) => x.id === e.target.value);
                    setBrief(t ? { programme: `${t.name} (${t.org})`, about: [t.thesis, t.timing].filter(Boolean).join(" ") } : { programme: "", about: "" });
                  }}
                >
                  <option value="">Choose from your matches, or type below</option>
                  {grantTargets.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              )}
              <input className="input mt-1.5 text-sm" placeholder="e.g. Innovate UK Smart Grants" value={brief.programme} maxLength={300} onChange={(e) => setBrief({ programme: e.target.value })} />
            </label>
            <label className="block">
              <span className="label">What it funds (optional)</span>
              <textarea className="input mt-1.5 text-sm" rows={3} placeholder="Paste the programme's aims or scope" value={brief.about} maxLength={2000} onChange={(e) => setBrief({ about: e.target.value })} />
            </label>
          </div>
          <label className="mt-4 block">
            <span className="label">The application questions</span>
            <textarea
              className="input mt-1.5 text-sm leading-relaxed"
              rows={6}
              placeholder={"Paste the questions as they appear on the form, with any word limits. For example:\n1. What is the problem or opportunity? (300 words)\n2. What is innovative about your project? (400 words)"}
              value={brief.questions}
              maxLength={12000}
              onChange={(e) => setBrief({ questions: e.target.value })}
            />
          </label>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button className="btn-mint" onClick={writeGrant} disabled={!!writing}>
              {grant.some((x) => x.by === "ai") ? "Write the answers again" : "Write my answers"}
            </button>
            {filledFacts(ws.pitchFacts) < 3 && (
              <button className="btn-link text-ink-600" onClick={() => setTab("story")}>Add more to Your story first for stronger answers</button>
            )}
          </div>
        </div>
      )}

      {activeTab === "grant" && writing === "grant" && (
        <div className="card">
          <Thinking lines={GRANT_LINES} interval={5000} compact />
          <p className="-mt-4 pb-8 text-center text-xs text-ink-400">This takes about a minute.</p>
        </div>
      )}

      {activeTab === "grant" && writing !== "grant" && (
        <PackEditor
          items={grant}
          gaps={ws.packGaps?.grant}
          onGapsClick={() => setTab("story")}
          onEdit={(i, f, v) => editSlide("grantAnswers", i, f, v)}
          onRewrite={ai ? (i, ins) => rewrite("grantAnswers", i, ins) : undefined}
          rewritingIdx={rewriting?.startsWith("grantAnswers-") ? Number(rewriting.split("-")[1]) : null}
          intro="Grant assessors score each answer against its question. Be specific, use numbers, and stay under the word limit."
          actions={
            <>
              {!ai && <button className="btn-ghost" onClick={() => regenerate("grantAnswers")}>Rebuild</button>}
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
  gaps,
  onGapsClick,
  onRewrite,
  rewritingIdx,
}: {
  items: Slide[];
  onEdit: (idx: number, field: keyof Slide, v: string) => void;
  actions: React.ReactNode;
  intro?: string;
  numbered?: boolean;
  gaps?: string[];
  onGapsClick?: () => void;
  onRewrite?: (idx: number, instruction: string) => void;
  rewritingIdx?: number | null;
}) {
  return (
    <div className="anim-rise-sm">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-ink-600">{intro ?? "One idea per slide. Most investors spend about three minutes on a deck, so cut anything that doesn't earn its place."}</p>
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      </div>
      {gaps && gaps.length > 0 && (
        <PartnerNote className="mb-5" animate={false}>
          <span className="font-medium">To make this stronger, tell me:</span>
          <ul className="mt-1.5 list-disc space-y-1 pl-5">
            {gaps.map((g, i) => (
              <li key={i}>{g}</li>
            ))}
          </ul>
          {onGapsClick && (
            <button className="btn-link mt-2" onClick={onGapsClick}>
              Add it to Your story
            </button>
          )}
        </PartnerNote>
      )}
      <div className="stagger grid gap-4 md:grid-cols-2">
        {items.map((s, i) => (
          <SectionCard key={i} s={s} i={i} numbered={numbered} onEdit={onEdit} onRewrite={onRewrite} busy={rewritingIdx === i} />
        ))}
      </div>
    </div>
  );
}

function SectionCard({
  s,
  i,
  numbered,
  onEdit,
  onRewrite,
  busy,
}: {
  s: Slide;
  i: number;
  numbered?: boolean;
  onEdit: (idx: number, field: keyof Slide, v: string) => void;
  onRewrite?: (idx: number, instruction: string) => void;
  busy: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState("");
  const gaps = unfilled(s.body).length;
  const n = words(s.body);
  const over = !!s.limit && n > s.limit;
  const go = (instruction: string) => {
    onRewrite?.(i, instruction);
    setOpen(false);
    setAsk("");
  };
  return (
    <div className="card p-5 transition-shadow focus-within:shadow-lift" style={{ ["--i" as string]: Math.min(i, 8) }}>
      <div className="flex items-center gap-2">
        {numbered && <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink text-xs font-medium text-white">{i + 1}</span>}
        <input
          className="w-full border-0 bg-transparent p-0 font-display text-lg font-semibold focus:outline-none focus:ring-0"
          value={numbered ? s.title.replace(/^\d+\.\s*/, "") : s.title}
          onChange={(e) => onEdit(i, "title", numbered ? `${i + 1}. ${e.target.value}` : e.target.value)}
          aria-label="Section title"
        />
        {s.by === "ai" && <span className="chip shrink-0 bg-mint-50 text-mint-700">Claude</span>}
      </div>
      {s.question && s.question !== s.title && <p className="mt-1.5 text-xs leading-relaxed text-ink-400">{s.question}</p>}
      <textarea
        className={`input mt-3 min-h-[130px] text-sm leading-relaxed ${busy ? "opacity-50" : ""}`}
        rows={s.limit ? Math.min(14, Math.max(6, Math.round(s.limit / 30))) : undefined}
        value={s.body}
        disabled={busy}
        onChange={(e) => onEdit(i, "body", e.target.value)}
        aria-label={`${s.title} content`}
      />
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="flex gap-3">
          {gaps > 0 ? <span className="text-ink-400">{gaps} gap{gaps > 1 ? "s" : ""} to fill</span> : <span className="anim-rise-sm font-medium text-mint-700">✓ Done</span>}
          {s.limit ? (
            <span className={over ? "font-medium text-red-600" : "text-ink-400"}>
              {n} / {s.limit} words{over ? ": over the limit" : ""}
            </span>
          ) : (
            !numbered && <span className="text-ink-400">{n} words</span>
          )}
        </span>
        {onRewrite && (
          <button className="font-medium text-ink-600 hover:text-ink" onClick={() => setOpen((o) => !o)} disabled={busy}>
            {busy ? "Rewriting…" : "Rewrite"}
          </button>
        )}
      </div>
      {open && onRewrite && (
        <div className="anim-rise-sm mt-3 rounded-xl bg-paper p-3">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_REWRITES.map((q) => (
              <button key={q} className="chip border border-ink-200 bg-white text-ink-600 hover:border-ink-300" onClick={() => go(q)}>
                {q}
              </button>
            ))}
          </div>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              go(ask);
            }}
          >
            <input className="input !py-2 text-sm" placeholder="Or say what to change, e.g. mention our NHS pilot" value={ask} maxLength={300} onChange={(e) => setAsk(e.target.value)} />
            <button className="btn-primary !py-1.5 text-xs" type="submit">Go</button>
          </form>
        </div>
      )}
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
          {!perPage && s.question && s.question !== s.title && <p className="mt-1 text-sm italic text-ink-400">{s.question}</p>}
          <div className="mt-3 h-1 w-12" style={{ background: "#10B981" }} />
          <p className={`mt-4 whitespace-pre-wrap leading-relaxed ${perPage ? "text-xl" : "text-[13pt]"}`}>{s.body}</p>
          {perPage && <p className="mt-auto pt-8 text-xs text-ink-400">{company} · {i + 1} / {items.length}</p>}
        </section>
      ))}
    </div>
  );
}
