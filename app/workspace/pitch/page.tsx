"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { PartnerNote, Thinking, usePartner } from "@/components/partner";
import { StoryFields, useResearchList } from "@/components/research";
import { WhyYouStrip } from "@/components/why-you";
import { CopyButton, EmptyState, Loading, PageHeader } from "@/components/ui";
import { TAGLINE } from "@/components/Logo";
import { downloadPptx, SlideView, SummaryPage } from "@/components/pitch-docs";
import { SpeakArea, SpeakInput } from "@/components/SpeakField";
import { FREE_EXPORT_LIMIT, useWorkspace } from "@/lib/store";
import { buildGrantAnswers, buildPitchSlides, buildSummary, TEMPLATES, unfilled } from "@/lib/templates";
import { cleanDesign, DEFAULT_DESIGN, DESIGN_ROUNDS, FONT_IDS, FONTS, LAYOUT_IDS, LAYOUTS, slideStyle, THEME_IDS, THEMES, withBrand } from "@/lib/deck-design";
import { EMPTY_FACTS, researchHref } from "@/lib/research";
import type { DeckDesign, DeckVersion, GrantBrief, InvestorSummary, PitchFacts, Slide, SlideLayout, SlideTone } from "@/lib/types";

type Tab = "story" | "summary" | "deck" | "grant" | "vault";
type PackKey = "slides" | "grantAnswers";
type Printable = "deck" | "summary" | "grant";

/** What each document is for, in plain words, for founders who are new to raising money. */
const DOC_INFO: Record<Exclude<Tab, "story">, { what: string; when: string }> = {
  summary: {
    what: "Your whole business on one page, sometimes called a one-pager or investor memo.",
    when: "Attach it to your first email. Many angels decide from this page alone whether to take a call.",
  },
  deck: {
    what: "About 10 slides that tell the same story more visually: problem, solution, proof, market, team and the ask.",
    when: "Send it when an investor asks for more, and share your screen with it on the call.",
  },
  grant: {
    what: "Written answers to a grant's application form. Grants don't use decks: assessors score each answer against its question.",
    when: "Paste them into the funder's form before the deadline.",
  },
  vault: {
    what: "Short first emails, LinkedIn notes and follow-ups.",
    when: "Use them to start the conversation. Outreach writes one for each investor you choose.",
  },
};

const EMPTY_BRIEF: GrantBrief = { programme: "", about: "", questions: "" };

/** The questions Claude needs answered to write a specific pitch, in the order an investor reads one. */
const FACT_FIELDS: { key: keyof PitchFacts; label: string; hint: string; example?: string; rows?: number }[] = [
  { key: "problem", label: "What problem does your business solve, and who has it?", hint: "Say how often it happens and what it costs them in time or money.", example: "Independent physio clinics lose about 5 appointments a week to no-shows, roughly £250." },
  { key: "solution", label: "How does your product or service work?", hint: "Describe what a customer does, step by step.", example: "Patients book online. The app texts them the day before, and offers cancelled slots to a waiting list." },
  { key: "traction", label: "What results does your business have so far?", hint: "Sales, users, trials, a waiting list or a customer quote. Small numbers are fine.", example: "12 clinics have tried it and 4 pay £40 a month." },
  { key: "team", label: "Who is on your team, and what experience do they have?", hint: "Include yourself, any co-founders and any advisers.", example: "I ran a physio clinic for 6 years. My co-founder has built two booking apps." },
  { key: "market", label: "How many possible customers are there, and what do they spend now?", hint: "A rough number is fine. Say where it comes from if you know.", example: "About 300 independent clinics in our region, most paying £30 to £60 a month for booking software." },
  { key: "model", label: "How does your business make money?", hint: "Say who pays, how much and how often.", example: "Each clinic pays £40 a month." },
  { key: "competition", label: "What do customers use today instead, and why is yours better?", hint: "This can be another company, a spreadsheet or doing nothing.", example: "Most use a paper diary or a general booking tool. Neither fills cancelled slots." },
  { key: "whyNow", label: "Why is now a good time to start this business?", hint: "For example a new law, a new technology or a change in what customers do. Skip it if nothing comes to mind.", example: "Since the pandemic, most patients expect to book online." },
  { key: "milestone", label: "What will your business have achieved one year after you get funding?", hint: "One or two results with numbers.", example: "100 paying clinics and £4,000 a month in sales." },
  { key: "notes", label: "Is there anything else funders should know? (optional)", hint: "You can paste notes, the text of an old pitch deck or a past application. I'll use what helps.", rows: 5 },
];

