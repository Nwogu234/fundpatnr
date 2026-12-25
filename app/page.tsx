import Link from "next/link";
import type { ReactNode } from "react";
import { Logo, TAGLINE } from "@/components/Logo";
import { CountUp, Reveal } from "@/components/motion";
import { PartnerMark, PartnerNote } from "@/components/partner";
import { RESEARCH_LIMITS } from "@/lib/research";
import { FREE_APPLICATION_LIMIT, PRO_APPLICATIONS_A_MONTH } from "@/lib/apply";
import { liveOpportunities, MIN_TO_SHOW, type Opportunity } from "@/lib/funding/opportunities";

/** Live opportunities come from the funding database; the page is rebuilt at most once an hour. */
export const revalidate = 3600;

/* ---------- small building blocks ---------- */

function Tick({ className = "h-4 w-4 text-mint" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
    </svg>
  );
}

function Cross() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-ink-300" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
      <path d="m6 6 8 8M14 6l-8 8" />
    </svg>
  );
}

function Arrow() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 10h12M11 5l5 5-5 5" />
    </svg>
  );
}

function Window({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-lift">
      <div className="flex items-center gap-2 border-b border-ink-100 bg-paper px-4 py-2.5">
        <span className="h-2.5 w-2.5 rounded-full bg-ink-100" />
        <span className="h-2.5 w-2.5 rounded-full bg-ink-100" />
        <span className="h-2.5 w-2.5 rounded-full bg-ink-100" />
        <span className="ml-3 truncate text-[11px] font-medium text-ink-400">{label}</span>
        <span className="ml-auto rounded-full bg-ink-50 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-ink-400">Example</span>
      </div>
      {children}
    </div>
  );
}

/* ---------- the four product moments, shown as real UI ---------- */

