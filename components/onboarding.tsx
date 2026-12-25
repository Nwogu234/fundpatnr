"use client";

import { useEffect, useState, type ReactNode } from "react";
import { PartnerNote, Thinking } from "@/components/partner";
import { PageHeader } from "@/components/ui";
import { SpeakArea, SpeakInput } from "@/components/SpeakField";
import { PrefsPicker, prefsTake } from "@/components/preferences";
import { askOptions, countryOf, currencyFor, EXAMPLES, formatMoney, guessCountry, isEveryday, languagesFor, localExample, signOf, statusOptions, toPounds, tradeOf, type Trade } from "@/lib/native";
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
  { id: "idea", label: "Just an idea", hint: "You haven't started yet" },
  { id: "prototype", label: "Testing it", hint: "You have samples or a first version that people can try" },
  { id: "live", label: "Just opened", hint: "People use it or come to you, but few of them pay yet" },
  { id: "revenue", label: "Selling", hint: "Customers pay you today" },
];

const READ_LINES = ["Reading what you told me…", "Looking at any links you gave me…", "Working out what your business does and who it's for…", "Filling in your profile…"];

/** The founder's country: where they say they are or, until then, a guess from their device's clock. */
function useCountry(location = "") {
  const [guess] = useState(guessCountry);
  return countryOf(location) || guess;
}

