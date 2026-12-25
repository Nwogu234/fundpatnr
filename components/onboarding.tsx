"use client";

import { useEffect, useState, type ReactNode } from "react";
import { PartnerNote, Thinking } from "@/components/partner";
import { PageHeader } from "@/components/ui";
import { SpeakArea, SpeakInput } from "@/components/SpeakField";
import { PrefsPicker, prefsTake } from "@/components/preferences";
import { formatGBP } from "@/lib/briefing";
import { cleanPrefs, EMPTY_PREFS } from "@/lib/prefs";
import { emptyProfile } from "@/lib/profile/empty";
import type { CompanyMatch, CompanyProfile, CompanyStatus, FactSource, Intake, Stage } from "@/lib/types";

export { emptyProfile };

/* ------------------------------------------------------------------
   Onboarding, in three beats:
   1. Website and company details: website, Companies House, LinkedIn/About text
   2. "Here's what I found" the founder checks and corrects it
   3. Only the questions the profile couldn't answer
------------------------------------------------------------------- */

export const STAGES: { id: Stage; label: string; hint: string }[] = [
  { id: "idea", label: "Idea", hint: "Nothing built yet" },
  { id: "prototype", label: "Prototype", hint: "Something people can try, even if rough" },
  { id: "live", label: "Live with users", hint: "People use it; few or none pay yet" },
  { id: "revenue", label: "Making money", hint: "Customers pay you today" },
];

export const STATUSES: { id: CompanyStatus; label: string; hint: string }[] = [
  { id: "uk_ltd", label: "UK limited company", hint: "Registered at Companies House" },
  { id: "sole_trader", label: "Sole trader", hint: "Trading under your own name" },
  { id: "pre_inc", label: "Not registered yet", hint: "You haven't set up a company or registered as a sole trader" },
  { id: "global", label: "Registered outside the UK", hint: "For example a US, Nigerian or EU company" },
];

const READ_LINES = ["Opening your website…", "Finding your logo and colours…", "Checking Companies House…", "Reading what your business does and who it's for…"];

/* ---------------------------------------------------------------- step 1 */