function BriefingPreview() {
  return (
    <Window label="Your funding plan · Physiobook">
      <div className="grid gap-0 md:grid-cols-[1.25fr_1fr]">
        <div className="p-6 sm:p-8">
          <p className="text-xs font-medium text-ink-400">Physiobook · Booking app for independent physio clinics · Leeds · Prototype · Raising £50k</p>
          <p className="mt-5 text-[13px] font-medium text-mint-700">Go for this funding first</p>
          <h3 className="mt-1 font-display text-2xl font-semibold leading-tight tracking-tight sm:text-[28px]">Angels who can use SEIS</h3>
          <ul className="stagger mt-5 space-y-3 text-[14px] leading-relaxed text-ink-600">
            <li style={{ ["--i" as string]: 6 }} className="flex gap-2.5"><Tick className="mt-1 h-4 w-4 text-mint" />£50k is one angel cheque, or two to four small ones. You don&apos;t need a fund to say yes.</li>
            <li style={{ ["--i" as string]: 7 }} className="flex gap-2.5"><Tick className="mt-1 h-4 w-4 text-mint" />As a UK Ltd you can offer SEIS, so each angel can claim back up to half of what they put in.</li>
            <li style={{ ["--i" as string]: 8 }} className="flex gap-2.5"><Tick className="mt-1 h-4 w-4 text-mint" />Health software also fits innovation grants. Run one alongside.</li>
          </ul>
          <div className="mt-6 rounded-xl bg-paper p-4 text-[13px] text-ink-600">
            <span className="font-medium text-ink">Leave for later:</span> big VC funds. Their smallest cheque is bigger than your whole round.
          </div>
        </div>
        <div className="border-t border-ink-100 bg-paper/60 p-6 sm:p-8 md:border-l md:border-t-0">
          <div className="flex items-baseline justify-between">
            <p className="text-[13px] font-medium text-ink">What funders check</p>
            <p className="font-display text-2xl font-semibold"><CountUp to={5} duration={1200} start delay={1300} /><span className="text-ink-300">/9</span></p>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-100"><div className="grow-in h-full w-[55%] rounded-full bg-mint" /></div>
          <ul className="stagger mt-5 space-y-2.5 text-[13px]">
            {[
              ["One-line description", true],
              ["Who your customer is", true],
              ["Plan for the money", true],
              ["Registered company", true],
              ["List of who owns shares", true],
              ["Proof that people want it", false],
              ["SEIS tax relief approval", false],
              ["10-slide deck", false],
              ["Shortlist of funders", false],
            ].map(([t, ok], k) => (
              <li key={t as string} style={{ ["--i" as string]: k + 4 }} className={`flex items-center gap-2.5 ${ok ? "text-ink-600" : "text-ink"}`}>
                {ok ? <Tick className="h-4 w-4 text-mint" /> : <span className="h-4 w-4 shrink-0 rounded-full border-[1.5px] border-dashed border-ink-300" />}
                <span className={ok ? "" : "font-medium"}>{t as string}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Window>
  );
}

function IntakePreview() {
  const opts = [
    ["Just an idea", "Nothing built yet"],
    ["Prototype", "Something people can try"],
    ["Live with users", "People use it, few or none pay"],
    ["Making money", "Customers pay you today"],
  ];
  return (
    <Window label="Question 2 of 4">
      <div className="p-6 sm:p-8">
        <div className="flex gap-1.5">
          {[0, 1, 2, 3].map((i) => <span key={i} className={`h-1 flex-1 rounded-full ${i < 2 ? "bg-ink" : "bg-ink-100"}`} />)}
        </div>
        <p className="mt-6 font-display text-2xl font-semibold tracking-tight">How far along is your business today?</p>
        <p className="mt-1.5 text-sm text-ink-400">Some funders only back new ideas. Others only back businesses with sales.</p>
        <Reveal group className="mt-6 grid gap-2.5 sm:grid-cols-2">
          {opts.map(([t, d], i) => (
            <div key={t} style={{ ["--i" as string]: i }} className={`rounded-xl border p-4 ${i === 1 ? "border-ink bg-ink text-white" : "border-ink-100 bg-white"}`}>
              <p className="text-[14px] font-medium">{t}</p>
              <p className={`mt-0.5 text-xs ${i === 1 ? "text-ink-300" : "text-ink-400"}`}>{d}</p>
            </div>
          ))}
        </Reveal>
        <Reveal delay={700}>
          <PartnerNote className="mt-5" animate={false}>Good. Funders like to see something people can try, even if it isn&apos;t finished.</PartnerNote>
        </Reveal>
      </div>
    </Window>
  );
}

function MatchPreview() {
  const rows = [
    { name: "A former clinic owner turned angel", kind: "Angel · SEIS", cheque: "£10k–£40k", match: 91 },
    { name: "Health innovation grant", kind: "Grant · No equity", cheque: "£25k–£100k", match: 86 },
    { name: "Pre-seed health fund", kind: "Small fund", cheque: "£100k–£250k", match: 72 },
  ];
  return (
    <Window label="Funding matches">
      <Reveal as="ul" group className="divide-y divide-ink-100">
        {rows.map((r, k) => (
          <li key={r.name} style={{ ["--i" as string]: k }} className="flex items-center gap-4 px-5 py-4">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-mint-50 font-display text-sm font-semibold text-mint-700"><CountUp to={r.match} suffix="%" /></div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-medium text-ink">{r.name}</p>
              <p className="text-xs text-ink-400">{r.kind} · {r.cheque}</p>
            </div>
            <span className="hidden rounded-full border border-ink-200 px-3 py-1 text-xs font-medium text-ink sm:inline">Add</span>
          </li>
        ))}
      </Reveal>
      <p className="border-t border-ink-100 bg-paper px-5 py-3 text-xs text-ink-400">Ranked by stage, sector, cheque size and timing. Each one says why.</p>
    </Window>
  );
}

function PackPreview() {
  return (
    <Window label="Pitch pack · Cold email">
      <div className="p-5 font-mono text-[12.5px] leading-relaxed text-ink-600 sm:p-6">
        <p><span className="text-ink-400">Subject:</span> Physiobook: online booking for independent physio clinics</p>
        <p className="mt-3">Hi Sam,</p>
        <p className="mt-3">Your angel investing in health software lines up closely with what we&apos;re building.</p>
        <p className="mt-3">Physiobook is a booking app for independent physio clinics. We&apos;re at the prototype stage: <span className="rounded bg-mint-50 px-1 text-mint-700">[12 clinics have tried it]</span>.</p>
        <p className="mt-3">We&apos;re raising £50k to hire a part-time developer and run a 3-month pilot.</p>
        <p className="mt-3">Open to a 20-minute call next week?</p>
      </div>
      <div className="flex flex-wrap gap-2 border-t border-ink-100 bg-paper px-5 py-3 text-xs">
        {["Cold email", "LinkedIn note", "1-page memo", "10-slide deck", "Grant answers"].map((t, i) => (
          <span key={t} className={`rounded-full px-2.5 py-1 font-medium ${i === 0 ? "bg-ink text-white" : "bg-white text-ink-600 ring-1 ring-ink-100"}`}>{t}</span>
        ))}
      </div>
    </Window>
  );
}

function QueuePreview() {
  const rows = [
    { to: "Former clinic owner", what: "Wants a call. Suggest two times", status: "Replied", tone: "bg-mint text-white" },
    { to: "Seed health fund", what: "No answer yet. Send one follow-up", status: "Follow up", tone: "bg-mint-50 text-mint-700" },
    { to: "Pre-seed health fund", what: "Sent 2 days ago", status: "No reply yet", tone: "bg-ink-50 text-ink-600" },
    { to: "Angel network, North", what: "Message written. Check it and send", status: "To send", tone: "bg-white text-ink-400 ring-1 ring-ink-100" },
  ];
  return (
    <Window label="Outreach">
      <div className="grid grid-cols-3 border-b border-ink-100 text-center">
        {[["To send", 1], ["No reply yet", 2], ["Replied", 1]].map(([l, n]) => (
          <div key={l as string} className="px-2 py-3">
            <p className="font-display text-xl font-semibold">{n}</p>
            <p className="text-[11px] text-ink-400">{l}</p>
          </div>
        ))}
      </div>
      <Reveal as="ul" group className="divide-y divide-ink-100">
        {rows.map((r, k) => (
          <li key={r.to} style={{ ["--i" as string]: k }} className="flex items-center gap-3 px-5 py-3.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-medium">{r.to}</p>
              <p className="text-xs text-ink-400">{r.what}</p>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${r.tone}`}>{r.status}</span>
          </li>
        ))}
      </Reveal>
    </Window>
  );
}

/* ---------- page ---------- */

const STEPS = [
  {
    n: "01",
    title: "Find out which funding to go for first.",
    body: "Add your website or Companies House record and FundPatnr fills in your profile. You get a plan that says which funding to go for now and which to leave for later, plus a checklist of what funders look at, with help on each item.",
    points: ["Grants, angels, small funds or customer revenue, in order", "Schemes you might not know about, like SEIS", "A checklist that ticks off what you already have"],
    preview: <IntakePreview />,
  },
  {
    n: "02",
    title: "See investors and grants that match your business.",
    body: "FundPatnr ranks angels, small funds and grants by your stage, sector and the size of your ask. Each one comes with a match score and the reason it matches.",
    points: ["First-time angels writing £10k–£50k cheques", "Grants you keep 100% of your company for", "A match score, with the reason behind it"],
    preview: <MatchPreview />,
  },
  {
    n: "03",
    title: "Get your pitch documents written for you.",
    body: "Cold emails, a LinkedIn note, a one-page memo, a 10-slide deck and grant answers. All pre-filled with your details, with the gaps marked so you know exactly what to add.",
    points: ["Templates that follow what investors ask for", "Every blank you still need to fill, flagged", "Copy or export to PDF in one click"],
    preview: <PackPreview />,
  },
  {
    n: "04",
    title: "Contact investors and apply for grants.",
    body: "For an investor, FundPatnr writes the message and you send it from your own Gmail or Outlook. For a grant, it writes the answers and you submit the form on the funder's website. It then shows you who replied and who to follow up.",
    points: ["Nothing is sent unless you send it", "Investors in Outreach, grants in Apply", "Paste in a reply and see what to do next"],
    preview: <QueuePreview />,
  },
];

const FACTS: { big: ReactNode; key: string; unit: string; body: string }[] = [
  { key: "q", big: <CountUp to={4} duration={700} />, unit: "questions, at most", body: "FundPatnr reads your website and company record first, so it only asks what it couldn't find." },
  { key: "b", big: <><CountUp to={2} duration={700} />–<CountUp to={5} duration={1000} /></>, unit: "funders", body: "How many to contact first. A few that match your business will get you more replies than a long general list." },
  { key: "s", big: <CountUp to={50} suffix="%" />, unit: "back", body: "Income tax relief a UK angel can claim on a SEIS investment. FundPatnr checks whether you can offer it." },
];

const VOICE = [
  { when: "When you tick something off", line: "Done. Investors often ask for this, and now you have it ready." },
  { when: "When your spending plan is vague", line: "Can you add a number? \u201c6 months\u201d, \u201c10 clinics\u201d, \u201c2 hires\u201d. Funders look for numbers here." },
  { when: "When you're too early", line: "At the idea stage, grants are usually easier to get than investors. Your plan will start there." },
  { when: "When someone replies", line: "You have a reply. Answer within a day and suggest two times for a call." },
];

const NOT = [
  "A list of 10,000 investors to spam.",
  "A promise that anyone will invest.",
  "Regulated financial or tax advice.",
  "A replacement for talking to customers.",
];

const FAQ = [
  {
    q: "I've never raised money. Is this for me?",
    a: "Yes. It's built for first-time founders. Every term is explained the first time it appears, and the plan tells you what to do first, not just what exists.",
  },
  {
    q: "Are the investors and grants real?",
    a: "Yes. FundPatnr searches live sources for current investors, funds and open grants, anywhere in the world, and shows where each one came from. Details change, so always check a name and deadline on the funder's own site before you write.",
  },
  {
    q: "Do you send emails without asking me?",
    a: "No. FundPatnr writes the message, and you send it from your own email. Grant applications work the same way: it drafts the answers, and you submit the form.",
  },
  {
    q: "I'm not in the UK. Does it still work?",
    a: "Yes, though some advice, like SEIS tax relief, is UK-only. The plan tells you when something doesn't apply to you.",
  },
];

/* ---------- live opportunities, straight from the funding database ---------- */

function fmtDay(iso: string) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function OpportunityCard({ o }: { o: Opportunity }) {
  const soon = o.daysLeft <= 14;
  return (
    <a
      href={o.url}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex h-full flex-col rounded-2xl border border-ink-100 bg-white p-5 transition-all duration-300 hover:-translate-y-0.5 hover:border-ink-200 hover:shadow-lift sm:p-6"
    >
      <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium">
        <span className="rounded-full bg-mint-50 px-2.5 py-1 text-mint-700">{o.kind}</span>
        {o.equity === "none" && <span className="rounded-full bg-ink-50 px-2.5 py-1 text-ink-600">No equity taken</span>}
        {o.equity === "takes" && <span className="rounded-full bg-ink-50 px-2.5 py-1 text-ink-600">Takes equity</span>}
        {soon && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-800">{o.daysLeft <= 1 ? "Closes tomorrow" : `${o.daysLeft} days left`}</span>}
      </div>
      <h3 className="mt-4 font-display text-lg font-semibold leading-snug tracking-tight text-ink">{o.title}</h3>
      <p className="mt-0.5 text-[13px] text-ink-400">{o.org}</p>
      {o.summary && <p className="mt-3 line-clamp-3 text-[14px] leading-relaxed text-ink-600">{o.summary}</p>}
      <dl className="mt-5 grid flex-1 content-end gap-2 border-t border-ink-100 pt-4 text-[13px]">
        <div className="flex justify-between gap-4"><dt className="shrink-0 text-ink-400">Amount</dt><dd className="text-right font-medium text-ink">{o.amount}</dd></div>
        <div className="flex justify-between gap-4"><dt className="shrink-0 text-ink-400">Deadline</dt><dd className="text-right font-medium text-ink">{fmtDay(o.deadline)}</dd></div>
        <div className="flex justify-between gap-4"><dt className="shrink-0 text-ink-400">Who can apply</dt><dd className="text-right font-medium text-ink">{o.whoCanApply}</dd></div>
      </dl>
      <span className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-mint-700">
        Official page <span className="transition-transform duration-300 group-hover:translate-x-0.5">↗</span>
      </span>
    </a>
  );
}

function LiveOpportunities({ items }: { items: Opportunity[] }) {
  if (items.length < MIN_TO_SHOW) return null;
  const checked = items.map((o) => o.checkedAt).filter(Boolean).sort().pop();
  return (
    <section id="opportunities" className="scroll-mt-20 border-t border-ink-100 bg-white">
      <div className="wrap py-20 sm:py-24">
        <Reveal className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-2 text-[13px] font-medium text-mint-700">
              <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-mint opacity-60" /><span className="relative inline-flex h-2 w-2 rounded-full bg-mint" /></span>
              Live opportunities
            </p>
            <h2 className="mt-3 font-display text-4xl font-semibold leading-[1.05] tracking-tighter2 sm:text-5xl">Funding you can apply for right now.</h2>
            <p className="mt-4 text-[17px] leading-relaxed text-ink-600">
              Grants, accelerators and competitions taking applications today, soonest deadline first. Each one is read from its official page.
            </p>
          </div>
          <Link href="/workspace" className="btn-primary group shrink-0 self-start !px-6 !py-3 md:self-auto">
            See which ones fit you <span className="transition-transform duration-300 group-hover:translate-x-1"><Arrow /></span>
          </Link>
        </Reveal>
        <Reveal group className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((o, k) => (
            <div key={o.id} style={{ ["--i" as string]: k }} className="min-w-0">
              <OpportunityCard o={o} />
            </div>
          ))}
        </Reveal>
        <p className="mt-8 text-[13px] leading-relaxed text-ink-400">
          {checked ? `Checked ${fmtDay(checked.slice(0, 10))}. ` : ""}Rules and dates can change, so confirm on the official page before you apply. Sign up free and I&apos;ll show you which of these, and which others, you can actually go for.
        </p>
      </div>
    </section>
  );
}

export default async function Home() {
  const opportunities = await liveOpportunities();
  return (
    <div className="min-h-screen overflow-x-clip">
      {/* Nav */}
      <header className="sticky top-0 z-40 border-b border-ink-100/70 bg-paper/80 backdrop-blur-xl">
        <div className="wrap flex h-16 items-center justify-between">
          <Logo />
          <nav className="hidden items-center gap-8 text-sm text-ink-600 md:flex" aria-label="Main">
            <a href="#how" className="hover:text-ink">How it works</a>
            <a href="#pricing" className="hover:text-ink">Pricing</a>
            <a href="#faq" className="hover:text-ink">Questions</a>
          </nav>
          <Link href="/workspace" className="btn-primary !px-4 !py-2">Start free</Link>
        </div>
      </header>

      {/* Hero */}
      <section className="wrap pb-12 pt-16 text-center sm:pt-24">
        <p className="anim-rise mx-auto inline-flex items-center gap-2 rounded-full border border-ink-100 bg-white px-3.5 py-1.5 text-[13px] text-ink-600">
          <span className="h-1.5 w-1.5 rounded-full bg-mint" />
          For first-time founders seeking up to £250k
        </p>
        <h1 className="anim-rise mx-auto mt-7 max-w-6xl font-display text-[42px] font-semibold leading-[1.03] tracking-tightest text-ink sm:text-6xl md:text-[64px] xl:text-[76px]">
          Find funding that matches your business.
          <span className="anim-rise block text-ink-300" style={{ animationDelay: "380ms" }}>Get help applying for it.</span>
        </h1>
        <p className="anim-rise mx-auto mt-7 max-w-2xl text-lg leading-relaxed text-ink-600 sm:text-xl" style={{ animationDelay: "520ms" }}>
          {TAGLINE}. In a few minutes you&apos;ll see which funding to go for first, which investors and grants match your business, and what to send them.
        </p>
        <div className="anim-rise mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row" style={{ animationDelay: "640ms" }}>
          <Link href="/workspace" className="btn-primary group !px-7 !py-3.5 text-[15px] hover:shadow-lift">
            Get my funding plan <span className="transition-transform duration-300 group-hover:translate-x-1"><Arrow /></span>
          </Link>
          <a href="#how" className="btn-link !text-[15px] px-4 py-3">See how it works</a>
        </div>
        <p className="anim-rise mt-4 text-[13px] text-ink-400" style={{ animationDelay: "700ms" }}>Free · about 3 minutes · no card</p>
      </section>

      <section className="wrap relative isolate pb-24 sm:pb-32">
        <svg viewBox="0 0 1200 600" className="pointer-events-none absolute inset-x-0 -top-10 -z-10 mx-auto h-[560px] w-full max-w-6xl text-mint/30" preserveAspectRatio="none" aria-hidden>
          <path d="M0 580 C 200 570, 300 520, 420 470 S 620 430, 760 320 S 1000 90, 1200 30" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="draw-in" style={{ ["--len" as string]: 1600, animationDelay: "900ms", animationDuration: "2.6s" }} />
        </svg>
        <div className="anim-rise relative mx-auto max-w-5xl" style={{ animationDelay: "800ms" }}>
          <BriefingPreview />
          <div className="anim-float absolute -bottom-8 right-2 hidden max-w-sm sm:block md:-right-6">
            <div className="anim-rise" style={{ animationDelay: "1.6s" }}>
              <PartnerNote animate={false}>Contact angel investors first, and apply for a grant at the same time. You have 5 of the 9 things funders check. Next, apply for SEIS approval.</PartnerNote>
            </div>
          </div>
        </div>
      </section>

      {/* Live opportunities: straight after the hero */}
      <LiveOpportunities items={opportunities} />

      {/* Facts */}
      <section className="border-y border-ink-100 bg-white">
        <Reveal group className="wrap grid gap-12 py-16 sm:py-20 md:grid-cols-3 md:gap-10">
          {FACTS.map((f, k) => (
            <div key={f.key} style={{ ["--i" as string]: k }}>
              <p className="font-display text-6xl font-semibold tracking-tightest text-ink">
                {f.big}
                <span className="ml-2 text-2xl font-medium tracking-tight text-ink-300">{f.unit}</span>
              </p>
              <p className="mt-4 max-w-xs text-[15px] leading-relaxed text-ink-600">{f.body}</p>
            </div>
          ))}
        </Reveal>
      </section>

      {/* How it works */}
      <section id="how" className="wrap scroll-mt-20 py-24 sm:py-32">
        <Reveal className="max-w-2xl">
          <p className="text-[13px] font-medium text-mint-700">How it works</p>
          <h2 className="mt-3 font-display text-4xl font-semibold leading-[1.05] tracking-tighter2 sm:text-5xl">
            How FundPatnr helps you get funding, in four steps.
          </h2>
        </Reveal>

        <div className="mt-20 space-y-28 sm:space-y-36">
          {STEPS.map((s, i) => (
            <div key={s.n} className="grid items-center gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
              <Reveal className={`min-w-0 ${i % 2 ? "lg:order-2" : ""}`}>
                <p className="font-display text-sm font-semibold text-ink-300">{s.n}</p>
                <h3 className="mt-3 font-display text-3xl font-semibold leading-[1.1] tracking-tighter2 sm:text-[40px]">{s.title}</h3>
                <p className="mt-5 text-[17px] leading-relaxed text-ink-600">{s.body}</p>
                <ul className="mt-7 space-y-3 border-t border-ink-100 pt-6 text-[15px] text-ink">
                  {s.points.map((p) => (
                    <li key={p} className="flex items-start gap-3"><Tick className="mt-0.5 h-5 w-5 text-mint" />{p}</li>
                  ))}
                </ul>
              </Reveal>
              <Reveal delay={150} className={`min-w-0 ${i % 2 ? "lg:order-1" : ""}`}>{s.preview}</Reveal>
            </div>
          ))}
        </div>
      </section>

      {/* The partner's voice */}
      <section className="border-t border-ink-100 bg-white">
        <div className="wrap grid gap-12 py-24 sm:py-28 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
          <Reveal>
            <PartnerMark size={44} state="live" />
            <p className="mt-6 text-[13px] font-medium text-mint-700">How it talks to you</p>
            <h2 className="mt-3 font-display text-4xl font-semibold leading-[1.05] tracking-tighter2 sm:text-5xl">Plain advice at every step.</h2>
            <p className="mt-6 max-w-md text-[17px] leading-relaxed text-ink-600">
              FundPatnr tells you what to do next and why, in plain English. Here are some of the messages you&apos;ll see.
            </p>
          </Reveal>
          <Reveal group className="space-y-5 self-center">
            {VOICE.map((v, k) => (
              <div key={v.when} style={{ ["--i" as string]: k }} className={k % 2 ? "sm:pl-12" : ""}>
                <p className="mb-2 pl-[42px] text-xs font-medium text-ink-400">{v.when}</p>
                <PartnerNote animate={false}>{v.line}</PartnerNote>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      {/* What it isn't */}
      <section className="bg-ink text-white">
        <div className="wrap grid gap-12 py-24 sm:py-28 lg:grid-cols-2 lg:gap-20">
          <Reveal>
            <p className="text-[13px] font-medium text-mint">Straight answer</p>
            <h2 className="mt-3 font-display text-4xl font-semibold leading-[1.05] tracking-tighter2 sm:text-5xl">What FundPatnr isn&apos;t.</h2>
            <p className="mt-6 max-w-md text-[17px] leading-relaxed text-ink-300">
              Most founders who struggle to raise aren&apos;t short of investor names. They&apos;re asking the wrong people, too early, with a vague ask. FundPatnr fixes those three things and stays out of the way.
            </p>
          </Reveal>
          <Reveal as="ul" group className="self-center divide-y divide-white/10 border-y border-white/10">
            {NOT.map((n, k) => (
              <li key={n} style={{ ["--i" as string]: k }} className="flex items-center gap-4 py-5 text-lg text-white/90">
                <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-white/40" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="m6 6 8 8M14 6l-8 8" /></svg>
                {n}
              </li>
            ))}
          </Reveal>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="wrap scroll-mt-20 py-24 sm:py-32">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="font-display text-4xl font-semibold leading-[1.05] tracking-tighter2 sm:text-5xl">Start free. Pay when you want more.</h2>
          <p className="mt-5 text-[17px] text-ink-600">The plan, your top three matches, messages to them and your first grant application cost nothing. Upgrade for every match and more applications.</p>
        </div>
        <Reveal group className="mx-auto mt-14 grid max-w-4xl gap-5 md:grid-cols-2">
          <div className="card lift flex flex-col p-8" style={{ ["--i" as string]: 0 }}>
            <p className="font-display text-xl font-semibold">Free</p>
            <p className="mt-1 text-sm text-ink-400">Your funding plan and your top 3 matches.</p>
            <p className="mt-6 font-display text-5xl font-semibold tracking-tightest">£0</p>
            <ul className="mt-8 flex-1 space-y-3.5 text-[15px] text-ink-600">
              <li className="flex gap-3"><Tick className="mt-0.5 h-5 w-5 text-mint" />Your funding plan, and a checklist of what funders look at</li>
              <li className="flex gap-3"><Tick className="mt-0.5 h-5 w-5 text-mint" />Your top 3 matching funders</li>
              <li className="flex gap-3"><Tick className="mt-0.5 h-5 w-5 text-mint" />Every template, with 3 copies or exports</li>
              <li className="flex gap-3"><Tick className="mt-0.5 h-5 w-5 text-mint" />Messages to send from your own email</li>
              <li className="flex gap-3"><Tick className="mt-0.5 h-5 w-5 text-mint" />{FREE_APPLICATION_LIMIT} grant application, every answer drafted</li>
              <li className="flex gap-3 text-ink-400"><Cross />Every match beyond your top 3</li>
            </ul>
            <Link href="/workspace" className="btn-ghost mt-8 !py-3">Get my funding plan</Link>
          </div>
          <div className="lift relative flex flex-col overflow-hidden rounded-2xl bg-ink p-8 text-white shadow-lift" style={{ ["--i" as string]: 1 }}>
            <span className="absolute right-6 top-6 rounded-full bg-mint/15 px-2.5 py-1 text-xs font-medium text-mint">Most useful</span>
            <p className="font-display text-xl font-semibold">Pro</p>
            <p className="mt-1 text-sm text-ink-300">Every match, and more help applying.</p>
            <p className="mt-6 flex h-12 items-end font-display text-3xl font-semibold tracking-tighter2">Everything, unlocked</p>
            <ul className="mt-8 flex-1 space-y-3.5 text-[15px] text-ink-200">
              <li className="flex gap-3"><Tick className="mt-0.5 h-5 w-5 text-mint" />Every matched angel, fund and grant</li>
              <li className="flex gap-3"><Tick className="mt-0.5 h-5 w-5 text-mint" />Unlimited copies and PDF exports</li>
              <li className="flex gap-3"><Tick className="mt-0.5 h-5 w-5 text-mint" />Up to {PRO_APPLICATIONS_A_MONTH} grant applications a month, every answer drafted</li>
              <li className="flex gap-3"><Tick className="mt-0.5 h-5 w-5 text-mint" />Deep research on up to {RESEARCH_LIMITS.pro} funders a month: who they&apos;ve funded, how to contact them, and what to put in your application</li>
              <li className="flex gap-3"><Tick className="mt-0.5 h-5 w-5 text-mint" />Find more like any grant you love, and alerts before it closes</li>
            </ul>
            <Link href="/workspace" className="btn mt-8 bg-white !py-3 text-ink hover:bg-ink-50">Start free, upgrade inside</Link>
          </div>
        </Reveal>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-20 border-t border-ink-100 bg-white">
        <div className="wrap grid gap-12 py-24 sm:py-28 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
          <h2 className="font-display text-4xl font-semibold leading-[1.05] tracking-tighter2 sm:text-5xl">Common questions</h2>
          <Reveal as="dl" group className="divide-y divide-ink-100 border-y border-ink-100">
            {FAQ.map((f, k) => (
              <div key={f.q} className="py-7" style={{ ["--i" as string]: k }}>
                <dt className="font-display text-lg font-semibold tracking-tight">{f.q}</dt>
                <dd className="mt-2.5 text-[15px] leading-relaxed text-ink-600">{f.a}</dd>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      {/* Closing CTA */}
      <Reveal as="section" className="wrap py-28 text-center sm:py-36">
        <div className="anim-float mx-auto mb-8 w-fit"><PartnerMark size={52} state="live" /></div>
        <h2 className="mx-auto max-w-3xl font-display text-5xl font-semibold leading-[1.02] tracking-tightest sm:text-6xl">
          Get your free funding plan
        </h2>
        <p className="mx-auto mt-5 max-w-md text-[17px] text-ink-600">Add your website, or answer four short questions if you don&apos;t have one. I&apos;ll show you which funding to go for first.</p>
        <div className="mt-10 flex justify-center">
          <Link href="/workspace" className="btn-primary group !px-7 !py-3.5 text-[15px] hover:shadow-lift">Get my funding plan <span className="transition-transform duration-300 group-hover:translate-x-1"><Arrow /></span></Link>
        </div>
        <p className="mt-4 text-[13px] text-ink-400">Free · about 3 minutes · no card</p>
      </Reveal>

      <footer className="border-t border-ink-100">
        <div className="wrap flex flex-col gap-4 py-10 text-[13px] text-ink-400 md:flex-row md:items-center md:justify-between">
          <Logo />
          <p className="max-w-xl md:text-right">
            © {new Date().getFullYear()} FundPatnr. Practical guidance, not regulated financial or tax advice. Always check a funder&apos;s details on their own site.{" "}
            <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">Privacy</Link> ·{" "}
            <Link href="/terms" className="underline underline-offset-2 hover:text-ink">Terms</Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