/** The language of the plan and advice. Anything a funder reads stays in English. */
export function LanguagePicker({ value, country, onChange, className = "" }: { value?: string; country: string; onChange: (id: string) => void; className?: string }) {
  return (
    <label className={`block text-sm ${className}`}>
      <span className="font-medium text-ink-600">Which language should I give you advice in?</span>
      <select className="input mt-1.5 max-w-xs" value={value || "en"} onChange={(e) => onChange(e.target.value)}>
        {languagesFor(country).map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
      </select>
      <span className="mt-1.5 block text-xs text-ink-400">Your funding plan comes in this language. Buttons, and anything written for funders, stay in English.</span>
    </label>
  );
}

/* ---------------------------------------------------------------- step 1 */

export function SourcesStep({
  initial,
  speak,
  onSpeak,
  onFound,
  onSkip,
  onCancel,
}: {
  initial: CompanyProfile | null;
  speak?: string;
  /** Left out when Claude is off, because only Claude can write in other languages. */
  onSpeak?: (id: string) => void;
  onFound: (p: CompanyProfile) => void;
  onSkip: () => void;
  onCancel?: () => void;
}) {
  const country = useCountry(initial?.location);
  const [trade, setTrade] = useState<Trade | null>(null);
  const [said, setSaid] = useState(initial?.said ?? "");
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
  // The UK register is only offered up front to people who seem to be in the UK.
  const [showCh, setShowCh] = useState(!country || country === "GB" || !!initial?.company.number);
  const [showLinkedin, setShowLinkedin] = useState(!!initial?.linkedin);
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

  const ex = EXAMPLES[trade ?? tradeOf(said) ?? "clothes"];
  const hasAny = said.trim().length >= 15 || website.trim() || linkedin.trim() || about.trim() || chPicked;

  async function read() {
    setReading(true);
    setError("");
    const minWait = new Promise((r) => setTimeout(r, READ_LINES.length * 700));
    try {
      const r = await fetch("/api/profile/discover", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ website, linkedin, about, said, companyNumber: chPicked?.number ?? "" }),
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
      <PageHeader eyebrow="Set up your profile" title="Tell me about your business">
        Say it the way you'd tell a friend. You can type or speak, in English, Pidgin or your own language. I'll use it to fill in your profile, and you check everything before it's saved.
      </PageHeader>

      <div className="card space-y-6 p-6 sm:p-8">
        <div>
          <label className="block">
            <span className="font-display text-[20px] font-semibold tracking-tight">What do you do, who pays you, and what would you use funding for?</span>
            <SpeakArea tidy={false} className="input min-h-[150px]" wrap="mt-3" maxLength={6000} placeholder={`For example: ${ex.building} I'm in ${localExample(country).place}. I'd use the money to ${ex.spend.charAt(0).toLowerCase()}${ex.spend.slice(1)}`} value={said} onChange={(e) => setSaid(e.target.value)} />
          </label>
          {!said.trim() && <TradePicker value={trade} onChange={setTrade} />}
        </div>

        <Field label="Your website or social media page" optional hint="An Instagram, Facebook or WhatsApp link is fine. If you have a website, I'll also take your logo and colours from it.">
          <input className="input" inputMode="url" placeholder={`${ex.company.toLowerCase().replace(/[^a-z]/g, "")}.com or instagram.com/${ex.company.toLowerCase().replace(/[^a-z]/g, "")}`} value={website} onChange={(e) => setWebsite(e.target.value)} />
        </Field>

        {showCh && <Field label="Your company on Companies House (the UK company register)" optional hint={chReady ? "Search your company name or number. Skip it if you're not registered yet." : "Companies House lookup isn't switched on yet. I'll ask how your business is registered in a moment."}>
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
        </Field>}

        {showLinkedin && <Field label="Your LinkedIn page" optional hint="Your company page or your personal page.">
          <input className="input" inputMode="url" placeholder="linkedin.com/company/…" value={linkedin} onChange={(e) => setLinkedin(e.target.value)} />
        </Field>}

        {showAbout ? (
          <Field label="Something you've already written about your business" optional hint="For example your LinkedIn About section, an old pitch or a past grant application. I'll use it to fill in your profile.">
            <SpeakArea tidy={false} className="input min-h-[120px]" value={about} onChange={(e) => setAbout(e.target.value)} />
          </Field>
        ) : (
          <button type="button" className="btn-link block text-left" onClick={() => setShowAbout(true)}>+ Paste something you've already written about your business</button>
        )}
        {!showLinkedin && <button type="button" className="btn-link block text-left" onClick={() => setShowLinkedin(true)}>+ Add your LinkedIn page</button>}
        {!showCh && <button type="button" className="btn-link block text-left" onClick={() => setShowCh(true)}>+ My company is registered in the UK</button>}

        {onSpeak && <LanguagePicker className="border-t border-ink-100 pt-6" value={speak} country={country} onChange={onSpeak} />}

        {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

        <PartnerNote animate={false}>
          {hasAny
            ? "I'll read these, then show you what I found so you can correct it."
            : "It doesn't have to be perfect. If you'd rather answer one question at a time, press \"Ask me questions instead\"."}
        </PartnerNote>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex gap-2">
            {onCancel && <button className="btn-ghost" onClick={onCancel}>Cancel</button>}
            <button className="btn-ghost" onClick={onSkip}>Ask me questions instead</button>
          </div>
          <button className="btn-primary" disabled={!hasAny} onClick={() => void read()}>Fill in my profile</button>
        </div>
      </div>
      <p className="mt-4 text-center text-xs text-ink-400">I only read what you write here and the public pages you link to. Nothing is used until you&apos;ve checked it.</p>
    </div>
  );
}

/* ---------------------------------------------------------------- step 2 */

const SOURCE_LABEL: Record<FactSource, string> = { website: "From your website", companies_house: "From Companies House", linkedin: "From what you pasted", told: "From what you told me", founder: "You added" };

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
  const ex = EXAMPLES[tradeOf(`${p.oneLiner} ${p.sector}`) ?? "clothes"];
  const here = localExample(useCountry(p.location));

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
              placeholder="Business name"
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
          <TextFact className="sm:col-span-2" label="What your business does, in one sentence" src={p.sources.oneLiner} value={p.oneLiner} onChange={(v) => set("oneLiner", v)} placeholder={ex.building} rows={2} />
          <TextFact label="Who your customers are" src={p.sources.customer} value={p.customer} onChange={(v) => set("customer", v)} placeholder={ex.customer} />
          <TextFact label="Where you're based" src={p.sources.location} value={p.location} onChange={(v) => set("location", v)} placeholder={here.place} />
          <TextFact className="sm:col-span-2" label="What problem your business solves for them" src={p.sources.problem} value={p.problem} onChange={(v) => set("problem", v)} placeholder={ex.problem} rows={2} />
          <TextFact label="Your results so far" src={p.sources.traction} value={p.traction} onChange={(v) => set("traction", v)} placeholder={`For example: ${ex.results}`} rows={2} />
          <TextFact label="Who is on the team" src={p.sources.team} value={p.team} onChange={(v) => set("team", v)} placeholder={`For example: ${here.person.split(" ")[0]}, ${ex.team}`} rows={2} />
          <label className="block">
            <span className="text-sm font-medium text-ink-600">Your name</span>
            <SpeakInput className="input" wrap="mt-1.5" value={founderName} onChange={(e) => setFounderName(e.target.value)} placeholder={here.person} />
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
            <p className="text-sm text-ink-400">{c.status ? `How it's registered: ${statusOptions(countryOf(p.location)).find((o) => o.id === c.status)?.label.toLowerCase()}. You can change this later.` : "I'll ask how your business is registered next."}</p>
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

const STAGE_TAKE: Record<Stage, string> = {
  idea: "At the idea stage, grants are usually easier to get than investors. Your plan will start there.",
  prototype: "Good. Funders like to see something people can try, even if it isn't finished.",
  live: "Good. People already coming to you helps with every funder, so I'll put that first in your pitch and messages.",
  revenue: "Good. With paying customers, more types of funding are open to you.",
};

const STATUS_TAKE: Record<CompanyStatus, string> = {
  uk_ltd: "Good. A UK limited company may be able to offer SEIS, a tax scheme that lets investors claim back up to half of what they put in. It makes them more likely to say yes.",
  sole_trader: "Good. You can apply for many grants and loans like this. You only need a limited company if you want to sell a share of the business to an investor.",
  pre_inc: "That's fine. Many grants don't need a registered company. I'll tell you when to register one.",
  global: "Good. A limited company can take grants, loans and money from investors. I'll only suggest funding that companies in your country can get.",
};

function buildingTake(text: string): ReactNode {
  const n = text.trim().length;
  if (n === 0) return "Write it the way you'd say it to a friend. You can change it later.";
  if (n < 15) return "Add a bit more: what do you sell or make, and who pays you for it?";
  if (n > 220) return "This is long. Funders read quickly, so try to cut it to one sentence.";
  return "That's clear. I'll use this sentence in your emails, pitch deck and grant answers.";
}

function spendTake(form: Intake, money: string, example: (typeof EXAMPLES)[Trade]): ReactNode {
  const { spend: text, ask } = form;
  const n = text.trim().length;
  const askLine = !money
    ? "Then choose roughly how much you need."
    : isEveryday(form)
      ? ask <= 10000
        ? `One small grant or a small business loan could cover ${money}.`
        : ask <= 50000
          ? `For ${money}, you may need a larger grant, or a grant and a loan together.`
          : `${money} is a large amount for a first try. Funders will want to see strong sales, so think about starting with a part of it.`
      : ask <= 50000
        ? `${money} is a size one or two angel investors, or a single grant, could cover.`
        : ask <= 150000
          ? `${money} usually means a few angel investors together, a larger grant, or one small fund.`
          : `${money} is a large amount for a first raise. Funders will want to see that people already use or want your product.`;
  if (n < 5) return <>Say exactly what you&apos;d buy or do. &ldquo;Marketing&rdquo; is too vague. &ldquo;{example.spend.replace(/\.$/, "")}&rdquo; is clear.</>;
  if (!/\d/.test(text)) return <>Can you add a number? For example, &ldquo;{example.number}&rdquo;. Funders look for numbers here. {askLine}</>;
  return <>Good, that&apos;s specific and has numbers. {askLine}</>;
}

/** Which questions the profile left open. Spend is always asked: only the founder knows it. Funding preferences are asked once, and can be left blank. */
export function gapsFor(intake: Intake, profile: CompanyProfile | null | undefined, all = false): Gap[] {
  if (all) return ["building", "status", "stage", "spend", "prefs"];
  const gaps: Gap[] = [];
  if (intake.building.trim().length < 15) gaps.push("building");
  // Where they are comes before money, so amounts are shown in their own currency.
  if (!intake.status || (!profile?.company.number && !intake.location.trim())) gaps.push("status");
  if (!intake.stage) gaps.push("stage");
  gaps.push("spend");
  if (!intake.prefs) gaps.push("prefs");
  return gaps;
}

export function GapQuestions({ initial, gaps, foundSomething, canSpeak, onDone, onBack }: { initial: Intake; gaps: Gap[]; canSpeak?: boolean; foundSomething: boolean; onDone: (i: Intake) => void; onBack?: () => void }) {
  const [idx, setIdxRaw] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const setIdx = (n: number) => {
    setDir(n > idx ? 1 : -1);
    setIdxRaw(n);
  };
  const [form, setForm] = useState<Intake>(initial);
  const set = <K extends keyof Intake>(k: K, v: Intake[K]) => setForm((f) => ({ ...f, [k]: v }));
  const [trade, setTrade] = useState<Trade | null>(null);
  const country = useCountry(form.location);
  const ex = EXAMPLES[tradeOf(form.building) ?? trade ?? "clothes"];
  const here = localExample(country);
  const currency = currencyFor(countryOf(form.location));
  // In their own money, the amount is theirs to choose. Only pounds start with one filled in.
  const own = currency === "GBP" ? form.ask : form.askLocal?.currency === currency && toPounds(form.askLocal.amount, currency) === form.ask ? form.askLocal.amount : 0;
  const setAsk = (n: number) => setForm((f) => (currency === "GBP" ? { ...f, ask: n, askLocal: undefined } : { ...f, ask: n ? toPounds(n, currency) : f.ask, askLocal: { amount: n, currency } }));
  const options = askOptions(currency);
  const gap = gaps[idx];
  const total = gaps.length;
  const canNext = { building: form.building.trim().length >= 15, stage: !!form.stage, spend: form.spend.trim().length >= 5 && own > 0, status: !!form.status && !!form.location.trim(), prefs: true }[gap];
  const word = ["", "One", "Two", "Three", "Four", "Five"][total] ?? String(total);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader eyebrow="Your funding plan" title={`${word} ${foundSomething ? "more " : ""}question${total === 1 ? "" : "s"} about your business`}>
        {foundSomething
          ? "You haven't told me these yet, so I need to ask you. Then I'll show you which funding to go for first, and what to do."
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
                <SpeakArea className="input min-h-[110px]" wrap="mt-3" placeholder={`For example: ${ex.building}`} value={form.building} onChange={(e) => set("building", e.target.value)} autoFocus />
                <span className="mt-1.5 block text-xs text-ink-400">One or two sentences. Use the words you&apos;d use with a friend.</span>
              </label>
              {!tradeOf(form.building) && <TradePicker value={trade} onChange={setTrade} />}
              {(!form.companyName || !form.founderName) && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-sm font-medium text-ink-600">Your name</span>
                    <SpeakInput className="input" wrap="mt-1.5" value={form.founderName} onChange={(e) => set("founderName", e.target.value)} placeholder={here.person} />
                  </label>
                  <label className="block">
                    <span className="text-sm font-medium text-ink-600">Business name</span>
                    <SpeakInput className="input" wrap="mt-1.5" value={form.companyName} onChange={(e) => set("companyName", e.target.value)} placeholder={ex.company} />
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
                <SpeakArea className="input min-h-[100px]" wrap="mt-3" placeholder={`For example: ${ex.spend}`} value={form.spend} onChange={(e) => set("spend", e.target.value)} autoFocus />
              </label>
              <div>
                <span className="text-sm font-medium text-ink-600">Roughly how much funding do you need?</span>
                <div className="mt-2 flex flex-wrap gap-2">
                  {options.map((a) => (
                    <button key={a} type="button" aria-pressed={own === a} onClick={() => setAsk(a)} className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${own === a ? "border-ink bg-ink text-white" : "border-ink-100 bg-white text-ink-600 hover:border-ink-200"}`}>
                      {formatMoney(a, currency)}
                    </button>
                  ))}
                </div>
                <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-600">
                  Or type the amount: {signOf(currency)}
                  <input className="input !w-44 !py-1.5" inputMode="numeric" aria-label="Amount of funding you need" value={own ? own.toLocaleString("en-GB") : ""} onChange={(e) => setAsk(Math.min(1e12, Number(e.target.value.replace(/\D/g, "")) || 0))} />
                </label>
                {currency !== "GBP" && own > 0 && <p className="mt-2 text-xs text-ink-400">About {formatMoney(Number(form.ask.toPrecision(2)))}. Many funders pay in pounds or dollars, so I use this to compare them.</p>}
              </div>
            </div>
          )}

          {gap === "status" && (
            <div className="mt-3 space-y-7">
              <label className="block">
                <span className="font-display text-[22px] font-semibold tracking-tight">Which town and country are you based in?</span>
                <SpeakInput className="input" wrap="mt-3" value={form.location} onChange={(e) => set("location", e.target.value)} placeholder={`For example: ${here.place}`} autoFocus />
              </label>
              <fieldset>
                <legend className="font-display text-[22px] font-semibold tracking-tight">How is your business registered today?</legend>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {statusOptions(country).map((s) => (
                    <OptionCard key={s.id} active={form.status === s.id} onClick={() => set("status", s.id)} label={s.label} hint={s.hint} />
                  ))}
                </div>
              </fieldset>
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
            {gap === "spend" && spendTake(form, own ? formatMoney(own, currency) : "", ex)}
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
      <p className="mt-4 text-center text-xs text-ink-400">{canSpeak ? "You can change the language of your plan when it's ready. " : ""}Free. Your answers stay in your workspace, and you can change them any time.</p>
    </div>
  );
}

/** Shows an example answer from a business like theirs, so nobody has to picture themselves as an app. */
function TradePicker({ value, onChange }: { value: Trade | null; onChange: (t: Trade) => void }) {
  return (
    <div className="mt-3" role="group" aria-label="Show an example from another kind of business">
      <p className="text-xs text-ink-400">Show me an example for:</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {(Object.keys(EXAMPLES) as Trade[]).map((t) => (
          <button key={t} type="button" aria-pressed={(value ?? "clothes") === t} onClick={() => onChange(t)} className={`rounded-full border px-3 py-1 text-xs font-medium transition ${(value ?? "clothes") === t ? "border-ink bg-ink text-white" : "border-ink-100 bg-white text-ink-600 hover:border-ink-300"}`}>
            {EXAMPLES[t].label}
          </button>
        ))}
      </div>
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