export function SourcesStep({
  initial,
  onFound,
  onSkip,
  onCancel,
}: {
  initial: CompanyProfile | null;
  onFound: (p: CompanyProfile) => void;
  onSkip: () => void;
  onCancel?: () => void;
}) {
  const [website, setWebsite] = useState(initial?.website ?? "");
  const [linkedin, setLinkedin] = useState(initial?.linkedin ?? "");
  const [about, setAbout] = useState(initial?.pastedAbout ?? "");
  const [showAbout, setShowAbout] = useState(!!initial?.pastedAbout);
  const [chQuery, setChQuery] = useState("");
  const [chPicked, setChPicked] = useState<CompanyMatch | null>(
    initial?.company.number ? { number: initial.company.number, title: initial.company.legalName, status: "", incorporatedOn: initial.company.incorporatedOn, address: initial.company.address } : null,
  );
  const [chResults, setChResults] = useState<CompanyMatch[]>([]);
  const [chReady, setChReady] = useState(true);
  const [chBusy, setChBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");

  // Search Companies House as they type, after a short pause.
  useEffect(() => {
    const q = chQuery.trim();
    if (q.length < 2 || chPicked) {
      setChResults([]);
      return;
    }
    const t = setTimeout(async () => {
      setChBusy(true);
      try {
        const r = await fetch(`/api/profile/companies?q=${encodeURIComponent(q)}`);
        const data = (await r.json()) as { ready?: boolean; items?: CompanyMatch[] };
        setChReady(data.ready !== false);
        setChResults(data.items ?? []);
      } catch {
        setChResults([]);
      } finally {
        setChBusy(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [chQuery, chPicked]);

  const hasAny = website.trim() || linkedin.trim() || about.trim() || chPicked;

  async function read() {
    setReading(true);
    setError("");
    const minWait = new Promise((r) => setTimeout(r, READ_LINES.length * 700));
    try {
      const r = await fetch("/api/profile/discover", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ website, linkedin, about, companyNumber: chPicked?.number ?? "" }),
      });
      const data = (await r.json()) as { profile?: CompanyProfile; error?: string };
      await minWait;
      if (!r.ok || !data.profile) throw new Error(data.error || "I couldn't read those just now.");
      onFound(data.profile);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again, or skip this step.");
      setReading(false);
    }
  }

  if (reading)
    return (
      <div className="card mx-auto max-w-2xl">
        <Thinking lines={READ_LINES} interval={700} />
      </div>
    );

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader eyebrow="Set up your profile" title="Add your website or company details">
        I'll read them and fill in your profile for you: what your business does, who it's for, and your logo and colours. You check everything before it's saved. Fill in any one of these, or skip this step.
      </PageHeader>

      <div className="card space-y-6 p-6 sm:p-8">
        <Field label="Your website" hint="A simple one-page site is fine.">
          <input className="input" inputMode="url" placeholder="hireadrone.co.uk" value={website} onChange={(e) => setWebsite(e.target.value)} autoFocus />
        </Field>

        <Field label="Your company on Companies House (the UK company register)" hint={chReady ? "Search your company name or number. Skip it if you're not registered yet." : "Companies House lookup isn't switched on yet. I'll ask how your business is registered in a moment."}>
          {chPicked ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-mint/40 bg-mint-50 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-[15px] font-medium text-ink">{chPicked.title}</p>
                <p className="text-sm text-ink-400">
                  {chPicked.number}
                  {chPicked.incorporatedOn ? ` · since ${fmtDate(chPicked.incorporatedOn)}` : ""}
                </p>
              </div>
              <button className="btn-link shrink-0" onClick={() => { setChPicked(null); setChQuery(""); }}>Change</button>
            </div>
          ) : (
            <div className="relative">
              <SpeakInput className="input" placeholder="Company name or number" value={chQuery} onChange={(e) => setChQuery(e.target.value)} disabled={!chReady} />
              {(chBusy || chResults.length > 0) && (
                <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-72 overflow-auto rounded-xl border border-ink-100 bg-white p-1 shadow-lift">
                  {chBusy && <li className="px-3 py-2 text-sm text-ink-400">Searching…</li>}
                  {chResults.map((c) => (
                    <li key={c.number}>
                      <button type="button" className="w-full rounded-lg px-3 py-2 text-left hover:bg-ink-50" onClick={() => setChPicked(c)}>
                        <span className="block text-[15px] font-medium text-ink">{c.title}</span>
                        <span className="block text-xs text-ink-400">
                          {c.number} · {c.status || "status unknown"}
                          {c.incorporatedOn ? ` · since ${fmtDate(c.incorporatedOn)}` : ""}
                          {c.address ? ` · ${c.address}` : ""}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </Field>

        <Field label="Your LinkedIn page" optional hint="Your company page or your personal page.">
          <input className="input" inputMode="url" placeholder="linkedin.com/company/…" value={linkedin} onChange={(e) => setLinkedin(e.target.value)} />
        </Field>

        {showAbout ? (
          <Field label="Something you've already written about your business" optional hint="For example your LinkedIn About section, an old pitch or a past grant application. I'll use it to fill in your profile.">
            <SpeakArea tidy={false} className="input min-h-[120px]" value={about} onChange={(e) => setAbout(e.target.value)} />
          </Field>
        ) : (
          <button type="button" className="btn-link" onClick={() => setShowAbout(true)}>+ Paste something you've already written about your business</button>
        )}

        {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

        <PartnerNote animate={false}>
          {hasAny
            ? "I'll read these, then show you what I found so you can correct it."
            : "No website or company yet? That's fine. Press \"I don't have any of these yet\" and I'll ask you a few short questions instead."}
        </PartnerNote>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex gap-2">
            {onCancel && <button className="btn-ghost" onClick={onCancel}>Cancel</button>}
            <button className="btn-ghost" onClick={onSkip}>I don&apos;t have any of these yet</button>
          </div>
          <button className="btn-primary" disabled={!hasAny} onClick={() => void read()}>Read and fill in my profile</button>
        </div>
      </div>
      <p className="mt-4 text-center text-xs text-ink-400">I only read public pages you point me to. Nothing is used until you&apos;ve checked it.</p>
    </div>
  );
}

/* ---------------------------------------------------------------- step 2 */

const SOURCE_LABEL: Record<FactSource, string> = { website: "From your website", companies_house: "From Companies House", linkedin: "From what you pasted", founder: "You added" };

export function FoundStep({
  profile: initial,
  founderName: initialName,
  onConfirm,
  onBack,
}: {
  profile: CompanyProfile;
  founderName: string;
  onConfirm: (p: CompanyProfile, founderName: string) => void;
  onBack: () => void;
}) {
  const [p, setP] = useState<CompanyProfile>(initial);
  const [founderName, setFounderName] = useState(initialName || guessFounder(initial));
  const set = <K extends keyof CompanyProfile>(k: K, v: CompanyProfile[K]) =>
    setP((cur) => ({ ...cur, [k]: v, sources: { ...cur.sources, [k]: cur[k] === v ? cur.sources[k] : "founder" } }));
  const found = Object.keys(initial.sources).length;
  const c = p.company;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow="Your company profile" title={found ? "Check what I found about your business" : "Tell me about your business"}>
        {found
          ? "Correct anything that's wrong. I use these details to write your funding plan, pitch deck and grant answers, and to find funders that match."
          : "Fill in what you can, and leave the rest blank. I use these details to write your funding plan and find funders that match."}
      </PageHeader>

      {p.notes.length > 0 && (
        <PartnerNote className="mb-6">
          {p.notes.map((n, k) => (
            <span key={k} className="block">{n}</span>
          ))}
        </PartnerNote>
      )}

      <div className="card overflow-hidden">
        {/* Brand strip: logo, name, colours */}
        <div className="flex flex-wrap items-center gap-5 border-b border-ink-100 p-6 sm:p-8" style={p.colors[0] ? { background: `linear-gradient(135deg, ${p.colors[0]}14, transparent 60%)` } : undefined}>
          <LogoTile url={p.logoUrl} name={p.name} color={p.colors[0]} size={64} />
          <div className="min-w-0 flex-1">
            <SpeakInput
              className="w-full bg-transparent font-display text-[28px] font-semibold tracking-tight text-ink outline-none placeholder:text-ink-300"
              placeholder="Company or project name"
              value={p.name}
              onChange={(e) => set("name", e.target.value)}
            />
            <SourceChip s={p.sources.name} />
          </div>
          <div>
            <p className="label mb-2">Brand colours</p>
            <div className="flex items-center gap-2">
              {[0, 1, 2].map((k) => (
                <label key={k} className="relative h-9 w-9 cursor-pointer overflow-hidden rounded-lg border border-ink-100 shadow-sm" title="Change colour" style={{ background: p.colors[k] ?? "repeating-linear-gradient(45deg,#f1f5f9,#f1f5f9 4px,#fff 4px,#fff 8px)" }}>
                  <input
                    type="color"
                    className="absolute inset-0 cursor-pointer opacity-0"
                    value={p.colors[k] ?? "#10b981"}
                    onChange={(e) => {
                      const next = [...p.colors];
                      next[k] = e.target.value;
                      set("colors", next.filter(Boolean));
                    }}
                  />
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="grid gap-5 p-6 sm:grid-cols-2 sm:p-8">
          <TextFact className="sm:col-span-2" label="What your business does, in one sentence" src={p.sources.oneLiner} value={p.oneLiner} onChange={(v) => set("oneLiner", v)} placeholder="A marketplace where film crews and surveyors hire licensed drone pilots by the day." rows={2} />
          <TextFact label="Who your customers are" src={p.sources.customer} value={p.customer} onChange={(v) => set("customer", v)} placeholder="Events firms, surveyors, film crews" />
          <TextFact label="Where you're based" src={p.sources.location} value={p.location} onChange={(v) => set("location", v)} placeholder="Manchester, UK" />
          <TextFact className="sm:col-span-2" label="What problem your business solves for them" src={p.sources.problem} value={p.problem} onChange={(v) => set("problem", v)} placeholder="Finding a licensed, insured drone pilot at short notice takes days of phone calls." rows={2} />
          <TextFact label="Your results so far" src={p.sources.traction} value={p.traction} onChange={(v) => set("traction", v)} placeholder="For example: 40 customers, £2,000 a month in sales, one award" rows={2} />
          <TextFact label="Who is on the team" src={p.sources.team} value={p.team} onChange={(v) => set("team", v)} placeholder="For example: Alex, founder, 8 years as a drone pilot" rows={2} />
          <label className="block">
            <span className="text-sm font-medium text-ink-600">Your name</span>
            <SpeakInput className="input" wrap="mt-1.5" value={founderName} onChange={(e) => setFounderName(e.target.value)} placeholder="Alex Morgan" />
            <span className="mt-1 block text-xs text-ink-400">Used to sign your emails.</span>
          </label>
          <TextFact link label="Website" src={p.sources.website} value={p.website} onChange={(v) => set("website", v)} placeholder="Not yet" />
        </div>

        {/* Company record */}
        <div className="border-t border-ink-100 bg-paper/60 p-6 sm:p-8">
          {c.number ? (
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="label">Registered company</p>
                <p className="mt-1.5 font-medium text-ink">{c.legalName}</p>
                <p className="text-sm text-ink-400">
                  Company {c.number}
                  {c.incorporatedOn ? ` · incorporated ${fmtDate(c.incorporatedOn)}` : ""}
                  {c.active === false ? " · not active" : ""}
                </p>
                {c.officers.length > 0 && <p className="mt-1 text-sm text-ink-400">Directors: {c.officers.join(", ")}</p>}
              </div>
              <SourceChip s="companies_house" />
            </div>
          ) : (
            <p className="text-sm text-ink-400">No registered company added. I&apos;ll ask how your business is registered next.</p>
          )}
          {p.stageGuess && (
            <div className="mt-5">
              <p className="label">How far along your business is</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {STAGES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => set("stageGuess", s.id)}
                    className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${p.stageGuess === s.id ? "border-ink bg-ink text-white" : "border-ink-100 bg-white text-ink-600 hover:border-ink-200"}`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <button className="btn-ghost" onClick={onBack}>Back</button>
        <button data-saves className="btn-primary" disabled={!p.name.trim() && !p.oneLiner.trim()} onClick={() => onConfirm({ ...p, confirmedAt: new Date().toISOString() }, founderName.trim())}>
          {found ? "This is correct" : "Next"}
        </button>
      </div>
    </div>
  );
}

function guessFounder(p: CompanyProfile) {
  return p.company.officers.length === 1 ? p.company.officers[0] : "";
}

function TextFact({ label, src, value, onChange, placeholder, rows, link, className = "" }: { label: string; src?: FactSource; value: string; onChange: (v: string) => void; placeholder: string; rows?: number; link?: boolean; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="flex items-center justify-between gap-2 text-sm font-medium text-ink-600">
        {label}
        <SourceChip s={src} />
      </span>
      {rows ? (
        <SpeakArea className="input" wrap="mt-1.5" rows={rows} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      ) : link ? (
        <input className="input mt-1.5" inputMode="url" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      ) : (
        <SpeakInput className="input" wrap="mt-1.5" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      )}
    </label>
  );
}

function SourceChip({ s }: { s?: FactSource }) {
  if (!s) return null;
  return <span className={`chip ${s === "founder" ? "bg-ink-50 text-ink-400" : "bg-mint-50 text-mint-700"}`}>{SOURCE_LABEL[s]}</span>;
}

export function LogoTile({ url, name, color, size = 48 }: { url?: string; name?: string; color?: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [url]);
  const initial = (name || "?").trim().charAt(0).toUpperCase();
  return (
    <div className="grid shrink-0 place-items-center overflow-hidden rounded-2xl border border-ink-100 bg-white" style={{ width: size, height: size }}>
      {url && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={name ? `${name} logo` : "Logo"} referrerPolicy="no-referrer" className="h-full w-full object-contain p-1.5" onError={() => setBroken(true)} />
      ) : (
        <span className="font-display font-semibold text-white" style={{ background: color || "#0F172A", width: "100%", height: "100%", display: "grid", placeItems: "center", fontSize: size * 0.42 }}>
          {initial}
        </span>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- step 3 */

type Gap = "building" | "stage" | "spend" | "status" | "prefs";

const ASKS = [25000, 50000, 75000, 100000, 150000, 250000];

const STAGE_TAKE: Record<Stage, string> = {
  idea: "At the idea stage, grants are usually easier to get than investors. Your plan will start there.",
  prototype: "Good. Funders like to see something people can try, even if it isn't finished.",
  live: "Good. Having users helps you with every funder, so I'll put them first in your pitch and messages.",
  revenue: "Good. With paying customers, more types of funding are open to you.",
};

const STATUS_TAKE: Record<CompanyStatus, string> = {
  uk_ltd: "Good. A UK limited company may be able to offer SEIS, a tax scheme that lets investors claim back up to half of what they put in. It makes them more likely to say yes.",
  sole_trader: "You can apply for many grants as a sole trader. Investors can only buy shares in a company, so I'll show you when and how to register one.",
  pre_inc: "That's fine. Many grants don't need a registered company. I'll tell you when to register one.",
  global: "That's fine. I'll only suggest funding that companies in your country can get.",
};

function buildingTake(text: string): ReactNode {
  const n = text.trim().length;
  if (n === 0) return "Write it the way you'd say it to a friend. You can change it later.";
  if (n < 15) return "Add a bit more: what do you sell or make, and who pays you for it?";
  if (n > 220) return "This is long. Funders read quickly, so try to cut it to one sentence.";
  return "That's clear. I'll use this sentence in your emails, pitch deck and grant answers.";
}

function spendTake(text: string, ask: number): ReactNode {
  const n = text.trim().length;
  const askLine =
    ask <= 50000
      ? `${formatGBP(ask)} is a size one or two angels, or a single grant, could cover.`
      : ask <= 150000
        ? `${formatGBP(ask)} usually means a few angels together, a larger grant, or one small fund.`
        : `${formatGBP(ask)} is a large amount for a first raise. Funders will want to see that people already use or want your product.`;
  if (n < 5) return <>Say exactly what you&apos;d buy or do. &ldquo;Marketing&rdquo; is too vague. &ldquo;A 3-month trial with 10 clinics&rdquo; is clear.</>;
  if (!/\d/.test(text)) return <>Can you add a number? &ldquo;6 months&rdquo;, &ldquo;10 clinics&rdquo;, &ldquo;2 hires&rdquo;. Funders look for numbers here. {askLine}</>;
  return <>Good, that&apos;s specific and has numbers. {askLine}</>;
}

/** Which questions the profile left open. Spend is always asked: only the founder knows it. Funding preferences are asked once, and can be left blank. */
export function gapsFor(intake: Intake, profile: CompanyProfile | null | undefined, all = false): Gap[] {
  if (all) return ["building", "stage", "spend", "status", "prefs"];
  const gaps: Gap[] = [];
  if (intake.building.trim().length < 15) gaps.push("building");
  if (!intake.stage) gaps.push("stage");
  gaps.push("spend");
  if (!intake.status || (!profile?.company.number && !intake.location.trim())) gaps.push("status");
  if (!intake.prefs) gaps.push("prefs");
  return gaps;
}

export function GapQuestions({ initial, gaps, foundSomething, onDone, onBack }: { initial: Intake; gaps: Gap[]; foundSomething: boolean; onDone: (i: Intake) => void; onBack?: () => void }) {
  const [idx, setIdxRaw] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const setIdx = (n: number) => {
    setDir(n > idx ? 1 : -1);
    setIdxRaw(n);
  };
  const [form, setForm] = useState<Intake>(initial);
  const set = <K extends keyof Intake>(k: K, v: Intake[K]) => setForm((f) => ({ ...f, [k]: v }));
  const gap = gaps[idx];
  const total = gaps.length;
  const canNext = { building: form.building.trim().length >= 15, stage: !!form.stage, spend: form.spend.trim().length >= 5, status: !!form.status, prefs: true }[gap];
  const word = ["", "One", "Two", "Three", "Four", "Five"][total] ?? String(total);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader eyebrow="Your funding plan" title={`${word} ${foundSomething ? "more " : ""}question${total === 1 ? "" : "s"} about your business`}>
        {foundSomething
          ? "I couldn't find this online, so I need to ask you. Then I'll show you which funding to go for first, and what to do."
          : "This takes about three minutes. Then I'll show you which funding to go for first, and what to do."}
      </PageHeader>

      {total > 1 && (
        <div className="mb-6 flex gap-1.5" aria-hidden>
          {gaps.map((g, i) => (
            <div key={g} className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-100">
              <div className="h-full rounded-full bg-ink transition-transform duration-500" style={{ transform: `scaleX(${i <= idx ? 1 : 0})`, transformOrigin: "left", transitionTimingFunction: "var(--ease-climb)" }} />
            </div>
          ))}
        </div>
      )}

      <div className="card overflow-hidden p-6 sm:p-8">
        {total > 1 && <p className="label">Question {idx + 1} of {total}</p>}

        <div key={gap} className={dir === 1 ? "anim-slide-r" : "anim-slide-l"}>
          {gap === "building" && (
            <div className="mt-3 space-y-5">
              <label className="block">
                <span className="font-display text-[22px] font-semibold tracking-tight">What does your business do, and who pays for it?</span>
                <SpeakArea className="input min-h-[110px]" wrap="mt-3" placeholder="For example: A booking app for independent physio clinics. The clinics pay monthly, and it reminds patients so fewer miss appointments." value={form.building} onChange={(e) => set("building", e.target.value)} autoFocus />
                <span className="mt-1.5 block text-xs text-ink-400">One or two sentences. Use words a friend outside your industry would understand.</span>
              </label>
              {(!form.companyName || !form.founderName) && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-sm font-medium text-ink-600">Your name</span>
                    <SpeakInput className="input" wrap="mt-1.5" value={form.founderName} onChange={(e) => set("founderName", e.target.value)} placeholder="Alex Morgan" />
                  </label>
                  <label className="block">
                    <span className="text-sm font-medium text-ink-600">Company or project name</span>
                    <SpeakInput className="input" wrap="mt-1.5" value={form.companyName} onChange={(e) => set("companyName", e.target.value)} placeholder="Physiobook" />
                  </label>
                </div>
              )}
            </div>
          )}

          {gap === "stage" && (
            <fieldset className="mt-3">
              <legend className="font-display text-[22px] font-semibold tracking-tight">How far along is your business today?</legend>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {STAGES.map((s) => (
                  <OptionCard key={s.id} active={form.stage === s.id} onClick={() => set("stage", s.id)} label={s.label} hint={s.hint} />
                ))}
              </div>
            </fieldset>
          )}

          {gap === "spend" && (
            <div className="mt-3 space-y-5">
              <label className="block">
                <span className="font-display text-[22px] font-semibold tracking-tight">If you got funding, what would you spend the money on first?</span>
                <span className="mt-1.5 block text-sm text-ink-400">Every funder asks this. One or two things is enough.</span>
                <SpeakArea className="input min-h-[100px]" wrap="mt-3" placeholder="For example: Hire a part-time developer for 6 months and run a paid trial with 10 clinics." value={form.spend} onChange={(e) => set("spend", e.target.value)} autoFocus />
              </label>
              <div>
                <span className="text-sm font-medium text-ink-600">Roughly how much funding do you need?</span>
                <div className="mt-2 flex flex-wrap gap-2">
                  {ASKS.map((a) => (
                    <button key={a} type="button" onClick={() => set("ask", a)} className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${form.ask === a ? "border-ink bg-ink text-white" : "border-ink-100 bg-white text-ink-600 hover:border-ink-200"}`}>
                      {formatGBP(a)}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {gap === "status" && (
            <div className="mt-3 space-y-5">
              <fieldset>
                <legend className="font-display text-[22px] font-semibold tracking-tight">How is your business registered today?</legend>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {STATUSES.map((s) => (
                    <OptionCard key={s.id} active={form.status === s.id} onClick={() => set("status", s.id)} label={s.label} hint={s.hint} />
                  ))}
                </div>
              </fieldset>
              <label className="block">
                <span className="text-sm font-medium text-ink-600">Which town and country are you based in?</span>
                <SpeakInput className="input" wrap="mt-1.5" value={form.location} onChange={(e) => set("location", e.target.value)} placeholder="Manchester, UK" />
              </label>
              <label className="block">
                <span className="text-sm font-medium text-ink-600">Would you move to another country to get funding? <span className="text-ink-400">(optional)</span></span>
                <SpeakInput className="input" wrap="mt-1.5" value={form.moveTo ?? ""} onChange={(e) => set("moveTo", e.target.value)} placeholder="For example: no, anywhere, or Portugal" />
                <span className="mt-1 block text-xs text-ink-400">Some governments give founders from abroad a grant and a visa to build their business there. Say yes and I&apos;ll include those.</span>
              </label>
            </div>
          )}

          {gap === "prefs" && (
            <div className="mt-3">
              <h2 className="font-display text-[22px] font-semibold tracking-tight">What kinds of funding would you like for your business?</h2>
              <p className="mb-4 mt-1.5 text-sm text-ink-400">You can skip this. I&apos;ll build your plan around what you&apos;d like. If you&apos;re not sure, leave it blank and I&apos;ll recommend where to start.</p>
              <PrefsPicker value={form.prefs ?? EMPTY_PREFS} onChange={(p) => set("prefs", p)} />
            </div>
          )}

          <PartnerNote className="mt-7" animate={false}>
            {gap === "prefs" && prefsTake(cleanPrefs(form.prefs), form.status)}
            {gap === "building" && buildingTake(form.building)}
            {gap === "stage" && (form.stage ? STAGE_TAKE[form.stage] : "Pick the closest one. Some funders only back new ideas and others only back businesses with sales, so this decides which ones I show you.")}
            {gap === "spend" && spendTake(form.spend, form.ask)}
            {gap === "status" && (form.status ? STATUS_TAKE[form.status] : "This decides which grants, tax reliefs and investors are open to you. If you're not sure, pick the closest.")}
          </PartnerNote>
        </div>

        <div className="mt-8 flex items-center justify-between gap-3">
          <div className="flex gap-2">
            {idx > 0 ? <button className="btn-ghost" onClick={() => setIdx(idx - 1)}>Back</button> : onBack && <button className="btn-ghost" onClick={onBack}>Back</button>}
          </div>
          {idx < total - 1 ? (
            <button data-saves className="btn-primary" disabled={!canNext} onClick={() => setIdx(idx + 1)}>Next</button>
          ) : (
            <button data-saves className="btn-accent" disabled={!canNext} onClick={() => onDone(gap === "prefs" ? { ...form, prefs: cleanPrefs(form.prefs) } : form)}>Show my funding plan</button>
          )}
        </div>
      </div>
      <p className="mt-4 text-center text-xs text-ink-400">Free. Your answers stay in your workspace, and you can change them any time.</p>
    </div>
  );
}

function OptionCard({ active, onClick, label, hint }: { active: boolean; onClick: () => void; label: string; hint: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className={`press rounded-2xl border p-4 text-left transition-all duration-200 ${active ? "border-ink bg-ink text-white shadow-lift" : "border-ink-100 bg-white hover:-translate-y-0.5 hover:border-ink-300"}`}>
      <span className={`flex items-center justify-between gap-2 font-medium ${active ? "text-white" : "text-ink"}`}>
        {label}
        {active && (
          <span className="anim-pop grid h-5 w-5 place-items-center rounded-full bg-mint text-white">
            <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>
          </span>
        )}
      </span>
      <span className={`mt-0.5 block text-sm ${active ? "text-ink-300" : "text-ink-400"}`}>{hint}</span>
    </button>
  );
}

function Field({ label, hint, optional, children }: { label: string; hint?: string; optional?: boolean; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium text-ink-600">
        {label} {optional && <span className="text-ink-400">(optional)</span>}
      </p>
      {children}
      {hint && <p className="mt-1.5 text-xs text-ink-400">{hint}</p>}
    </div>
  );
}

export function fmtDate(iso: string) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-GB", { month: "short", year: "numeric" });
}