const DECK_LINES = ["Reading your answers…", "Finding your best results…", "Writing one idea per slide…", "Checking every number came from you…"];
const GRANT_LINES = ["Reading the application form…", "Matching your answers to each question…", "Writing to the word limits…", "Checking every number came from you…"];
const QUICK_REWRITES = ["Shorter", "More specific", "Plainer words", "Stronger opening line"];
const REDESIGN_LINES = ["Reading your feedback…", "Trying colours and layouts…", "Redesigning every slide…", "Checking every number came from you…"];
const QUICK_FEEDBACK = ["Bolder and more colourful", "Cleaner and more minimal", "Warmer colours", "Make the numbers bigger", "Add a customer quote slide", "More visual, fewer words"];
const LAYOUT_NAMES: Record<SlideLayout, string> = {
  title: "Cover",
  statement: "Big statement",
  points: "Headline and points",
  big_number: "Big number",
  split: "Split panel",
  quote: "Quote",
  steps: "Steps",
  cards: "Cards",
};

const words = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);
const filledFacts = (f?: PitchFacts) => (f ? Object.values(f).filter((v) => v.trim()).length : 0);

export default function PitchPage() {
  const { ws, update, ready, isPro, consumeExport, config } = useWorkspace();
  const { say, celebrate } = usePartner();
  const [tab, setTab] = useState<Tab | null>(null);
  const [printing, setPrinting] = useState<null | Printable>(null);
  const [openSlide, setOpenSlide] = useState<number | null>(null);
  const [writing, setWriting] = useState<null | "deck" | "grant" | "redesign">(null);
  const [feedback, setFeedback] = useState("");
  const [rewriting, setRewriting] = useState<string | null>(null);
  // Opened from a funder's research: the deck is written or rearranged for them.
  const [forKey, setForKey] = useState("");
  const research = useResearchList();
  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get("for");
    if (k) { setForKey(k); setTab("deck"); }
  }, []);
  const forFunder = research.list.find((r) => r.key === forKey && r.status === "ready");

  // Documents links straight to one tab: /workspace/pitch?tab=deck
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "story" || t === "summary" || t === "deck" || t === "grant" || t === "vault") setTab(t);
  }, []);

  // Build editable packs from the intake on first visit.
  useEffect(() => {
    if (!ready || !ws.briefing) return;
    if (!ws.slides || !ws.grantAnswers || !ws.summary) {
      update((w) => ({
        ...w,
        slides: w.slides ?? buildPitchSlides(w.intake, w.briefing),
        grantAnswers: w.grantAnswers ?? buildGrantAnswers(w.intake),
        summary: w.summary ?? buildSummary(w.intake),
      }));
    }
  }, [ready, ws.briefing, ws.slides, ws.grantAnswers, ws.summary, update]);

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
        title="Set up your profile to get your pitch documents"
        body="It takes a couple of minutes. Then I can write your pitch deck, one-page summary, grant answers and emails using your details."
        action={<Link href="/workspace" className="btn-primary">Set up your profile</Link>}
      />
    );

  const ai = config.ai;
  const facts = { ...EMPTY_FACTS, ...ws.pitchFacts };
  const brief = ws.grantBrief ?? EMPTY_BRIEF;
  // Until Claude has written a deck, a founder starts on their story.
  const activeTab: Tab = tab ?? (ai && !ws.slides?.some((x) => x.by === "ai") ? "story" : "summary");
  const slides = ws.slides ?? [];
  const grant = ws.grantAnswers ?? [];
  const summary: InvestorSummary = ws.summary ?? buildSummary(ws.intake);
  const founderLine = [ws.intake.founderName.trim() || "[Your name]", ws.intake.location.trim()].filter(Boolean).join(" · ");
  const deckWritten = slides.some((x) => x.by === "ai");
  // The founder's own colours and logo (from their profile) unless they've picked a preset theme.
  const design: DeckDesign = withBrand(ws.deckDesign ?? DEFAULT_DESIGN, ws.profile);
  const branded = !!design.brand && design.useBrand !== false;
  const versions = ws.deckVersions ?? [];
  const roundLimit = DESIGN_ROUNDS[ws.plan === "pro" ? "pro" : "free"];
  const roundsLeft = Math.max(0, roundLimit - versions.length);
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
    if (deckWritten && !confirm("Write a fresh summary and deck? Your edits on the current ones will be replaced.")) return;
    if (activeTab !== "deck") setTab("summary");
    setWriting("deck");
    const data = await post({ kind: "deck", researchKey: forFunder?.key });
    setWriting(null);
    if (!data || !Array.isArray(data.slides)) return;
    const gaps = Array.isArray(data.gaps) ? (data.gaps as string[]) : [];
    const sum = data.summary as InvestorSummary | undefined;
    const newDesign = cleanDesign(data.design);
    const first: DeckVersion = { id: crypto.randomUUID(), round: 1, createdAt: new Date().toISOString(), design: newDesign, slides: data.slides as Slide[] };
    update((w) => ({
      ...w,
      slides: data.slides as Slide[],
      deckDesign: newDesign,
      deckVersions: [first],
      summary: sum?.sections?.length ? sum : w.summary,
      packGaps: { ...w.packGaps, deck: gaps },
    }));
    const left = roundLimit - 1;
    celebrate(`Your summary and deck are written. Look through the deck, then tell me what to change: you have ${left} redesign${left === 1 ? "" : "s"}.`, null, false);
  };

  const redesign = async (request = feedback) => {
    const fb = request.trim();
    if (!fb) {
      say("Tell me what to change first, for example “warmer colours and bigger numbers”.");
      return;
    }
    setWriting("redesign");
    const data = await post({ kind: "redesign", slides, design, feedback: fb, researchKey: forFunder?.key });
    setWriting(null);
    if (!data || !Array.isArray(data.slides)) return;
    const next = cleanDesign(data.design);
    const v: DeckVersion = { id: crypto.randomUUID(), round: versions.length + 1, createdAt: new Date().toISOString(), feedback: fb, design: next, slides: data.slides as Slide[] };
    update((w) => ({ ...w, slides: data.slides as Slide[], deckDesign: next, deckVersions: [...(w.deckVersions ?? []), v] }));
    setFeedback("");
    setOpenSlide(null);
    say(typeof data.note === "string" && data.note ? data.note : "Redesigned. Have a look.");
  };

  const restore = (v: DeckVersion) => {
    update((w) => ({ ...w, slides: v.slides, deckDesign: v.design }));
    setOpenSlide(null);
    say(`Back to version ${v.round}. Your next redesign starts from this one.`);
  };

  const setDesign = (patch: Partial<DeckDesign>) => update((w) => ({ ...w, deckDesign: cleanDesign({ ...(w.deckDesign ?? DEFAULT_DESIGN), ...patch }) }));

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

  const rewrite = async (key: PackKey | "summary", idx: number, instruction: string) => {
    const section = key === "summary" ? summary.sections[idx] : (ws[key] ?? [])[idx];
    if (!section) return;
    setRewriting(`${key}-${idx}`);
    const target = key === "slides" ? "deck" : key === "summary" ? "summary" : "grant";
    const data = await post({ kind: "rewrite", target, section, instruction, brief });
    setRewriting(null);
    if (!data) return;
    if (key === "slides") {
      const slide = data.slide as Slide | undefined;
      if (slide?.headline) update((w) => ({ ...w, slides: (w.slides ?? []).map((x, k) => (k === idx ? { ...slide, title: x.title } : x)) }));
      return;
    }
    if (typeof data.body !== "string") return;
    const body = data.body;
    if (key === "summary") {
      update((w) => {
        const cur = w.summary ?? buildSummary(w.intake);
        return { ...w, summary: { ...cur, sections: cur.sections.map((x, k) => (k === idx ? { ...x, body, by: "ai" } : x)) } };
      });
      return;
    }
    update((w) => ({ ...w, [key]: (w[key] ?? []).map((x, k) => (k === idx ? { ...x, body, by: "ai" } : x)) }));
  };

  const editSummary = (patch: Partial<InvestorSummary>) => update((w) => ({ ...w, summary: { ...(w.summary ?? buildSummary(w.intake)), ...patch } }));
  const editSummarySection = (idx: number, field: keyof Slide, value: string) =>
    editSummary({ sections: summary.sections.map((x, k) => (k === idx ? { ...x, [field]: value } : x)) });
  const editDeckSlide = (idx: number, patch: Partial<Slide>) =>
    update((w) => ({ ...w, slides: (w.slides ?? []).map((x, k) => (k === idx ? { ...x, ...patch } : x)) }));

  const pptx = async () => {
    if (!consumeExport()) return;
    try {
      await downloadPptx(slides, company, founderLine, design);
      say(design.logo ? "Downloaded, with your logo and colours. It opens in PowerPoint, Keynote, Google Slides and Canva." : "Downloaded. It opens in PowerPoint, Keynote, Google Slides and Canva, so you can add your logo and photos.");
    } catch {
      say("I couldn't build the PowerPoint file. Save PDF still works.");
    }
  };

  const setFact = (k: keyof PitchFacts, v: string) => update((w) => ({ ...w, pitchFacts: { ...EMPTY_FACTS, ...w.pitchFacts, [k]: v } }));
  const setBrief = (patch: Partial<GrantBrief>) => update((w) => ({ ...w, grantBrief: { ...EMPTY_BRIEF, ...w.grantBrief, ...patch } }));
  const grantTargets = ws.targets.filter((t) => t.kind === "grant");

  const regenerate = (key: PackKey) => {
    if (!confirm("Rebuild from your answers? Your edits on this tab will be replaced.")) return;
    update((w) => ({
      ...w,
      [key]: key === "slides" ? buildPitchSlides(w.intake, w.briefing) : buildGrantAnswers(w.intake),
      ...(key === "slides" ? { summary: buildSummary(w.intake), deckVersions: [] } : {}),
      packGaps: { ...w.packGaps, [key === "slides" ? "deck" : "grant"]: [] },
    }));
  };

  const printPack = (which: Printable) => {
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
      ? "Your emails and memo are complete. Send the memo before a call with an investor."
      : `Your emails and memo have ${vaultGaps} [brackets] where I need a detail from you. Start with the ones that ask for a number.`;

  return (
    <div>
      <PageHeader eyebrow="Pitch pack" title="Your pitch deck, one-page summary and grant answers" note={note}>
        {ai ? (
          <>Answer some questions about your business and I&apos;ll write all of these for you. Where I&apos;m missing a detail, I leave a <mark className="rounded bg-mint-50 px-1 text-mint-700">[bracket]</mark> for you to fill in. I never make details up.</>
        ) : (
          <>Everything below already has your details in it. Replace each <mark className="rounded bg-mint-50 px-1 text-mint-700">[bracket]</mark> with a real number or name, then copy it or save a PDF.</>
        )}
        {!isPro && (
          <span className="mt-2 block text-xs text-ink-400">
            {exportsLeft} of {FREE_EXPORT_LIMIT} free copies or exports left. Pro is unlimited.
          </span>
        )}
      </PageHeader>

      <WhyYouStrip use="your deck, summary and grant answers" />

      <div className="no-print mb-6 flex gap-2 overflow-x-auto border-b border-ink-100">
        {(
          [
            ["story", "About your business"],
            ["summary", "One-page summary"],
            ["deck", "Pitch deck"],
            ["grant", "Grant answers"],
            ["vault", "Emails"],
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

      {activeTab !== "story" && (
        <div className="no-print mb-5 flex gap-3 rounded-xl border border-ink-100 bg-white px-4 py-3 text-sm">
          <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-mint-50 text-[11px] font-semibold text-mint-700" aria-hidden>i</span>
          <p className="text-ink-600">
            <span className="font-medium text-ink">What it&apos;s for: </span>
            {DOC_INFO[activeTab].what} {DOC_INFO[activeTab].when}
          </p>
        </div>
      )}

      {activeTab === "story" && (
        <div className="anim-rise-sm max-w-3xl">
          <div className="card mb-6 p-5">
            <h3 className="font-display text-lg font-semibold">What investors expect from you</h3>
            <ol className="mt-3 space-y-2.5 text-sm text-ink-600">
              <li><span className="font-medium text-ink">1. A one-page summary.</span> Your business on a page, attached to your first email.</li>
              <li><span className="font-medium text-ink">2. A pitch deck.</span> About 10 slides with the same story, for when they ask for more and for the call.</li>
              <li><span className="font-medium text-ink">3. Later, only if they&apos;re keen:</span> a simple money plan for the next 12 to 18 months, and your company papers (who owns what). You don&apos;t need these to start.</li>
            </ol>
            <p className="mt-3 text-sm text-ink-600">Grants are different: no deck, just written answers to the funder&apos;s questions.</p>
            <p className="mt-3 text-sm font-medium text-ink">I write your summary, pitch deck and grant answers from the questions below.</p>
          </div>
          <p className="mb-5 text-sm text-ink-600">
            {ai
              ? "Answer as many as you can, and skip any you don't know yet. Your answers save as you type."
              : "Answer as many as you can. When you're signed in, Claude uses your answers to write your pitch deck and grant answers."}
          </p>
          <div className="card mb-8 p-5 sm:p-6">
            <h3 className="font-display text-lg font-semibold">About you and your customers</h3>
            <p className="mb-5 mt-1 text-sm text-ink-600">I use these answers in your pitch deck, messages and applications so funders hear your real reasons. They&apos;re optional, and I never add anything you didn&apos;t say.</p>
            <StoryFields />
          </div>
          <div className="grid gap-4">
            {FACT_FIELDS.map((f) => (
              <label key={f.key} className="block">
                <span className="font-display text-[15px] font-semibold text-ink">{f.label}</span>
                <span className="mt-0.5 block text-xs text-ink-400">{f.hint}</span>
                <SpeakArea className="input text-sm leading-relaxed" wrap="mt-2" rows={f.rows ?? 2} placeholder={f.example && `For example: ${f.example}`} value={facts[f.key]} maxLength={f.key === "notes" ? 6000 : 1500} onChange={(e) => setFact(f.key, e.target.value)} />
              </label>
            ))}
          </div>
          {ai && (
            <div className="mt-6 flex flex-wrap gap-2">
              <button className="btn-primary" onClick={writeDeck} disabled={!!writing}>Write my summary and deck</button>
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

      {(activeTab === "deck" || activeTab === "summary") && writing === "deck" && (
        <div className="card">
          <Thinking lines={DECK_LINES} interval={5000} compact />
          <p className="-mt-4 pb-8 text-center text-xs text-ink-400">I&apos;m writing your summary and deck together. This takes about a minute.</p>
        </div>
      )}

      {activeTab === "summary" && writing !== "deck" && (
        <div className="anim-rise-sm">
          <DocActions
            note={ai && !deckWritten ? "This is a basic version. Answer the questions in the About your business tab, then press Write it with Claude for a full one." : "Click any section below the page to edit it."}
          >
            {ai && (
              <button className="btn-mint !py-1.5 text-xs" onClick={writeDeck} disabled={!!writing}>
                {deckWritten ? "Write it again" : "Write it with Claude"}
              </button>
            )}
            <CopyButton
              text={`${company}\n${summary.tagline}\n\n` + summary.sections.map((x) => `${x.title}\n${x.body}`).join("\n\n")}
              label="Copy text"
              onBeforeCopy={copied(summary.sections.reduce((n, x) => n + unfilled(x.body).length, unfilled(summary.tagline).length))}
            />
            <button className="btn-primary !py-1.5 text-xs" onClick={() => printPack("summary")}>Save PDF</button>
          </DocActions>
          <Gaps gaps={ws.packGaps?.deck} onClick={() => setTab("story")} />
          <div className="rounded-2xl bg-ink-50 p-3 sm:p-6">
            <div className="overflow-hidden rounded-lg shadow-lift">
              <SummaryPage company={company} summary={summary} intake={ws.intake} design={design} />
            </div>
          </div>
          <h3 className="mt-8 font-display text-lg font-semibold">Edit the text</h3>
          <label className="mt-3 block">
            <span className="label">One-line description</span>
            <SpeakInput tidy className="input text-sm" wrap="mt-1.5" value={summary.tagline} maxLength={200} onChange={(e) => editSummary({ tagline: e.target.value })} />
          </label>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {summary.sections.map((x, i) => (
              <SectionCard key={i} s={x} i={i} onEdit={editSummarySection} onRewrite={ai ? (k, ins) => rewrite("summary", k, ins) : undefined} busy={rewriting === `summary-${i}`} />
            ))}
          </div>
        </div>
      )}

      {activeTab === "deck" && writing === "redesign" && (
        <div className="card">
          <Thinking lines={REDESIGN_LINES} interval={5000} compact />
          <p className="-mt-4 pb-8 text-center text-xs text-ink-400">Redesigning the whole deck. This takes about a minute.</p>
        </div>
      )}

      {activeTab === "deck" && writing !== "deck" && writing !== "redesign" && (
        <div className="anim-rise-sm">
          <DocActions
            note={ai && !deckWritten ? "This is a basic outline. Answer the questions in the About your business tab, then press Write it with Claude for a full one." : design.logo ? "Click a slide to edit it. Your logo and brand colours come from your profile." : "Click a slide to edit it. Add your logo and photos after downloading."}
          >
            {ai ? (
              <button className="btn-mint !py-1.5 text-xs" onClick={writeDeck} disabled={!!writing}>
                {deckWritten ? "Write it again" : "Write it with Claude"}
              </button>
            ) : (
              <button className="btn-ghost" onClick={() => regenerate("slides")}>Rebuild</button>
            )}
            <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={pptx}>Download PowerPoint</button>
            <button className="btn-primary !py-1.5 text-xs" onClick={() => printPack("deck")}>Save PDF</button>
          </DocActions>
          <Gaps gaps={ws.packGaps?.deck} onClick={() => setTab("story")} />
          {ai && forFunder && (
            <div className="mb-6 flex flex-col items-start justify-between gap-4 rounded-2xl bg-ink p-5 text-white sm:flex-row sm:items-center">
              <div>
                <p className="font-display text-lg font-semibold">Your pitch deck for {forFunder.name}</p>
                <p className="mt-1 max-w-xl text-sm text-ink-200">
                  {!deckWritten
                    ? "I'll write it from your story, and put first what this funder looks for."
                    : roundsLeft > 0
                      ? "I'll reorder and reword it for them. Your current version is kept, so you can go back. This uses one redesign."
                      : "You've used this deck's redesigns. You can still move slides yourself, following the order in the research."}{" "}
                  <Link href={researchHref(forFunder.key)} className="underline underline-offset-2">See the research</Link>
                </p>
              </div>
              {(!deckWritten || roundsLeft > 0) && (
                <button className="btn shrink-0 bg-white text-ink hover:bg-ink-50" disabled={!!writing} onClick={() => (deckWritten ? redesign(`Arrange this deck for ${forFunder.name}, following the research.`) : writeDeck())}>
                  {deckWritten ? "Rearrange my deck" : "Write my deck"}
                </button>
              )}
            </div>
          )}
          <div className="card mb-6 p-5">
            {ai && deckWritten && versions.length > 0 && (
              <div className="mb-5 border-b border-ink-100 pb-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-semibold">Design it with Claude</h3>
                    <p className="text-sm text-ink-600">
                      {roundsLeft > 0
                        ? `Say what you'd change and I'll redesign the whole deck. ${roundsLeft} redesign${roundsLeft > 1 ? "s" : ""} left.`
                        : "That's your final design. You can still edit any slide by hand or change the style below."}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5" aria-label="Versions">
                    {versions.map((v) => {
                      const current = v.slides === slides || (JSON.stringify(v.slides) === JSON.stringify(slides) && v.design.theme === design.theme && v.design.font === design.font);
                      return (
                        <button
                          key={v.id}
                          className={`rounded-full px-3 py-1 text-xs font-medium transition ${current ? "bg-ink text-white" : "border border-ink-200 bg-white text-ink-600 hover:border-ink-300"}`}
                          title={v.feedback ? `You asked: ${v.feedback}` : "Claude's first design"}
                          onClick={() => restore(v)}
                        >
                          Version {v.round}
                        </button>
                      );
                    })}
                    {Array.from({ length: roundsLeft }).map((_, k) => (
                      <span key={k} className="rounded-full border border-dashed border-ink-200 px-3 py-1 text-xs text-ink-300">
                        Version {versions.length + k + 1}
                      </span>
                    ))}
                  </div>
                </div>
                {roundsLeft > 0 && (
                  <>
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {QUICK_FEEDBACK.map((q) => (
                        <button
                          key={q}
                          className="chip border border-ink-200 bg-white text-ink-600 hover:border-ink-300"
                          onClick={() => setFeedback((f) => (f.trim() ? `${f.trim().replace(/[.,]$/, "")}, ${q.toLowerCase()}` : q))}
                        >
                          + {q}
                        </button>
                      ))}
                    </div>
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <SpeakArea
                        tidy={false}
                        className="input text-sm"
                        rows={2}
                        maxLength={600}
                        placeholder="What should change? e.g. warmer colours, a bigger number on the traction slide, and a slide on how it works"
                        value={feedback}
                        onChange={(e) => setFeedback(e.target.value)}
                      />
                      <button className="btn-mint shrink-0 sm:self-stretch" onClick={() => redesign()} disabled={!!writing || !feedback.trim()}>
                        Redesign
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
              <div className="flex items-center gap-3">
                <span className="label">Colours</span>
                <div className="flex flex-wrap gap-1.5">
                  {design.brand && (
                    <button
                      onClick={() => setDesign({ useBrand: true })}
                      title="Your brand colours"
                      aria-label="Your brand colours"
                      className={`flex h-7 items-center gap-1.5 rounded-full border border-ink-200 bg-white pl-1 pr-2.5 text-xs font-medium ring-offset-2 transition ${branded ? "ring-2 ring-ink" : "hover:scale-105"}`}
                    >
                      <span className="h-5 w-5 rounded-full" style={{ background: `linear-gradient(135deg, ${design.brand.dark} 50%, ${design.brand.accent} 50%)` }} />
                      Yours
                    </button>
                  )}
                  {THEME_IDS.map((id) => (
                    <button
                      key={id}
                      onClick={() => setDesign({ theme: id, useBrand: false })}
                      title={THEMES[id].name}
                      aria-label={`${THEMES[id].name} colours`}
                      className={`h-7 w-7 overflow-hidden rounded-full ring-offset-2 transition ${!branded && design.theme === id ? "ring-2 ring-ink" : "hover:scale-110"}`}
                      style={{ background: `linear-gradient(135deg, ${THEMES[id].dark} 50%, ${THEMES[id].accent} 50%)` }}
                    />
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="label">Font</span>
                <div className="flex rounded-full border border-ink-200 p-0.5">
                  {FONT_IDS.map((id) => (
                    <button
                      key={id}
                      onClick={() => setDesign({ font: id })}
                      className={`rounded-full px-3 py-1 text-xs transition ${design.font === id ? "bg-ink text-white" : "text-ink-600 hover:text-ink"}`}
                      style={{ fontFamily: FONTS[id].heading, fontWeight: FONTS[id].weight }}
                    >
                      {FONTS[id].name}
                    </button>
                  ))}
                </div>
              </div>
              <span className="text-xs text-ink-400">Changing colours or font doesn&apos;t use a redesign.</span>
            </div>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            {slides.map((sl, i) => (
              <div key={i} className={`rounded-2xl transition ${openSlide === i ? "lg:col-span-2" : ""}`}>
                <button
                  className={`block w-full rounded-[1.2cqw] text-left shadow-card ring-offset-2 transition hover:shadow-lift focus:outline-none focus-visible:ring-2 focus-visible:ring-ink ${openSlide === i ? "ring-2 ring-mint" : ""} ${rewriting === `slides-${i}` ? "opacity-50" : ""}`}
                  onClick={() => setOpenSlide(openSlide === i ? null : i)}
                  aria-label={`Edit slide ${i + 1}`}
                >
                  <SlideView slide={sl} index={i} total={slides.length} company={company} founderLine={founderLine} design={design} />
                </button>
                {openSlide === i && (
                  <SlideEditor
                    slide={sl}
                    style={slideStyle(sl, i, slides.length)}
                    onChange={(patch) => editDeckSlide(i, patch)}
                    onRewrite={ai ? (ins) => rewrite("slides", i, ins) : undefined}
                    busy={rewriting === `slides-${i}`}
                    onClose={() => setOpenSlide(null)}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === "grant" && ai && (
        <div className="card anim-rise-sm mb-6 p-5">
          <h3 className="font-display text-lg font-semibold">Which grant are you applying for?</h3>
          <p className="mt-1 text-sm text-ink-600">Paste the questions from the real application form and I&apos;ll answer each one, inside its word limit. Leave it empty for answers to the usual grant questions.</p>
          <p className="mt-2 text-sm text-ink-600">Applying for a real grant now? <Link href="/workspace/apply" className="font-medium underline underline-offset-2">Apply with me</Link> reads the form from its page, drafts every answer, lists what to have ready and writes your video script.</p>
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
              <SpeakInput className="input text-sm" wrap="mt-1.5" placeholder="e.g. Innovate UK Smart Grants" value={brief.programme} maxLength={300} onChange={(e) => setBrief({ programme: e.target.value })} />
            </label>
            <label className="block">
              <span className="label">What it funds (optional)</span>
              <SpeakArea tidy={false} className="input text-sm" wrap="mt-1.5" rows={3} placeholder="Paste the programme's aims or scope" value={brief.about} maxLength={2000} onChange={(e) => setBrief({ about: e.target.value })} />
            </label>
          </div>
          <label className="mt-4 block">
            <span className="label">The application questions</span>
            <SpeakArea
              tidy={false}
              className="input text-sm leading-relaxed" wrap="mt-1.5"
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
              <button className="btn-link text-ink-600" onClick={() => setTab("story")}>Answer more questions about your business first, for better answers</button>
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

      {(printing === "deck" || printing === "summary") &&
        createPortal(
          // Printed outside the app's layout so the hidden page underneath adds no blank pages.
          <div className="print-portal print-only print-area bg-white">
            <style>{`@media print {
  html, body { background: #fff !important; }
  body > :not(.print-portal) { display: none !important; }
  .print-portal { position: static !important; }
  .print-slide:last-child { break-after: auto; page-break-after: auto; }
  .deck-slide { border-radius: 0 !important; }
  @page { ${printing === "deck" ? "size: 13.333in 7.5in; margin: 0;" : "size: A4; margin: 8mm;"} }
}`}</style>
            {printing === "deck" ? (
              slides.map((sl, i) => (
                <div key={i} className="print-slide" style={{ width: "13.333in", height: "7.5in", overflow: "hidden" }}>
                  <SlideView slide={sl} index={i} total={slides.length} company={company} founderLine={founderLine} design={design} />
                </div>
              ))
            ) : (
              <SummaryPage company={company} summary={summary} intake={ws.intake} design={design} />
            )}
          </div>,
          document.body,
        )}
      {printing === "grant" && (
        <div className="print-only print-area bg-white p-0 text-ink">
          <PrintPack company={company} title="Grant Application Answers" items={grant} perPage={false} />
        </div>
      )}
    </div>
  );
}

function DocActions({ note, children }: { note: string; children: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <p className="max-w-xl text-sm text-ink-600">{note}</p>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

function Gaps({ gaps, onClick }: { gaps?: string[]; onClick?: () => void }) {
  if (!gaps?.length) return null;
  return (
    <PartnerNote className="mb-5" animate={false}>
      <span className="font-medium">To make this stronger, tell me:</span>
      <ul className="mt-1.5 list-disc space-y-1 pl-5">
        {gaps.map((g, i) => (
          <li key={i}>{g}</li>
        ))}
      </ul>
      {onClick && (
        <button className="btn-link mt-2" onClick={onClick}>
          Add these answers under About your business
        </button>
      )}
    </PartnerNote>
  );
}

function RewriteBox({ onGo }: { onGo: (instruction: string) => void }) {
  const [ask, setAsk] = useState("");
  return (
    <div className="anim-rise-sm mt-3 rounded-xl bg-paper p-3">
      <div className="flex flex-wrap gap-1.5">
        {QUICK_REWRITES.map((q) => (
          <button key={q} className="chip border border-ink-200 bg-white text-ink-600 hover:border-ink-300" onClick={() => onGo(q)}>
            {q}
          </button>
        ))}
      </div>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          onGo(ask);
          setAsk("");
        }}
      >
        <SpeakInput className="input !py-2 text-sm" placeholder="Or say what to change, e.g. mention our NHS pilot" value={ask} maxLength={300} onChange={(e) => setAsk(e.target.value)} />
        <button className="btn-primary !py-1.5 text-xs" type="submit">Go</button>
      </form>
    </div>
  );
}

function SlideEditor({
  slide,
  style,
  onChange,
  onRewrite,
  busy,
  onClose,
}: {
  slide: Slide;
  style: { layout: SlideLayout; tone: SlideTone };
  onChange: (patch: Partial<Slide>) => void;
  onRewrite?: (instruction: string) => void;
  busy: boolean;
  onClose: () => void;
}) {
  const [rewriteOpen, setRewriteOpen] = useState(false);
  const gaps = unfilled(`${slide.headline ?? ""}\n${slide.body}\n${slide.stat?.value ?? ""}`).length;
  return (
    <div className="card anim-rise-sm mt-3 p-5">
      <div className="mb-4 flex flex-wrap gap-3">
        <label className="flex items-center gap-2 text-sm">
          <span className="label">Layout</span>
          <select className="input !w-auto !py-1.5 text-sm" value={style.layout} title={LAYOUTS[style.layout]} onChange={(e) => onChange({ layout: e.target.value as SlideLayout })}>
            {LAYOUT_IDS.map((id) => (
              <option key={id} value={id}>{LAYOUT_NAMES[id]}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <span className="label">Background</span>
          <select className="input !w-auto !py-1.5 text-sm" value={style.tone} onChange={(e) => onChange({ tone: e.target.value as SlideTone })}>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
            <option value="accent">Colour</option>
          </select>
        </label>
      </div>
      <div className="grid gap-4 md:grid-cols-[1fr_16rem]">
        <div>
          <label className="block">
            <span className="label">Headline: the one point this slide makes</span>
            <SpeakInput tidy className="input text-sm" wrap="mt-1.5" value={slide.headline ?? ""} disabled={busy} maxLength={200} onChange={(e) => onChange({ headline: e.target.value })} />
          </label>
          <label className="mt-3 block">
            <span className="label">{style.layout === "quote" ? "Who said it, then any detail" : style.layout === "steps" || style.layout === "cards" ? "One per line, as Name: detail" : "Points, one per line"}</span>
            <SpeakArea className="input text-sm leading-relaxed" wrap="mt-1.5" rows={4} value={slide.body} disabled={busy} onChange={(e) => onChange({ body: e.target.value })} />
          </label>
        </div>
        <div>
          <span className="label">Big number (optional)</span>
          <SpeakInput
            className="input text-sm" wrap="mt-1.5"
            placeholder="e.g. 340"
            value={slide.stat?.value ?? ""}
            maxLength={16}
            disabled={busy}
            onChange={(e) => onChange({ stat: e.target.value ? { value: e.target.value, label: slide.stat?.label ?? "" } : undefined })}
          />
          <SpeakInput
            className="input text-sm" wrap="mt-2"
            placeholder="What it measures"
            value={slide.stat?.label ?? ""}
            maxLength={60}
            disabled={busy || !slide.stat}
            onChange={(e) => slide.stat && onChange({ stat: { ...slide.stat, label: e.target.value } })}
          />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        {gaps > 0 ? <span className="text-ink-400">{gaps} gap{gaps > 1 ? "s" : ""} to fill</span> : <span className="font-medium text-mint-700">✓ Done</span>}
        <span className="flex gap-4">
          {onRewrite && (
            <button className="font-medium text-ink-600 hover:text-ink" onClick={() => setRewriteOpen((o) => !o)} disabled={busy}>
              {busy ? "Rewriting…" : "Rewrite with Claude"}
            </button>
          )}
          <button className="font-medium text-ink-600 hover:text-ink" onClick={onClose}>Done</button>
        </span>
      </div>
      {rewriteOpen && onRewrite && (
        <RewriteBox
          onGo={(ins) => {
            onRewrite(ins);
            setRewriteOpen(false);
          }}
        />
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
              Add these answers under About your business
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
      <SpeakArea
        className={`input min-h-[130px] text-sm leading-relaxed ${busy ? "opacity-50" : ""}`}
        wrap="mt-3"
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
            <SpeakInput className="input !py-2 text-sm" placeholder="Or say what to change, e.g. mention our NHS pilot" value={ask} maxLength={300} onChange={(e) => setAsk(e.target.value)} />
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
