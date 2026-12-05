"use client";

import { useEffect, useState, type ReactNode } from "react";
import { PartnerNote, Thinking } from "@/components/partner";
import { PageHeader } from "@/components/ui";
import { formatGBP } from "@/lib/briefing";
import { emptyProfile } from "@/lib/profile/empty";
import type { CompanyMatch, CompanyProfile, CompanyStatus, FactSource, Intake, Stage } from "@/lib/types";

export { emptyProfile };

/* ------------------------------------------------------------------
   Onboarding, in three beats:
   1. "Where can I look?"  website, Companies House, LinkedIn/About text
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
  { id: "pre_inc", label: "Not set up yet", hint: "No company registered" },
  { id: "global", label: "Registered outside the UK", hint: "For example a US, Nigerian or EU company" },
];

const READ_LINES = ["Opening your website…", "Picking out your logo and colours…", "Checking Companies House…", "Reading what you do and who it's for…"];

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
      <PageHeader eyebrow="Let's get you fundable" title="Start with what you already have.">
        Point me at anything that's already online about your business. I'll pull out your logo, colours, what you do and how you're set up, so you don't have to type it all again.
      </PageHeader>

      <div className="card space-y-6 p-6 sm:p-8">
        <Field label="Your website" hint="Even a one-page site or a landing page helps.">
          <input className="input" inputMode="url" placeholder="hireadrone.co.uk" value={website} onChange={(e) => setWebsite(e.target.value)} autoFocus />
        </Field>

        <Field label="Companies House" hint={chReady ? "Search your company name or number. Skip it if you're not registered yet." : "Companies House lookup isn't switched on yet. You can tell me your status in a moment."}>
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
              <input className="input" placeholder="Company name or number" value={chQuery} onChange={(e) => setChQuery(e.target.value)} disabled={!chReady} />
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

        <Field label="LinkedIn" optional hint="Your company or personal page.">
          <input className="input" inputMode="url" placeholder="linkedin.com/company/…" value={linkedin} onChange={(e) => setLinkedin(e.target.value)} />
        </Field>

        {showAbout ? (
          <Field label="Anything you've already written about it" optional hint="Paste your LinkedIn About, an old pitch, a grant answer. I'll use the useful bits.">
            <textarea className="input min-h-[120px]" value={about} onChange={(e) => setAbout(e.target.value)} />
          </Field>
        ) : (
          <button type="button" className="btn-link" onClick={() => setShowAbout(true)}>+ Paste something you've already written</button>
        )}

        {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

        <PartnerNote animate={false}>
          {hasAny
            ? "Good. I'll read these and show you what I found before anything is used."
            : "No website or company yet? That's completely fine. Most founders I work with start exactly there."}
        </PartnerNote>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex gap-2">
            {onCancel && <button className="btn-ghost" onClick={onCancel}>Cancel</button>}
            <button className="btn-ghost" onClick={onSkip}>I don&apos;t have any of these yet</button>
          </div>
          <button className="btn-primary" disabled={!hasAny} onClick={() => void read()}>Read these</button>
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
      <PageHeader eyebrow="Your company profile" title={found ? "Here's what I found. Anything wrong?" : "Tell me the basics."}>
        {found
          ? "Fix anything I got wrong. This profile feeds your plan, your matches, your pitch deck and your grant answers, so you only do this once."
          : "Fill in what you can. Leave anything you're unsure about, and I'll ask about it later."}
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
            <input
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
          <TextFact className="sm:col-span-2" label="What it is, in one sentence" src={p.sources.oneLiner} value={p.oneLiner} onChange={(v) => set("oneLiner", v)} placeholder="A marketplace where film crews and surveyors hire licensed drone pilots by the day." rows={2} />
          <TextFact label="Who pays for it" src={p.sources.customer} value={p.customer} onChange={(v) => set("customer", v)} placeholder="Events firms, surveyors, film crews" />
          <TextFact label="Where you're based" src={p.sources.location} value={p.location} onChange={(v) => set("location", v)} placeholder="Manchester, UK" />
          <TextFact className="sm:col-span-2" label="The problem it solves" src={p.sources.problem} value={p.problem} onChange={(v) => set("problem", v)} placeholder="Finding a licensed, insured drone pilot at short notice takes days of phone calls." rows={2} />
          <TextFact label="Proof so far" src={p.sources.traction} value={p.traction} onChange={(v) => set("traction", v)} placeholder="Users, customers, revenue, pilots, awards" rows={2} />
          <TextFact label="Team" src={p.sources.team} value={p.team} onChange={(v) => set("team", v)} placeholder="Who's building it, and their background" rows={2} />
          <label className="block">
            <span className="text-sm font-medium text-ink-600">Your name</span>
            <input className="input mt-1.5" value={founderName} onChange={(e) => setFounderName(e.target.value)} placeholder="Alex Morgan" />
            <span className="mt-1 block text-xs text-ink-400">Used to sign your emails.</span>
          </label>
          <TextFact label="Website" src={p.sources.website} value={p.website} onChange={(v) => set("website", v)} placeholder="Not yet" />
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
            <p className="text-sm text-ink-400">No company record linked. I&apos;ll ask how you&apos;re set up next.</p>
          )}
          {p.stageGuess && (
            <div className="mt-5">
              <p className="label">How far along you look</p>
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
        <button className="btn-primary" disabled={!p.name.trim() && !p.oneLiner.trim()} onClick={() => onConfirm({ ...p, confirmedAt: new Date().toISOString() }, founderName.trim())}>
          {found ? "Looks right" : "Next"}
        </button>
      </div>
    </div>
  );
}

function guessFounder(p: CompanyProfile) {
  return p.company.officers.length === 1 ? p.company.officers[0] : "";
}

function TextFact({ label, src, value, onChange, placeholder, rows, className = "" }: { label: string; src?: FactSource; value: string; onChange: (v: string) => void; placeholder: string; rows?: number; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="flex items-center justify-between gap-2 text-sm font-medium text-ink-600">
        {label}
        <SourceChip s={src} />
      </span>
      {rows ? (
        <textarea className="input mt-1.5" rows={rows} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      ) : (
        <input className="input mt-1.5" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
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

type Gap = "building" | "stage" | "spend" | "status";

const ASKS = [25000, 50000, 75000, 100000, 150000, 250000];

const STAGE_TAKE: Record<Stage, string> = {
  idea: "Honest answer, thank you. At the idea stage, grants and customer conversations will get you further than investors. I'll show you how.",
  prototype: "Good place to start from. Backers like seeing something real, even if it's rough round the edges.",
  live: "Users are your best argument. We'll lead with them in everything you send.",
  revenue: "Paying customers change the conversation. You can be pickier about whose money you take.",
};

const STATUS_TAKE: Record<CompanyStatus, string> = {
  uk_ltd: "Great. A UK limited company can offer SEIS, which is the strongest card in your hand with angels.",
  sole_trader: "Good to know. You can go for grants straight away. Investors can't buy shares in a sole trader, so I'll show you when and how to set up a company.",
  pre_inc: "No problem. Lots of grants don't need a company. I'll show you when it's worth registering one.",
  global: "That's fine. Money can come from anywhere. I'll only suggest schemes that apply to you.",
};

function buildingTake(text: string): ReactNode {
  const n = text.trim().length;
  if (n === 0) return "Start rough. Say it like you would to a friend, and we'll tighten it later.";
  if (n < 15) return "Keep going. What is it, and who pays for it?";
  if (n > 220) return "That's a lot for one line. Backers skim, so try cutting it in half.";
  return "Clear. That's the sentence you'll open every email with.";
}

function spendTake(text: string, ask: number): ReactNode {
  const n = text.trim().length;
  const askLine =
    ask <= 50000
      ? `${formatGBP(ask)} is a size one or two angels, or a single grant, could cover.`
      : ask <= 150000
        ? `${formatGBP(ask)} usually means a few angels together, a larger grant, or one small fund.`
        : `${formatGBP(ask)} is a serious round. You'll want proof people want it.`;
  if (n < 5) return <>Be specific. &ldquo;Marketing&rdquo; tells a backer nothing. &ldquo;A paid pilot with 10 clinics&rdquo; tells them everything.</>;
  if (!/\d/.test(text)) return <>Can you add a number? &ldquo;6 months&rdquo;, &ldquo;10 clinics&rdquo;, &ldquo;2 hires&rdquo;. Specifics win. {askLine}</>;
  return <>Specific, with numbers. That&apos;s what makes an ask easy to say yes to. {askLine}</>;
}

/** Which questions the profile left open. Spend is always asked: only the founder knows it. */
export function gapsFor(intake: Intake, profile: CompanyProfile | null | undefined, all = false): Gap[] {
  if (all) return ["building", "stage", "spend", "status"];
  const gaps: Gap[] = [];
  if (intake.building.trim().length < 15) gaps.push("building");
  if (!intake.stage) gaps.push("stage");
  gaps.push("spend");
  if (!intake.status || (!profile?.company.number && !intake.location.trim())) gaps.push("status");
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
  const canNext = { building: form.building.trim().length >= 15, stage: !!form.stage, spend: form.spend.trim().length >= 5, status: !!form.status }[gap];
  const word = ["", "One question", "Two questions", "Three questions", "Four questions"][total] ?? `${total} questions`;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader eyebrow="Your funding plan" title={foundSomething ? `${word} I couldn't answer myself.` : `${word}. About three minutes.`}>
        {foundSomething
          ? "I've filled in the rest from what I found. Then I'll recommend the best route for you, in order, and what to do first."
          : "Answer the way you'd explain it to a friend. Then I'll recommend the best route for you, in order, and what to do first."}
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
                <span className="font-display text-[22px] font-semibold tracking-tight">What are you building, and who is it for?</span>
                <textarea className="input mt-3 min-h-[110px]" placeholder="e.g. A booking app for independent physios, paid for by the clinics, that cuts no-shows with smart reminders." value={form.building} onChange={(e) => set("building", e.target.value)} autoFocus />
                <span className="mt-1.5 block text-xs text-ink-400">One sentence. If a friend outside your industry wouldn&apos;t get it, simplify.</span>
              </label>
              {(!form.companyName || !form.founderName) && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-sm font-medium text-ink-600">Your name</span>
                    <input className="input mt-1.5" value={form.founderName} onChange={(e) => set("founderName", e.target.value)} placeholder="Alex Morgan" />
                  </label>
                  <label className="block">
                    <span className="text-sm font-medium text-ink-600">Company or project name</span>
                    <input className="input mt-1.5" value={form.companyName} onChange={(e) => set("companyName", e.target.value)} placeholder="Physiobook" />
                  </label>
                </div>
              )}
            </div>
          )}

          {gap === "stage" && (
            <fieldset className="mt-3">
              <legend className="font-display text-[22px] font-semibold tracking-tight">How far along are you?</legend>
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
                <span className="font-display text-[22px] font-semibold tracking-tight">If the money landed tomorrow, what would you spend it on first?</span>
                <textarea className="input mt-3 min-h-[100px]" placeholder="e.g. Hire a part-time developer for 6 months and run a paid pilot with 10 clinics." value={form.spend} onChange={(e) => set("spend", e.target.value)} autoFocus />
              </label>
              <div>
                <span className="text-sm font-medium text-ink-600">Roughly how much do you need?</span>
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
                <legend className="font-display text-[22px] font-semibold tracking-tight">How is the business set up today?</legend>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {STATUSES.map((s) => (
                    <OptionCard key={s.id} active={form.status === s.id} onClick={() => set("status", s.id)} label={s.label} hint={s.hint} />
                  ))}
                </div>
              </fieldset>
              <label className="block">
                <span className="text-sm font-medium text-ink-600">Where are you based?</span>
                <input className="input mt-1.5" value={form.location} onChange={(e) => set("location", e.target.value)} placeholder="Manchester, UK" />
              </label>
              <label className="block">
                <span className="text-sm font-medium text-ink-600">Would you move country for the right funding? <span className="text-ink-400">(optional)</span></span>
                <input className="input mt-1.5" value={form.moveTo ?? ""} onChange={(e) => set("moveTo", e.target.value)} placeholder="No, anywhere, or where: e.g. Portugal, Latin America" />
                <span className="mt-1 block text-xs text-ink-400">Some governments give founders from abroad equity-free money and a visa to build there.</span>
              </label>
            </div>
          )}

          <PartnerNote className="mt-7" animate={false}>
            {gap === "building" && buildingTake(form.building)}
            {gap === "stage" && (form.stage ? STAGE_TAKE[form.stage] : "Be honest here. The plan is only as good as this answer.")}
            {gap === "spend" && spendTake(form.spend, form.ask)}
            {gap === "status" && (form.status ? STATUS_TAKE[form.status] : "This decides which grants, tax reliefs and investors are open to you. If you're not sure, pick the closest.")}
          </PartnerNote>
        </div>

        <div className="mt-8 flex items-center justify-between gap-3">
          <div className="flex gap-2">
            {idx > 0 ? <button className="btn-ghost" onClick={() => setIdx(idx - 1)}>Back</button> : onBack && <button className="btn-ghost" onClick={onBack}>Back</button>}
          </div>
          {idx < total - 1 ? (
            <button className="btn-primary" disabled={!canNext} onClick={() => setIdx(idx + 1)}>Next</button>
          ) : (
            <button className="btn-accent" disabled={!canNext} onClick={() => onDone(form)}>Show my route</button>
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
